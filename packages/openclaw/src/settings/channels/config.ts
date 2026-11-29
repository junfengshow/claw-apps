import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import runtimePackage from "../../runtime/npm/package.json" with { type: "json" };
import type { ChannelSetupResult, ManualChannel } from "./contract.ts";
import {
  resolveGatewayCommand,
  type BundledGatewayRuntime,
  type GatewayCommand,
} from "../../runtime/command.ts";
import { gatewayEnvironment } from "../../runtime/environment.ts";
import { ensureLocalGatewayConfig } from "../../gateway/local/config.ts";
import { channelPlugins } from "./plugins.ts";

// 通道的插件安装和配置写入统一使用当前网关的 OpenClaw CLI。
const exec = promisify(execFile);

export type ChannelCli = { command: GatewayCommand; env: NodeJS.ProcessEnv };

export class ChannelSetupError extends Error {}

export async function createChannelCli(
  runtime: BundledGatewayRuntime,
  port: number,
): Promise<ChannelCli> {
  const command = await resolveGatewayCommand(runtime);
  await mkdir(runtime.stateDir, { recursive: true, mode: 0o700 });
  await ensureLocalGatewayConfig(runtime.stateDir, port);
  return {
    command,
    env: {
      ...gatewayEnvironment(command),
      OPENCLAW_GATEWAY_PORT: String(port),
      FORCE_COLOR: "0",
    },
  };
}

function runCli({ command, env }: ChannelCli, args: string[], timeout = 30_000) {
  return exec(command.executable, [...command.args, ...args], {
    cwd: command.stateDir,
    env,
    timeout,
    killSignal: "SIGKILL",
    windowsHide: true,
  });
}

export async function preparePlugin(cli: ChannelCli, channel: keyof typeof channelPlugins) {
  const { id, packageName } = channelPlugins[channel];
  try {
    const { stdout } = await runCli(cli, ["plugins", "inspect", id, "--json"]).catch((error) => {
      if (error.stdout?.includes(`Plugin not found: ${id}.`)) return { stdout: "{}" };
      throw error;
    });
    const { plugin } = JSON.parse(stdout) as {
      plugin?: { enabled?: boolean; packageVersion?: string; packageName?: string };
    };
    // 旧网关可能仍优先加载手动安装的微信插件，其中这两个版本使用了已移除的 SDK 路径。
    const upgradeWeixin =
      channel === "openclaw-weixin" &&
      plugin?.packageName === packageName &&
      ["2.4.6", "2.4.8"].includes(plugin.packageVersion ?? "");
    // 条件 1，系统 CLI 缺少插件，或已安装的微信版本不兼容时，安装锁定版本。
    if (!plugin || upgradeWeixin) {
      const spec = `${packageName}@${runtimePackage.dependencies[packageName]}`;
      await runCli(
        cli,
        [
          "plugins",
          "install",
          `npm:${spec}`,
          "--pin",
          "--accept-capabilities",
          ...(upgradeWeixin ? ["--force"] : []),
        ],
        180_000,
      );
    } else if (!plugin.enabled) {
      // 条件 2，检测到插件但尚未启用时，直接使用现有插件。
      await runCli(cli, ["plugins", "enable", id, "--accept-capabilities"], 90_000);
    }
  } catch {
    throw new ChannelSetupError("无法安装或启用通道插件，请检查本机网关和 npm 网络后重试。");
  }
}

export async function writeChannelConfig(
  cli: ChannelCli,
  channel: ManualChannel | "openclaw-weixin",
  changes: Record<string, unknown>,
): Promise<ChannelSetupResult> {
  const path = `channels.${channel}`;
  try {
    const { stdout } = await runCli(cli, ["config", "get", path, "--json"]).catch((error) => {
      if (error.stdout?.includes(`Config path is valid but unset: ${path}.`))
        return { stdout: "{}" };
      throw error;
    });
    const saved = JSON.parse(stdout);
    // 手动接入沿用已设定的访问规则，扫码接入的飞书账号由已授权用户的 Open ID 限定。
    const hasDmPolicy = saved.dmPolicy !== undefined || saved.allowFrom !== undefined;
    const access =
      !hasDmPolicy && channel === "qqbot"
        ? { dmPolicy: "open", allowFrom: ["openclaw:approval-disabled"] }
        : !hasDmPolicy && channel === "wecom"
          ? { dmPolicy: "pairing" }
          : {};
    // 通过文件交给 CLI 校验并合并，密钥不出现在命令行参数中。
    const temporary = await mkdtemp(join(tmpdir(), "claw-apps-channel-"));
    try {
      const batch = join(temporary, "batch.json");
      await writeFile(
        batch,
        JSON.stringify([{ path, value: { ...access, ...changes, enabled: true } }]),
        { mode: 0o600 },
      );
      const updated = await runCli(cli, ["config", "set", "--merge", "--batch-file", batch]);
      return {
        phase: "done",
        restartRequired: /restart the gateway to apply/i.test(updated.stdout),
      };
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
  } catch {
    throw new ChannelSetupError("OpenClaw 未能保存通道配置，请检查凭据和网关状态后重试。");
  }
}
