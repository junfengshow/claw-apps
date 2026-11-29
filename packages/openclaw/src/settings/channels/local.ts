import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import type {
  ChannelSettingsRequest,
  ChannelSetupResult,
  ScanChannel,
} from "./contract.ts";
import { enqueueLocalConfig } from "../config-queue.ts";
import { localGatewayStateDir } from "../../gateway/local/config.ts";
import { resolveRuntimePath, type BundledGatewayRuntime } from "../../runtime/command.ts";
import {
  ChannelSetupError,
  createChannelCli,
  preparePlugin,
  writeChannelConfig,
  type ChannelCli,
} from "./config.ts";
import { registerFeishuBot } from "./feishu-registration.ts";

// 绑定过程中的二维码和验证码只在此会话内使用。
const sessionTimeout = 12 * 60_000;
const sessionIdPattern = /^[0-9a-f-]{36}$/i;

type ScanSession = {
  channel: ScanChannel;
  port: number;
  abort: AbortController;
  timeout: ReturnType<typeof setTimeout>;
  result: ChannelSetupResult;
  child?: ChildProcessWithoutNullStreams;
};

const failure = (message: string): ChannelSetupResult => ({ phase: "error", message });
const errorResult = (error: unknown) =>
  failure(
    error instanceof ChannelSetupError
      ? error.message
      : "无法配置本机通道，请检查网关和网络后重试。",
  );

function runWeixinLogin(cli: ChannelCli, session: ScanSession) {
  session.abort.signal.throwIfAborted();
  const { command, env } = cli;
  const child = spawn(
    command.executable,
    [...command.args, "channels", "login", "--channel", "openclaw-weixin"],
    {
      cwd: command.stateDir,
      env,
      signal: session.abort.signal,
      killSignal: "SIGKILL",
      windowsHide: true,
    },
  );
  session.child = child;
  let remainder = "";
  let connected = false;
  let stopAfterSave: ReturnType<typeof setTimeout> | undefined;
  child.stdin.on("error", () => {});
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    // 插件按行输出二维码，验证码提示没有换行。保留末尾并等下一段输出补齐。
    const lines = (remainder + chunk).split(/[\r\n]+/);
    remainder = (lines.pop() ?? "").slice(-4_096);
    for (const line of lines) {
      const url = URL.parse(line.trim());
      if (
        url &&
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        (url.hostname === "weixin.qq.com" || url.hostname.endsWith(".weixin.qq.com"))
      ) {
        session.result = { phase: "scan", qrUrl: url.href };
      } else if (line.includes("正在刷新二维码") || line.includes("二维码已过期，正在刷新")) {
        session.result = { phase: "starting" };
      } else if (line.trim() === "正在验证" && session.result.phase === "scan") {
        session.result = { ...session.result, scanned: true, needsCode: false };
      } else if (
        !connected &&
        (line.includes("已将此 OpenClaw 连接到微信") || line.includes("已连接过此 OpenClaw"))
      ) {
        connected = true;
        session.result = { phase: "saving" };
        // 插件确认凭据已保存后关闭输入，回收仍在等待的 CLI 进程。
        child.stdin.end();
        stopAfterSave = setTimeout(() => child.kill("SIGKILL"), 5_000);
      }
    }
    if (
      session.result.phase === "scan" &&
      /(?:输入手机微信显示的数字|数字不匹配).*：$/.test(remainder)
    ) {
      session.result = { ...session.result, scanned: true, needsCode: true };
      remainder = "";
    }
  });
  child.stderr.resume();
  return new Promise<void>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", () => {
      clearTimeout(stopAfterSave);
      if (connected) resolve();
      else reject(new ChannelSetupError("微信扫码未完成，请重新获取二维码。"));
    });
  });
}

