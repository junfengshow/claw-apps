import {
  Streamdown,
  defaultRehypePlugins,
  defaultRemarkPlugins,
  type Components,
} from "streamdown";

type MarkdownNode = { type: string; children?: MarkdownNode[] };

function removeRawHtml() {
  // 先移除原始 HTML 节点，保留普通文字和代码块里的示例。
  function strip(node: MarkdownNode) {
    if (!node.children) return;
    node.children = node.children.filter((child) => child.type !== "html");
    node.children.forEach(strip);
  }
  return strip;
}

const { raw: _raw, ...safeRehypePlugins } = defaultRehypePlugins;
const rehypePlugins = Object.values(safeRehypePlugins);
const remarkPlugins = [...Object.values(defaultRemarkPlugins), removeRawHtml];
const disallowedElements = ["img"];

const components: Components = {
  // 回复里的链接只允许 HTTP(S)，其余链接保留可读文字。
  a: ({ href, children }) =>
    href && /^https?:\/\//i.test(href) ? (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
};

export type ChatOutputProps = { text: string; streaming?: boolean };

export default function StreamdownOutput({ text, streaming = false }: ChatOutputProps) {
  // 生成中补齐尚未闭合的 Markdown，历史回复按完整文本渲染。
  return (
    <Streamdown
      className="chat-output"
      mode={streaming ? "streaming" : "static"}
      isAnimating={streaming}
      remarkPlugins={remarkPlugins}
      rehypePlugins={rehypePlugins}
      disallowedElements={disallowedElements}
      components={components}
      skipHtml
      controls={false}
      lineNumbers={false}
    >
      {text}
    </Streamdown>
  );
}
