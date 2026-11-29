import { errorMessage, type Session } from "@claw-apps/openclaw/gateway";
import { DestructiveActionDialog } from "@claw-apps/ui";
import { sessionName } from "../pages/agents";

export function SessionDeleteDialog({
  session,
  remove,
  onClose,
}: {
  session: Session;
  remove: (session: Session) => Promise<void>;
  onClose: () => void;
}) {
  return (
    <DestructiveActionDialog
      title="删除会话"
      description={`确认删除「${sessionName(session)}」及其聊天记录？`}
      confirmLabel="删除"
      pendingLabel="正在删除…"
      failureMessage={(error) => `删除失败。${errorMessage(error)}`}
      onConfirm={() => remove(session)}
      onClose={onClose}
    />
  );
}
