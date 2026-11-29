import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { DEFAULT_GATEWAY_PORT } from "../../gateway/connection.ts";
import type { ModelSettings, ModelSettingsAdapter, ModelSettingsUpdate } from "./contract.ts";
import { resolveRuntimePath, resolveGatewayCommand, type BundledGatewayRuntime } from "../../runtime/command.ts";
import { gatewayEnvironment } from "../../runtime/environment.ts";
import { enqueueLocalConfig } from "../config-queue.ts";
import { ensureLocalGatewayConfig, localGatewayStateDir } from "../../gateway/local/config.ts";
import { readLocalFileIfPresent } from "../../gateway/local/files.ts";

const exec = promisify(execFile);
const providerIdPattern = /^[a-z0-9][a-z0-9._-]{0,63}$/;

export class ModelSettingsError extends Error {}

type SavedModel = string | { primary?: string };
type SavedProvider = { api?: string; baseUrl?: string; models?: { id: string }[]; apiKey?: unknown };
type SavedProviders = Record<string, SavedProvider>;
type LocalModelConfig = {
  agents?: { defaults?: { model?: SavedModel } };
  models?: { providers?: SavedProviders };
};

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
    env: {
      ...gatewayEnvironment(command),
      OPENCLAW_GATEWAY_PORT: String(runtime.defaultPort ?? DEFAULT_GATEWAY_PORT),
    },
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

function summarizeModelSettings(model?: SavedModel, providers?: SavedProviders): ModelSettings {
  const primary = typeof model === "string" ? model : model?.primary;
  // 只向界面返回表单字段，API Key 仅用于计算已配置状态。
  return {
    primary: typeof primary === "string" ? primary : "",
    providers: Object.entries(providers ?? {}).map(([id, { api, baseUrl, models, apiKey }]) => ({
      id,
      api: typeof api === "string" ? api : undefined,
      baseUrl: providerUrl(baseUrl) ? baseUrl : undefined,
      models: models?.flatMap(({ id }) => (typeof id === "string" ? [id] : [])) ?? [],
      hasApiKey: Boolean(apiKey),
    })),
  };
}

function needsConfigResolution(value: unknown): boolean {
  if (typeof value === "string") return value.includes("${");
  return value !== null && typeof value === "object" &&
    (Object.hasOwn(value, "$include") || Object.values(value).some(needsConfigResolution));
}

async function loadModelSettings(runtime: BundledGatewayRuntime): Promise<ModelSettings> {
  // 第一步，初始化缺失的配置，让网关启动前也能打开模型设置。
  await ensureLocalGatewayConfig(runtime.stateDir, runtime.defaultPort);

  // 第二步，普通 JSON 一次读出默认模型和 Provider，避免为每个字段启动 CLI。
  try {
    const contents = await readLocalFileIfPresent(join(runtime.stateDir, "openclaw.json"));
    if (contents) {
      const config: LocalModelConfig = JSON.parse(contents.toString("utf8"));
      if (config && typeof config === "object" && !Array.isArray(config) && !needsConfigResolution(config)) {
        return summarizeModelSettings(config.agents?.defaults?.model, config.models?.providers);
      }
    }
  } catch {
    // JSON5 或异常配置交给 OpenClaw 解析和校验，沿用它的读取错误。
  }

  // 第三步，包含引用或变量时由 CLI 读取实际生效的值。
  const model = await readConfigValue(runtime, "agents.defaults.model");
  const providers = await readConfigValue(runtime, "models.providers");
  return summarizeModelSettings(model, providers);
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
  await ensureLocalGatewayConfig(runtime.stateDir, runtime.defaultPort);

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
  root: resolveRuntimePath(),
  stateDir: localGatewayStateDir(),
  required: true,
}): ModelSettingsAdapter {
  return {
    load: () => enqueueLocalConfig(runtime.stateDir, () => loadModelSettings(runtime)),
    save: (update) => enqueueLocalConfig(runtime.stateDir, () => saveModelSettings(runtime, update)),
  };
}
