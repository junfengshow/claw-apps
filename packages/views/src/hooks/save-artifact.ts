import { useRef, useState } from "react";
import { errorMessage, type DesktopLibrary, type LibraryEntry } from "@claw-apps/openclaw/gateway";

export function useArtifactSave(adapter?: DesktopLibrary) {
  const active = useRef(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; failed?: boolean }>();

  async function save(entry: LibraryEntry) {
    if (!adapter || active.current) return;
    active.current = true;
    setSaving(true);
    setFeedback(undefined);
    try {
      if (await adapter.save(entry.reference, entry.name))
        setFeedback({ text: `已保存「${entry.name}」。` });
    } catch (error) {
      setFeedback({ text: errorMessage(error), failed: true });
    } finally {
      active.current = false;
      setSaving(false);
    }
  }

  return { save, saving, feedback };
}
