import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "../button";

export function DestructiveActionDialog({
  title,
  description,
  confirmLabel,
  pendingLabel,
  failureMessage,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  pendingLabel: string;
  failureMessage: (error: unknown) => string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  function close() {
    // 先关闭原生模态框恢复焦点，再由调用方卸载组件。
    dialog.current?.close();
    onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await onConfirm();
      close();
    } catch (failure) {
      setError(failureMessage(failure));
      setPending(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="destructive-action-dialog"
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) close();
      }}
    >
      <form noValidate onSubmit={(event) => void submit(event)} aria-busy={pending}>
        <h2 id={titleId}>{title}</h2>
        <p id={descriptionId}>{description}</p>
        {error && (
          <p className="error-line" role="alert">
            {error}
          </p>
        )}
        <div className="destructive-action-dialog__actions">
          <Button variant="secondary" autoFocus onClick={close} disabled={pending}>
            取消
          </Button>
          <Button variant="danger" type="submit" disabled={pending}>
            {pending ? pendingLabel : confirmLabel}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
