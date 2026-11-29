import { showcaseThemes, type ShowcaseTheme } from "./showcase/themes.ts";

const prefix = "#/discover/preview/";

export function discoverPreviewHash(theme: ShowcaseTheme) {
  return `${prefix}${theme}`;
}

export function readDiscoverPreview(hash: string) {
  return showcaseThemes.find(({ id }) => discoverPreviewHash(id) === hash);
}
