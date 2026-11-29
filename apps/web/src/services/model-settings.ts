import type { ModelSettings, ModelSettingsAdapter, ModelSettingsUpdate } from "@claw-apps/openclaw/settings/models";
import { DEV_MODEL_SETTINGS_PATH } from "./endpoints";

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
