import { Download, X } from "lucide-react";
import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { ChatOutput } from "@claw-apps/chat-output";
import "@claw-apps/chat-output/styles.css";
import { Button } from "@claw-apps/ui";
import type { FilePreview } from "./contract.ts";
import { staticHtmlPreview } from "./static-html";
import "./styles.css";

const PdfPreview = lazy(() => import("./pdf-preview"));

const messages = {
  unsupported: "这种文件格式暂不可在应用内预览",
  "too-large": "这个文件超过预览大小",
  encoding: "无法读取该文本的编码",
};

type PreviewLoader = () => Promise<FilePreview>;

type FilePreviewDialogProps = {
  name: string;
  load: PreviewLoader;
  onClose: () => void;
  save?: {
    onSave: () => void;
    disabled?: boolean;
    saving: boolean;
    feedback?: { text: string; failed?: boolean };
  };
};

export function FilePreviewDialog({ name, load, onClose, save }: FilePreviewDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    load: PreviewLoader;
    value?: FilePreview;
    error?: string;
  }>();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve()
      .then(load)
      .then((value) => {
        if (active) setResult({ load, value });
      })
      .catch((failure) => {
        if (active) {
          const error = failure instanceof Error ? failure.message : String(failure);
          setResult({ load, error: error || "无法读取预览。" });
        }
      });
    // 关闭或切换文件后丢弃旧响应，避免用上一份内容覆盖当前预览。
    return () => {
      active = false;
    };
  }, [attempt, load]);

  function close() {
    dialog.current?.close();
    onClose();
  }

  const current = result?.load === load ? result : undefined;
  const suffix = save && !save.disabled ? "，可以保存副本。" : "。";
  return (
    <dialog
      ref={dialog}
      className="artifact-preview"
      aria-labelledby={title}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header className="artifact-preview__header">
        <h2 id={title} title={name}>
          {name}
        </h2>
        {save && (
          <Button variant="secondary" onClick={save.onSave} disabled={save.saving || save.disabled}>
            <Download size={16} aria-hidden="true" />
            保存副本
          </Button>
        )}
        <button
          type="button"
          className="icon-button"
          autoFocus
          onClick={close}
          aria-label="关闭预览"
          title="关闭预览"
        >
          <X size={19} aria-hidden="true" />
        </button>
      </header>
      {(save?.saving || save?.feedback) && (
        <p className="artifact-preview__feedback" role={save.feedback?.failed ? "alert" : "status"}>
          {save.saving ? "正在保存产物…" : save.feedback?.text}
        </p>
      )}
      <div className="artifact-preview__content" aria-busy={!current}>
        {!current && (
          <p className="page-feedback" role="status">
            正在读取预览…
          </p>
        )}
        {current?.error && (
          <div className="artifact-preview__empty">
            <p className="error-line" role="alert">
              {current.error}
            </p>
            <Button
              variant="secondary"
              onClick={() => {
                setResult(undefined);
                setAttempt((previous) => previous + 1);
              }}
            >
              重试
            </Button>
          </div>
        )}
        {current?.value && <PreviewContent value={current.value} name={name} suffix={suffix} />}
      </div>
    </dialog>
  );
}

function PreviewContent({
  value,
  name,
  suffix,
}: {
  value: FilePreview;
  name: string;
  suffix: string;
}) {
  switch (value.kind) {
    case "unavailable":
      return (
        <p className="page-feedback" role="status">
          {messages[value.reason]}
          {suffix}
        </p>
      );
    case "text":
      return <pre className="artifact-preview__text">{value.text}</pre>;
    case "markdown":
      return (
        <div className="artifact-preview__markdown">
          <ChatOutput text={value.text} />
        </div>
      );
    case "html":
      return (
        <iframe title={`HTML 预览 · ${name}`} sandbox="" srcDoc={staticHtmlPreview(value.text)} />
      );
    case "image":
      return (
        <ImagePreview bytes={value.bytes} mimeType={value.mimeType} name={name} suffix={suffix} />
      );
    case "pdf":
      return (
        <Suspense
          fallback={
            <p className="page-feedback" role="status">
              正在加载 PDF 预览…
            </p>
          }
        >
          <PdfPreview bytes={value.bytes} suffix={suffix} />
        </Suspense>
      );
  }
}

function ImagePreview({
  bytes,
  mimeType,
  name,
  suffix,
}: {
  bytes: Uint8Array;
  mimeType: string;
  name: string;
  suffix: string;
}) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mimeType }));
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [bytes, mimeType]);

  if (failed)
    return (
      <p className="page-feedback" role="alert">
        图片无法读取{suffix}
      </p>
    );
  return (
    url && (
      <img
        className="artifact-preview__image"
        src={url}
        alt={name}
        onError={() => setFailed(true)}
      />
    )
  );
}
