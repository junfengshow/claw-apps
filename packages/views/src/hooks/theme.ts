import { useEffect, useLayoutEffect, useState } from "react";

export type ThemePreference = "system" | "light" | "dark";
const storageKey = "claw-apps:theme";
const systemColorScheme = "(prefers-color-scheme: dark)";

function readTheme(): ThemePreference {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // 本地存储不可用时，仍可在当前窗口切换主题。
  }
  return "system";
}

export function useTheme() {
  const [preference, setPreference] = useState(readTheme);
  const [systemDark, setSystemDark] = useState(() => matchMedia(systemColorScheme).matches);
  const theme = preference === "system" ? (systemDark ? "dark" : "light") : preference;

  useEffect(() => {
    // 独立窗口与工作台共用主题偏好，其他窗口切换时立即同步。
    function sync(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) setPreference(readTheme());
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  useEffect(() => {
    if (preference !== "system") return;
    const query = matchMedia(systemColorScheme);
    const sync = () => setSystemDark(query.matches);
    query.addEventListener("change", sync);
    sync();
    return () => query.removeEventListener("change", sync);
  }, [preference]);

  // 在页面绘制前更新根节点，让弹层、表单和滚动条一同应用主题。
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function setThemePreference(next: ThemePreference) {
    setPreference(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // 保存失败只影响下次打开时的偏好。
    }
  }

  return { preference, setThemePreference };
}
