import { Download, Eye, File } from "lucide-react";
import { useEffect, useState } from "react";
import { isAppSessionKey, type LibraryEntry } from "@claw-apps/openclaw/gateway";
import { Button } from "@claw-apps/ui";
import { useApp } from "../hooks/gateway";
import { useArtifactSave } from "../hooks/save-artifact";
import { ArtifactPreviewDialog } from "./artifact-preview";

export function ChatArtifacts({
  sessionKey,
  agentId,
  attachments,
  historicalFiles,
}: {
  sessionKey: string;
  agentId: string;
  attachments: string[];
  historicalFiles: string[];
}) {
  const { gateway, library, status, id } = useApp();
  const connected = status.phase === "connected";
  const supported = Boolean(library && isAppSessionKey(sessionKey, id, agentId));
  const [items, setItems] = useState<LibraryEntry[]>([]);
  const [written, setWritten] = useState<string[]>([]);
  const [preview, setPreview] = useState<LibraryEntry>();
  const { save, saving, feedback } = useArtifactSave(library);

  useEffect(() => {
    if (!library || !connected || !supported) return;
    let alive = true;
    let reading = false;
    let refreshAgain = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let retried = false;

    function schedule() {
      if (!alive || timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        void read();
      }, 300);
    }

    function retryRead() {
      if (!alive || retried) return;
      retried = true;
      retry = setTimeout(schedule, 800);
    }

    async function read() {
      if (!alive || !library) return;
      if (reading) {
        refreshAgain = true;
        return;
      }
      reading = true;
      try {
        const result = await library.listSession(sessionKey);
        if (!alive) return;
        // 会话刚打开时，部分历史记录可能正在投影。查询不完整时补查一次。
        if (result.incomplete) retryRead();
        else {
          clearTimeout(retry);
          retried = false;
        }
        const available = new Set(result.entries.map(({ name }) => name));
        setWritten((names) =>
          names.length ? names.filter((name) => !available.has(name)) : names,
        );
        setItems((previous) => {
          if (!result.incomplete) return result.entries;
          // 一路资料查询暂时失败时，保留已显示的文件，等下一次会话更新再校对。
          const merged = new Map(previous.map((entry) => [keyFor(entry), entry]));
          for (const entry of result.entries) merged.set(keyFor(entry), entry);
          return [...merged.values()];
        });
      } catch {
        retryRead();
      } finally {
        reading = false;
        if (refreshAgain) {
          refreshAgain = false;
          schedule();
        }
      }
    }

    // 第一步，先订阅会话更新，具备文件记录时可在文字输出完成前显示结果。
    const unsubscribe = gateway.subscribe(({ chat, gap, sessionChanged, taskFile }) => {
      if (taskFile?.sessionKey === sessionKey) {
        setWritten((names) => (names.includes(taskFile.name) ? names : [...names, taskFile.name]));
        schedule();
      }
      if (
        gap ||
        sessionChanged?.key === sessionKey ||
        (chat?.sessionKey === sessionKey && chat.state !== "delta")
      ) {
        schedule();
      }
    });
    // 第二步，读取已有结果，覆盖刷新或重新打开历史会话。
    void read();
    return () => {
      alive = false;
      clearTimeout(timer);
      clearTimeout(retry);
      unsubscribe();
    };
  }, [connected, gateway, library, sessionKey, supported]);

  // 先补显示历史文件和流式附件的名称。预览和保存仍使用网关返回的产物标识。
  const available = new Set(items.map(({ name }) => name));
  const waiting = [...new Set([...written, ...attachments, ...historicalFiles])].filter(
    (name) => !available.has(name),
  );
  if (!supported || (!items.length && !waiting.length)) return null;
  return (
    <section className="message-results" aria-label="会话文件">
      <ul>
        {waiting.map((name) => (
          <li key={`recorded:${name}`}>
            <File size={17} aria-hidden="true" />
            <span>{name}</span>
            {written.includes(name) ? (
              <small>已写入</small>
            ) : (
              historicalFiles.includes(name) && <small>历史记录</small>
            )}
          </li>
        ))}
        {items.map((entry) => (
          <li key={keyFor(entry)}>
            <File size={17} aria-hidden="true" />
            <span>{entry.name}</span>
            {entry.downloadable && (
              <>
                <Button
                  variant="secondary"
                  disabled={!connected}
                  onClick={() => setPreview(entry)}
                  aria-label={`预览 ${entry.name}`}
                >
                  <Eye size={15} aria-hidden="true" />
                  预览
                </Button>
                <Button
                  variant="secondary"
                  disabled={saving || !connected}
                  onClick={() => void save(entry)}
                  aria-label={`保存 ${entry.name}`}
                >
                  <Download size={15} aria-hidden="true" />
                  保存副本
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
      {(saving || feedback) && (
        <p
          className={feedback?.failed ? "error-line" : "message__pending"}
          role={feedback?.failed ? "alert" : "status"}
        >
          {saving ? "正在保存产物…" : feedback?.text}
        </p>
      )}
      {preview && library && (
        <ArtifactPreviewDialog
          adapter={library}
          entry={preview}
          onClose={() => setPreview(undefined)}
        />
      )}
    </section>
  );
}

function keyFor({ reference }: LibraryEntry) {
  return `${reference.kind}:${reference.id}`;
}
