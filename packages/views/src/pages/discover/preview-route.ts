const prefix = "#/discover/preview/";

const showcaseDiscoverPreview = {
  hash: `${prefix}showcase`,
  name: "作品展示",
} as const;

const legacyShowcaseIds = ["editorial", "night", "collage", "organic", "blueprint"];

export function readDiscoverPreview(hash: string) {
  if (hash === showcaseDiscoverPreview.hash) return showcaseDiscoverPreview;
  if (!hash.startsWith(prefix)) return undefined;
  // 旧主题链接统一打开作品展示。
  if (legacyShowcaseIds.includes(hash.slice(prefix.length))) return showcaseDiscoverPreview;
}
