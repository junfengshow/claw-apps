import { useLayoutEffect, useRef, type RefObject } from "react";

type MessageEditorProps = {
  editorRef: RefObject<HTMLDivElement | null>;
  text: string;
  label: string;
  placeholder: string;
  disabled: boolean;
  readOnly: boolean;
  onChange: (text: string) => void;
  onSend: () => void;
  onPasteFiles: (files: File[]) => void;
};

function readText(editor: HTMLDivElement) {
  if (!editor.firstElementChild) return editor.textContent ?? "";
  // 删除全部文字后，浏览器可能留下用于定位光标的空行。
  if (editor.childNodes.length === 1 && editor.firstChild?.nodeName === "BR") return "";
  return editor.innerText;
}

export function MessageEditor({
  editorRef,
  text,
  label,
  placeholder,
  disabled,
  readOnly,
  onChange,
  onSend,
  onPasteFiles,
}: MessageEditorProps) {
  const composing = useRef(false);

  useLayoutEffect(() => {
    const editor = editorRef.current;
    // 仅在模板填入或草稿清空等外部更新时写入 DOM，普通输入保留原生光标和撤销记录。
    if (!editor || composing.current || readText(editor) === text) return;
    editor.textContent = text;
    if (editor === editor.ownerDocument.activeElement) {
      editor.ownerDocument.getSelection()?.collapse(editor, editor.childNodes.length);
    }
  }, [editorRef, text]);

  return (
    <div
      ref={editorRef}
      className="composer__editor"
      role="textbox"
      aria-label={label}
      aria-multiline="true"
      aria-placeholder={placeholder}
      aria-disabled={disabled || undefined}
      aria-readonly={readOnly || undefined}
      contentEditable={disabled || readOnly ? false : "plaintext-only"}
      tabIndex={disabled ? -1 : 0}
      data-placeholder={placeholder}
      data-empty={text === ""}
      onInput={(event) => onChange(readText(event.currentTarget))}
      onCompositionStart={() => {
        composing.current = true;
      }}
      onCompositionEnd={(event) => {
        composing.current = false;
        onChange(readText(event.currentTarget));
      }}
      onPaste={(event) => {
        const files = Array.from(event.clipboardData.files);
        if (disabled || readOnly || !files.length) return;
        if (!event.clipboardData.getData("text/plain")) event.preventDefault();
        onPasteFiles(files);
      }}
      onKeyDown={(event) => {
        // 中文输入法确认候选词时保留回车，Shift + Enter 使用编辑器的原生换行。
        if (
          event.key !== "Enter" ||
          event.shiftKey ||
          composing.current ||
          event.nativeEvent.isComposing ||
          event.keyCode === 229 ||
          disabled ||
          readOnly
        )
          return;
        event.preventDefault();
        onSend();
      }}
    />
  );
}
