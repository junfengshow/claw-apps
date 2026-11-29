import type { LogScope } from "@claw-apps/desktop-logger/contract";

export const sourceLabels: Record<LogScope, string> = {
  desktop: "桌面端",
  renderer: "页面渲染",
  gateway: "网关",
  ipc: "应用请求",
  models: "模型配置",
  channels: "通道配置",
};

const eventLabels: Record<string, string> = {
  startup_started: "桌面端开始启动",
  electron_ready: "桌面端已就绪",
  shutdown_started: "桌面端开始退出",
  shutdown_completed: "桌面端已退出",
  shutdown_failed: "桌面端退出失败",
  main_process_error: "桌面主进程异常",
  child_process_exited: "桌面子进程异常退出",
  window_load_failed: "页面加载失败",
  preload_failed: "页面初始化失败",
  renderer_exited: "页面进程异常退出",
  script_error: "页面脚本异常",
  unhandled_rejection: "页面异步任务异常",
  operation_completed: "操作已完成",
  operation_failed: "操作失败",
  connect_started: "开始连接网关",
  local_gateway_reused: "复用本机网关",
  waiting_for_port: "等待网关端口释放",
  local_gateway_spawned: "启动本机网关",
  local_gateway_ready: "本机网关已就绪",
  local_gateway_exited: "本机网关已退出",
  handshake_succeeded: "网关握手成功",
  socket_closed: "网关连接已断开",
  local_gateway_handoff_scheduled: "等待网关交接",
  reconnected: "网关已重连",
  connection_failed: "网关连接失败",
};

const operationLabels: Record<string, string> = {
  load: "读取配置",
  save: "保存配置",
  start: "发起扫码",
  verify: "提交验证",
  status: "查询扫码结果",
  cancel: "取消扫码",
  invalid: "校验请求",
  "agents.list": "读取助手列表",
  "channels.status": "读取通道状态",
  "models.list": "读取模型列表",
  "sessions.list": "读取会话列表",
  "sessions.subscribe": "订阅会话更新",
  "sessions.create": "创建会话",
  "sessions.patch": "更新会话",
  "sessions.delete": "删除会话",
  "chat.history": "读取会话记录",
  "chat.send": "发送消息",
  "chat.abort": "停止生成",
  "connectors.list": "读取连接器列表",
};

const dateTime = new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "medium" });

export function formatLogTime(time: string) {
  return dateTime.format(new Date(time));
}

export function logEventLabel(event: string, operation?: unknown) {
  if (
    (event === "operation_completed" || event === "operation_failed") &&
    typeof operation === "string" &&
    Object.hasOwn(operationLabels, operation)
  ) {
    return `${operationLabels[operation]}${event === "operation_completed" ? "已完成" : "失败"}`;
  }
  return Object.hasOwn(eventLabels, event) ? eventLabels[event] : event;
}
