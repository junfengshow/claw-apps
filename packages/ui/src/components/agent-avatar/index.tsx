import { useState } from "react";

// 默认头像裁自 A24 发布的《哪吒之魔童闹海》宣传剧照。
// https://a24films.com/films/ne-zha-2
const defaultAvatar = new URL("./nezha.jpg", import.meta.url).href;
const imageSource =
  /^(?:https?:\/\/|data:image\/(?:avif|bmp|gif|ico|jpe?g|png|webp|x-icon);base64,)/i;

export function AgentAvatar({
  avatarUrl,
  emoji,
  size = "default",
}: {
  avatarUrl?: string;
  emoji?: string;
  size?: "default" | "small";
}) {
  const [failedSource, setFailedSource] = useState<string>();
  const source =
    avatarUrl && avatarUrl !== failedSource && imageSource.test(avatarUrl) ? avatarUrl : undefined;
  return (
    <span
      className={size === "small" ? "agent-avatar agent-avatar--small" : "agent-avatar"}
      aria-hidden="true"
    >
      {source ? (
        <img
          src={source}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailedSource(source)}
        />
      ) : (
        emoji || <img src={defaultAvatar} alt="" />
      )}
    </span>
  );
}
