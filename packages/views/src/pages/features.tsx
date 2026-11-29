import { AlarmClock, BookOpen, Compass, Puzzle } from "lucide-react";
import { EmptyState } from "@claw-apps/ui";
import { DiscoverPage } from "./discover";

export const workspaceFeatures = {
  extensions: { title: "专家 · 技能 · 连接器", Icon: Puzzle },
  "scheduled-tasks": { title: "定时任务", Icon: AlarmClock },
  library: { title: "资料库", Icon: BookOpen },
  discover: { title: "发现", Icon: Compass },
};

export type WorkspaceFeature = keyof typeof workspaceFeatures;

export function FeaturePage({ feature }: { feature: WorkspaceFeature }) {
  if (feature === "discover") return <DiscoverPage />;
  const { title, Icon } = workspaceFeatures[feature];
  return (
    <div className="landing">
      <EmptyState icon={<Icon size={32} strokeWidth={1.5} />} title={title} />
    </div>
  );
}
