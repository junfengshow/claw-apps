import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { gatewayEnvironment } from "./desktop/local-process.ts";
import { desktopRuntimePath, resolveGatewayCommand, type BundledGatewayRuntime } from "./desktop/runtime.ts";
import { DEFAULT_GATEWAY_PORT } from "./index.ts";
import { ensureLocalGatewayConfig, localGatewayStateDir } from "./local-gateway-config.ts";
import type { ModelSettings, ModelSettingsAdapter, ModelSettingsUpdate } from "./model-settings.ts";

const exec = promisify(execFile);
const providerIdPattern = /^[a-z0-9][a-z0-9._-]{0,63}$/;

export class ModelSettingsError extends Error {}

function providerUrl(value: unknown) {
  const url = typeof value === "string" ? URL.parse(value.trim()) : null;
  return url && ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash
    ? url : null;
}

async function configCommand(runtime: BundledGatewayRuntime, args: string[]) {
  const command = await resolveGatewayCommand(runtime).catch(() => {
    throw new ModelSettingsError("OpenClaw 运行时不可用，请检查应用安装或本机网关环境。");
  });
  return exec(command.executable, [...command.args, "config", ...args], {
    cwd: runtime.stateDir,
    env: { ...gatewayEnvironment(command), OPENCLAW_GATEWAY_PORT: String(DEFAULT_GATEWAY_PORT) },
    timeout: 25_000,
    windowsHide: true,
  });
}

async function readConfigValue(runtime: BundledGatewayRuntime, path: string) {
  try {
    const { stdout } = await configCommand(runtime, ["get", path, "--json"]);
    return JSON.parse(stdout);
  } catch (error) {
    if (error instanceof ModelSettingsError) throw error;
    const output = (error as { stdout?: string }).stdout;
    if (output?.includes(`Config path is valid but unset: ${path}.`)) return undefined;
    throw new ModelSettingsError("无法读取本机 OpenClaw 模型配置。", { cause: error });
  }
}

async function loadModelSettings(runtime: BundledGatewayRuntime): Promise<ModelSettings> {
  // 第一步，首次打开设置时初始化配置，方便在启动网关前选好模型。
  await ensureLocalGatewayConfig(runtime.stateDir);
  // 第二步，由 CLI 解析配置并脱敏，只向界面返回表单需要的字段。
  const model = await readConfigValue(runtime, "agents.defaults.model");
  const providers = await readConfigValue(runtime, "models.providers");
  return {
    primary: typeof model === "string" ? model : model?.primary ?? "",
    providers: Object.entries(providers ?? {}).map(([id, provider]) => {
      const { api, baseUrl, models, apiKey } = provider as {
        api?: string; baseUrl?: string; models?: { id: string }[]; apiKey?: unknown;
      };
      return { id, api, baseUrl: providerUrl(baseUrl) ? baseUrl : undefined, models: models?.map(({ id }) => id) ?? [], hasApiKey: Boolean(apiKey) };
    }),
  };
}

async function saveModelSettings(runtime: BundledGatewayRuntime, update: ModelSettingsUpdate) {
  const providerId = typeof update?.providerId === "string" ? update.providerId.trim() : "";
  const modelId = typeof update?.modelId === "string" ? update.modelId.trim() : "";
  if (!providerIdPattern.test(providerId) || !modelId || /\s/.test(modelId) || modelId.length > 256) {
    throw new ModelSettingsError("请输入有效的 Provider ID 和模型 ID。");
  }

  const provider = update.provider;
  if (provider && (!providerUrl(provider.baseUrl) || typeof provider.api !== "string" || !/^[a-z0-9-]{1,64}$/.test(provider.api))) {
    throw new ModelSettingsError("请选择 API 类型并填写有效的 HTTP 或 HTTPS 接口地址。");
  }
  await ensureLocalGatewayConfig(runtime.stateDir);

  const operations: { path: string; value: unknown }[] = [];
  if (provider) {
    const { api, baseUrl, apiKey, noAuth } = provider;
    // 第一步，只补充缺失的模型条目，保留已有模型的名称和能力配置。
    const providers = await readConfigValue(runtime, "models.providers");
    const exists = providers?.[providerId]?.models?.some((model: { id: string }) => model.id === modelId);
    const key = typeof apiKey === "string" ? apiKey.trim() : "";
    operations.push({
      path: `models.providers[${JSON.stringify(providerId)}]`,
      value: {
        api,
        baseUrl: baseUrl.trim(),
        ...(exists ? {} : { models: [{ id: modelId, name: modelId }] }),
        ...(noAuth === true ? { auth: "none" } : key ? { apiKey: key, auth: "api-key" } : {}),
      },
    });
  }
  // 合并 defaults 的对象更新，兼容字符串形式的旧配置并保留已有回退模型。
  operations.push({ path: "agents.defaults", value: { model: { primary: `${providerId}/${modelId}` } } });

  // 第二步，用 OpenClaw 校验并保存整批配置，密钥只通过权限受限的临时文件传递。
  const temporary = await mkdtemp(join(tmpdir(), "claw-apps-model-config-"));
  try {
    const batch = join(temporary, "batch.json");
    await writeFile(batch, JSON.stringify(operations), { mode: 0o600 });
    const { stdout } = await configCommand(runtime, ["set", "--merge", "--batch-file", batch]);
    return { restartRequired: /restart the gateway to apply/i.test(stdout) };
  } catch (error) {
    if (error instanceof ModelSettingsError) throw error;
    throw new ModelSettingsError("OpenClaw 未能保存配置，请检查 Provider 和模型设置后重试。");
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

export function createLocalModelSettings(runtime: BundledGatewayRuntime = {
  root: desktopRuntimePath(),
  stateDir: localGatewayStateDir(),
  required: true,
}): ModelSettingsAdapter {
  let pending = Promise.resolve();
  function enqueue<T>(operation: () => Promise<T>) {
    // 离线配置命令可能取得同一个状态数据库锁，读取和保存都按请求顺序执行。
    const result = pending.then(operation);
    pending = result.then(() => undefined, () => undefined);
    return result;
  }

  return {
    load: () => enqueue(() => loadModelSettings(runtime)),
    save: (update) => enqueue(() => saveModelSettings(runtime, update)),
  };
}
