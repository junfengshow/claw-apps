export function staticHtmlPreview(text: string) {
  // 第一步，在惰性模板中移除嵌入页面、刷新指令和导航入口。
  const template = document.createElement("template");
  template.innerHTML = text;
  template.content
    .querySelectorAll("base, link, meta, script, iframe, frame, object, embed, portal, template")
    .forEach((element) => element.remove());
  for (const element of template.content.querySelectorAll("a, area")) {
    element.removeAttribute("href");
    element.removeAttribute("xlink:href");
  }

  // 第二步，在沙箱中展示静态内容。网络资源仅允许 HTTP 和 HTTPS 图片。
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: http: https:; form-action 'none'; base-uri 'none'">
</head><body>${template.innerHTML}</body></html>`;
}