// 管理扫码会话和手动接入，按网关状态目录排队写入配置。
export function createLocalChannelSettings(
  runtime: BundledGatewayRuntime = {
    root: resolveRuntimePath(),
    stateDir: localGatewayStateDir(),
    required: true,
  },
) {
  const sessions = new Map<string, ScanSession>();
  function cancel(sessionId: string, session: ScanSession) {
    clearTimeout(session.timeout);
    sessions.delete(sessionId);
    session.abort.abort();
  }

  async function scan(session: ScanSession) {
    const { channel, port, abort } = session;
    // 第一步，确认插件可以使用，再交给对应通道的扫码流程。
    const cli = await enqueueLocalConfig(runtime.stateDir, async () => {
      abort.signal.throwIfAborted();
      const target = await createChannelCli(runtime, port);
      await preparePlugin(target, channel);
      return target;
    });
    if (channel === "openclaw-weixin") {
      await runWeixinLogin(cli, session);
      // 第二步，微信插件保存扫码凭据后，再写入启用配置并让网关刷新账号。
      return enqueueLocalConfig(runtime.stateDir, () =>
        writeChannelConfig(cli, channel, {
          channelConfigUpdatedAt: new Date().toISOString(),
        }),
      );
    }

    // 第二步，飞书授权成功后再提交配置，避免扫码取消时写入未授权的账号。
    const credentials = await registerFeishuBot(abort.signal, (qrUrl, authorizationUrl) => {
      session.result = { phase: "scan", qrUrl, authorizationUrl };
    }).catch((error) => {
      throw new ChannelSetupError(
        error instanceof Error && error.message.startsWith("飞书")
          ? error.message
          : "无法访问飞书授权服务，请重试或手动填写。",
      );
    });
    const { openId, ...config } = credentials;
    session.result = { phase: "saving" };
    return enqueueLocalConfig(runtime.stateDir, () => {
      abort.signal.throwIfAborted();
      return writeChannelConfig(cli, "feishu", {
        ...config,
        connectionMode: "websocket",
        ...(openId ? { dmPolicy: "allowlist", allowFrom: [openId] } : { dmPolicy: "pairing" }),
      });
    });
  }

  async function request(port: number, input: ChannelSettingsRequest): Promise<ChannelSetupResult> {
    if (input?.action === "save" && ["feishu", "qqbot", "wecom"].includes(input.channel)) {
      const identifier = typeof input.identifier === "string" ? input.identifier.trim() : "";
      const secret = typeof input.secret === "string" ? input.secret.trim() : "";
      if (!identifier || identifier.length > 256 || !secret || secret.length > 2048)
        return failure("请填写有效的机器人凭据。");
      return enqueueLocalConfig(runtime.stateDir, async () => {
        const cli = await createChannelCli(runtime, port);
        // 第一步，确认通道插件已启用。第二步，按对应插件的字段保存凭据。
        await preparePlugin(cli, input.channel);
        const credentials =
          input.channel === "wecom"
            ? { botId: identifier, secret }
            : {
                appId: identifier,
                [input.channel === "qqbot" ? "clientSecret" : "appSecret"]: secret,
              };
        return writeChannelConfig(cli, input.channel, credentials);
      }).catch(errorResult);
    }
    if (
      !input ||
      typeof input !== "object" ||
      !("sessionId" in input) ||
      typeof input.sessionId !== "string" ||
      !sessionIdPattern.test(input.sessionId)
    ) {
      return failure("通道连接请求无效。");
    }
    const { sessionId } = input;
    const session = sessions.get(sessionId);
    if (input.action === "cancel") {
      if (session) cancel(sessionId, session);
      return { phase: "done", restartRequired: false };
    }
    if (input.action === "start" && ["openclaw-weixin", "feishu"].includes(input.channel)) {
      if (session) return session.result;
      if (
        [...sessions.values()].some(
          ({ channel, result }) =>
            channel === input.channel && result.phase !== "error" && result.phase !== "done",
        )
      )
        return failure("此通道正在扫码，请先完成当前连接。");
      const next: ScanSession = {
        channel: input.channel,
        port,
        abort: new AbortController(),
        result: { phase: "starting" },
        timeout: setTimeout(() => cancel(sessionId, next), sessionTimeout),
      };
      next.timeout.unref();
      sessions.set(sessionId, next);
      void scan(next)
        .catch(errorResult)
        .then((result) => {
          next.result = result;
        });
      return next.result;
    }
    if (!session || session.port !== port) return failure("连接已结束，请重新获取二维码。");
    if (input.action === "verify") {
      if (
        session.result.phase !== "scan" ||
        !session.result.needsCode ||
        !session.child?.stdin.writable
      ) {
        return failure("微信当前无需验证码。");
      }
      if (typeof input.code !== "string" || !/^\d{1,12}$/.test(input.code))
        return failure("请输入微信显示的数字。");
      session.child.stdin.write(input.code + "\n");
      session.result = { ...session.result, needsCode: false };
    }
    return session.result;
  }

  return {
    request,
    cancelSessions: () => {
      for (const [id, session] of sessions) cancel(id, session);
    },
  };
}
