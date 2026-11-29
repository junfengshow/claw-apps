import type { ReactNode } from "react";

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
