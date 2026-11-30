const workspaceSetupFiles = new Set([
  "agents.md",
  "bootstrap.md",
  "heartbeat.md",
  "identity.md",
  "memory.md",
  "soul.md",
  "tools.md",
  "user.md",
]);

export function isTaskPath(path: unknown): path is string {
  if (typeof path !== "string" || !path || /[:\\\x00-\x1f]/.test(path)) return false;
  const parts = path.split("/");
  return (
    parts.every((part) => part && !part.startsWith(".")) &&
    !workspaceSetupFiles.has(path.toLowerCase()) &&
    !["memory", "skills"].includes(parts[0].toLowerCase())
  );
}
