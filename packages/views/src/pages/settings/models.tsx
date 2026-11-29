import { useEffect, useId, useState, type FormEvent } from "react";
import { errorMessage } from "@claw-apps/openclaw/gateway";
import {
  MODEL_PROVIDER_APIS,
  type ModelSettings,
  type ModelSettingsAdapter,
} from "@claw-apps/openclaw/settings/models";
import { Button } from "@claw-apps/ui";

function providerFields(provider?: ModelSettings["providers"][number]) {
  return {
    api: provider?.api ?? "openai-completions",
    baseUrl: provider?.baseUrl ?? "",
    apiKey: "",
    noAuth: false,
  };
}

export function ModelSettingsCard({ adapter }: { adapter: ModelSettingsAdapter }) {
  const [settings, setSettings] = useState<ModelSettings>();
  const [providerId, setProviderId] = useState("");
  const [modelId, setModelId] = useState("");
  const [editProvider, setEditProvider] = useState(true);
  const [provider, setProvider] = useState(() => providerFields());
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const providerList = useId();
  const modelList = useId();
  const configured = settings?.providers.find((entry) => entry.id === providerId.trim());

  useEffect(() => {
    let current = true;
    void adapter
      .load()
      .then((data) => {
        if (!current) return;
        // 默认模型用第一个斜杠分隔 Provider 和模型，保留模型 ID 内的其余路径。
        const separator = data.primary.indexOf("/");
        const id = separator < 0 ? "" : data.primary.slice(0, separator);
        const savedProvider = data.providers.find((entry) => entry.id === id);
        setSettings(data);
        setProviderId(id);
        setModelId(data.primary.slice(separator + 1));
        setEditProvider(!id || Boolean(savedProvider));
        setProvider(providerFields(savedProvider));
      })
      .catch((failure) => {
        if (current) setError(errorMessage(failure));
      });
    return () => {
      current = false;
    };
  }, [adapter]);

  function changeProvider(id: string) {
    setProviderId(id);
    setProvider(providerFields(settings?.providers.find((entry) => entry.id === id.trim())));
    setMessage("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setMessage("");
    try {
      const { restartRequired } = await adapter.save({
        providerId,
        modelId,
        provider: editProvider ? provider : undefined,
      });
      setProvider({ ...provider, apiKey: "" });
      setMessage(restartRequired ? "已保存。重启本机网关后生效。" : "已保存模型配置。");
      void adapter
        .load()
        .then(setSettings)
        .catch(() => {});
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="settings__card" aria-label="模型与 Provider">
      <div className="gateway-status">
        <h2>模型与 Provider</h2>
      </div>
      {settings ? (
        <form className="gateway-form" onSubmit={save}>
          <fieldset className="model-settings__fields" disabled={pending}>
            <label className="field">
              <span>Provider ID</span>
              <input
                required
                list={providerList}
                value={providerId}
                onChange={(event) => changeProvider(event.target.value)}
                placeholder="例如 openai 或 local"
                spellCheck={false}
                autoComplete="off"
              />
              <datalist id={providerList}>
                {settings.providers.map(({ id }) => (
                  <option key={id} value={id} />
                ))}
              </datalist>
            </label>
            <label className="field">
              <span>默认模型 ID</span>
              <input
                required
                list={modelList}
                value={modelId}
                onChange={(event) => setModelId(event.target.value)}
                spellCheck={false}
                autoComplete="off"
              />
              <datalist id={modelList}>
                {configured?.models.map((id) => (
                  <option key={id} value={id} />
                ))}
              </datalist>
            </label>
            <label className="model-settings__check">
              <input
                type="checkbox"
                checked={editProvider}
                onChange={(event) => setEditProvider(event.target.checked)}
              />
              配置 Provider 连接
            </label>
            {editProvider && (
              <>
                <label className="field">
                  <span>API 类型</span>
                  <select
                    value={provider.api}
                    onChange={(event) => setProvider({ ...provider, api: event.target.value })}
                  >
                    {MODEL_PROVIDER_APIS.map(({ value, label }) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                    {!MODEL_PROVIDER_APIS.some(({ value }) => value === provider.api) && (
                      <option value={provider.api}>{provider.api}</option>
                    )}
                  </select>
                </label>
                <label className="field">
                  <span>API 地址</span>
                  <input
                    type="url"
                    required
                    value={provider.baseUrl}
                    onChange={(event) => setProvider({ ...provider, baseUrl: event.target.value })}
                    placeholder="http://127.0.0.1:11434/v1"
                    spellCheck={false}
                    autoComplete="off"
                  />
                </label>
                <label className="field">
                  <span>API Key</span>
                  <input
                    type="password"
                    value={provider.apiKey}
                    disabled={provider.noAuth}
                    placeholder={configured?.hasApiKey ? "已配置，留空保留" : undefined}
                    autoComplete="new-password"
                    spellCheck={false}
                    onChange={(event) => setProvider({ ...provider, apiKey: event.target.value })}
                  />
                </label>
                <label className="model-settings__check">
                  <input
                    type="checkbox"
                    checked={provider.noAuth}
                    onChange={(event) => setProvider({ ...provider, noAuth: event.target.checked })}
                  />
                  无需认证
                </label>
              </>
            )}
          </fieldset>
          {error && (
            <p className="error-line" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="gateway-progress" role="status">
              {message}
            </p>
          )}
          <div className="gateway-actions">
            <Button type="submit" disabled={pending}>
              {pending ? "保存中…" : "保存配置"}
            </Button>
          </div>
        </form>
      ) : (
        <div className="gateway-form">
          {error ? (
            <p className="error-line" role="alert">
              {error}
            </p>
          ) : (
            <p className="gateway-progress" role="status">
              正在读取配置…
            </p>
          )}
        </div>
      )}
    </section>
  );
}
