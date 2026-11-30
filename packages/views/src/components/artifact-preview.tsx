import { useCallback } from "react";
import { FilePreviewDialog } from "@claw-apps/file-preview";
import type { DesktopLibrary, LibraryEntry } from "@claw-apps/openclaw/gateway";
import { useArtifactSave } from "../hooks/save-artifact";

// 将会话产物的读取和保存接到通用文件预览组件。
export function ArtifactPreviewDialog({
  adapter,
  entry,
  onClose,
}: {
  adapter: DesktopLibrary;
  entry: LibraryEntry;
  onClose: () => void;
}) {
  const reference = entry.reference;
  const load = useCallback(() => adapter.preview(reference), [adapter, reference]);
  const { save, saving, feedback } = useArtifactSave(adapter);

  return (
    <FilePreviewDialog
      name={entry.name}
      load={load}
      onClose={onClose}
      save={{ onSave: () => void save(entry), disabled: !entry.downloadable, saving, feedback }}
    />
  );
}
