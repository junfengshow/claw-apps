import { CircleAlert } from "lucide-react";

const statusText = {
  idle: "未连接",
  connecting: "连接中",
  connected: "已连接",
  error: "连接失败",
};

export function StatusBadge({ phase, label = statusText[phase] }: { phase: keyof typeof statusText; label?: string }) {
  return (
    <span className={`status status--${phase}`} role="status">
      {phase === "error" ? <CircleAlert size={13} /> : <span className="status__dot" />}
      {label}
    </span>
  );
}
