const configQueues = new Map<string, Promise<void>>();

export function enqueueLocalConfig<T>(stateDir: string, operation: () => Promise<T>) {
  // 同进程的配置操作按状态目录排队，避免离线命令竞争数据库锁。
  const result = (configQueues.get(stateDir) ?? Promise.resolve()).then(operation);
  const pending = result.then(() => undefined, () => undefined);
  configQueues.set(stateDir, pending);
  void pending.then(() => {
    if (configQueues.get(stateDir) === pending) configQueues.delete(stateDir);
  });
  return result;
}
