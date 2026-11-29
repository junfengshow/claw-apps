import { Bot, Cpu, FileText, Monitor, Moon, Palette, Server, Settings, Sun } from "lucide-react";
import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { useOutletContext, useSearchParams } from "react-router";
import { useApp } from "../../hooks/gateway";
import type { ThemePreference } from "../../hooks/theme";
import type { WorkspaceState } from "../../hooks/workspace";
import { AssistantSettings } from "./assistant";
import { GatewaySettings } from "./gateway";
import { ModelSettingsCard } from "./models";

const themes = [
  { value: "system", label: "跟随系统", Icon: Monitor },
  { value: "light", label: "亮色", Icon: Sun },
  { value: "dark", label: "暗色", Icon: Moon },
] as const;

const settingsTabs = [
  { id: "appearance", label: "外观", Icon: Palette },
  { id: "gateway", label: "OpenClaw 网关", Icon: Server },
  { id: "models", label: "模型与 Provider", Icon: Cpu },
  { id: "assistant", label: "助理", Icon: Bot },
  { id: "logs", label: "日志", Icon: FileText },
] as const;

type SettingsTab = typeof settingsTabs[number]["id"];
type ThemeSettings = {
  preference: ThemePreference;
  setThemePreference: (theme: ThemePreference) => void;
};

function AppearanceSettings({ preference, setThemePreference }: ThemeSettings) {
  return (
    <section className="settings__card appearance">
      <h2>外观</h2>
      <fieldset className="appearance__options" aria-label="主题">
        {themes.map(({ value, label, Icon }) => (
          <label key={value} className={preference === value ? "is-selected" : undefined}>
            <input type="radio" name="theme" value={value} checked={preference === value}
              onChange={() => setThemePreference(value)} />
            <Icon size={16} /> {label}
          </label>
        ))}
      </fieldset>
    </section>
  );
}

export function SettingsPage({ logs }: { logs?: ReactNode } = {}) {
  const { modelSettings } = useApp();
  const { themeSettings } = useOutletContext<WorkspaceState>();
  const [search, setSearch] = useSearchParams();
  const tabs = settingsTabs.filter(
    ({ id }) => (id !== "models" || modelSettings) && (id !== "logs" || logs),
  );
  const active = tabs.find(({ id }) => id === search.get("tab"))?.id ?? "appearance";
  const idPrefix = useId();
  const [compact, setCompact] = useState(false);
  const [modelsVisited, setModelsVisited] = useState(active === "models");

  useEffect(() => {
    // 与窄屏样式同步，方向键与标签实际排列方向保持一致。
    const media = window.matchMedia("(max-width: 900px)");
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (active === "models") setModelsVisited(true);
  }, [active]);

  function selectTab(tab: SettingsTab) {
    if (tab === active) return;
    const query = new URLSearchParams(search);
    if (tab === "appearance") query.delete("tab");
    else query.set("tab", tab);
    setSearch(query, { replace: true });
  }

  function navigateTabs(event: KeyboardEvent<HTMLDivElement>) {
    const selected = tabs.findIndex(({ id }) => id === active);
    let index: number;
    switch (event.key) {
      case compact ? "ArrowLeft" : "ArrowUp": index = (selected + tabs.length - 1) % tabs.length; break;
      case compact ? "ArrowRight" : "ArrowDown": index = (selected + 1) % tabs.length; break;
      case "Home": index = 0; break;
      case "End": index = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    selectTab(tabs[index].id);
    event.currentTarget.querySelectorAll<HTMLButtonElement>("[role='tab']")[index]?.focus();
  }

  const panels = {
    appearance: <AppearanceSettings {...themeSettings} />,
    gateway: <GatewaySettings />,
    // 第一次打开模型标签时再读取配置，之后保留表单状态。
    models: modelSettings && (active === "models" || modelsVisited) && <ModelSettingsCard adapter={modelSettings} />,
    assistant: active === "assistant" && <AssistantSettings />,
    logs: active === "logs" && logs,
  };

  return (
    <section className="settings">
      <header className="settings__heading">
        <span className="settings__icon" aria-hidden="true"><Settings size={24} strokeWidth={1.65} /></span>
        <h1>设置</h1>
      </header>
      <div className="settings__layout">
        <div className="settings__tabs" role="tablist" aria-label="设置分类"
          aria-orientation={compact ? "horizontal" : "vertical"} onKeyDown={navigateTabs}>
          {tabs.map(({ id, label, Icon }) => (
            <button key={id} id={`${idPrefix}-${id}-tab`} className="settings__tab" type="button" role="tab"
              aria-controls={`${idPrefix}-${id}-panel`} aria-selected={id === active} tabIndex={id === active ? 0 : -1}
              onClick={() => selectTab(id)}>
              <Icon size={17} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
        <div className="settings__panels">
          {tabs.map(({ id }) => (
            <div key={id} id={`${idPrefix}-${id}-panel`} role="tabpanel"
              aria-labelledby={`${idPrefix}-${id}-tab`} hidden={id !== active} tabIndex={0}>
              {panels[id]}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
