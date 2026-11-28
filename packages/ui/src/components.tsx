import type { ButtonHTMLAttributes, ReactNode } from "react";
import { CircleAlert } from "lucide-react";

export function Button({ variant = "primary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost";
}) {
  return <button type="button" className={`button button--${variant} ${className}`} {...props} />;
}

export function EmptyState({ icon, title, children }: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-state__icon" aria-hidden="true">{icon}</div>
      <h1>{title}</h1>
      {children}
    </div>
  );
}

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
