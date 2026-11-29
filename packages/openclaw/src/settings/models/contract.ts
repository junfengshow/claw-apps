// 模型配置的字段和 IPC 名称由界面与本机服务共用。
export const MODEL_PROVIDER_APIS = [
  { value: "openai-completions", label: "OpenAI Chat Completions" },
  { value: "openai-responses", label: "OpenAI Responses" },
  { value: "anthropic-messages", label: "Anthropic Messages" },
  { value: "google-generative-ai", label: "Google Gemini" },
  { value: "ollama", label: "Ollama" },
];

export interface ModelSettings {
  primary: string;
  providers: { id: string; api?: string; baseUrl?: string; models: string[]; hasApiKey: boolean }[];
}

export interface ModelSettingsUpdate {
  providerId: string;
  modelId: string;
  provider?: { baseUrl: string; api: string; apiKey?: string; noAuth?: boolean };
}

export interface ModelSettingsAdapter {
  load(): Promise<ModelSettings>;
  save(update: ModelSettingsUpdate): Promise<{ restartRequired: boolean }>;
}

export const MODEL_SETTINGS_IPC = {
  load: "model-settings:load",
  save: "model-settings:save",
} as const;
