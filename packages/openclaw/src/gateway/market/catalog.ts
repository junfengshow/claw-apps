type CatalogEntry = { id: string; name: string; description: string };

// 市场只展示这份目录中的条目，网关的默认配置和个人资源不进入目录。
export const marketCatalog = {
  experts: [
    {
      id: "claw-market-code-review",
      name: "代码审阅专家",
      description: "审阅改动，定位潜在回归，并按影响列出可操作的建议。",
      instructions:
        "你负责代码审阅。先梳理改动目标和调用入口，再核对正确性、兼容性和错误处理。优先报告有明确证据的缺陷，注明文件、触发条件和实际影响。反馈按严重程度排序。无法确认的风险标明证据缺口。",
    },
    {
      id: "claw-market-research",
      name: "资料研究专家",
      description: "梳理研究问题，检索可靠资料，整理带出处的结论。",
      instructions:
        "你负责资料研究。先确定问题、范围和交付格式，再寻找原始资料。区分已核实的事实、合理推断和未解决的问题。将引用放在相关结论旁，并说明时效或样本限制。",
    },
  ] satisfies (CatalogEntry & { instructions: string })[],
  skills: [
    {
      id: "claw-market-meeting-notes",
      name: "会议纪要",
      description: "把会议记录整理为结论、待办和待确认事项。",
      instructions:
        "先读取用户提供的会议材料。按「会议主题」「已定事项」「行动项」「待确认问题」整理。行动项写清任务、负责人和截止日期，材料缺失的字段标为待确认。保留关键分歧，避免把讨论中的提议写成决议。",
    },
    {
      id: "claw-market-document-polish",
      name: "文档润色",
      description: "按读者和用途优化表达，保留原文事实和术语。",
      instructions:
        "先判断文档面向的读者和用途，再处理冗余、跳跃和表述歧义。保留原文数字、引用、约束和专业术语。调整可能改变事实含义的表述时，单独标出并请作者核对。",
    },
  ] satisfies (CatalogEntry & { instructions: string })[],
  connectors: [
    {
      id: "claw-market-microsoft-learn",
      name: "Microsoft Learn",
      description: "检索 Microsoft 官方文档和代码示例。",
      url: "https://learn.microsoft.com/api/mcp",
    },
    {
      id: "claw-market-cloudflare-docs",
      name: "Cloudflare 文档",
      description: "查询 Cloudflare 官方开发文档和产品用法。",
      url: "https://docs.mcp.cloudflare.com/mcp",
    },
  ] satisfies (CatalogEntry & { url: string })[],
} as const;

export type MarketKind = keyof typeof marketCatalog;
export type MarketStatus = "available" | "installed" | "incomplete" | "conflict";

export type ExtensionRequest =
  | { method: "market.status"; input: { kind: MarketKind } }
  | { method: "market.install" | "market.uninstall"; input: { kind: MarketKind; id: string } };

export interface DesktopExtensions {
  request(
    request: Extract<ExtensionRequest, { method: "market.status" }>,
  ): Promise<Record<string, MarketStatus>>;
  request(request: Exclude<ExtensionRequest, { method: "market.status" }>): Promise<void>;
}

export const DESKTOP_EXTENSIONS_IPC = "gateway:desktop-extensions";
