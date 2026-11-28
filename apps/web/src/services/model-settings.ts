import type { ModelSettings, ModelSettingsAdapter, ModelSettingsUpdate } from "@claw-apps/openclaw/model-settings";

// 与本机开发服务共用模型配置接口地址。
export const DEV_MODEL_SETTINGS_PATH = "/__claw-apps/model-settings";

async function request<T>(update?: ModelSettingsUpdate): Promise<T> {
  const response = await fetch(DEV_MODEL_SETTINGS_PATH, {
    method: update ? "PUT" : "POST",
    headers: update ? { "Content-Type": "application/json" } : undefined,
    body: update ? JSON.stringify(update) : undefined,
    mode: "same-origin",
    cache: "no-store",
    redirect: "error",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || "无法访问本机模型配置。");
  return data as T;
}

export const webModelSettings: ModelSettingsAdapter = {
  load: () => request<ModelSettings>(),
  save: (update) => request<{ restartRequired: boolean }>(update),
};
