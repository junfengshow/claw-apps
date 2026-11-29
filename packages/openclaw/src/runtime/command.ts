import { access, mkdir, readFile } from "node:fs/promises";
import { constants } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { bundledRuntimePath, preparedRuntimePath, RUNTIME_MANIFEST } from "./layout.ts";

export function resolveRuntimePath(resourcesDir?: string) {
  if (resourcesDir) return bundledRuntimePath(resourcesDir);

  // 通过包位置定位开发运行时，Electron 构建时会把主进程代码合并到应用目录。
  const require = createRequire(import.meta.url);
  return preparedRuntimePath(dirname(require.resolve("@claw-apps/openclaw/package.json")));
}

export interface BundledGatewayRuntime {
  root: string;
  stateDir: string;
  defaultPort?: number;
  required: boolean;
  // 源码启动的网关会同步 runtime:prepare 生成的模板。
  development?: boolean;
  // 安装版可传入主进程构建产物中携带的模板路径。
  mainWorkspaceTemplates?: string;
  // 应用 ID 对应构建后的覆盖模板目录，未提供目录时使用共享默认模板。
  agentTemplate?: string;
}

export interface GatewayCommand {
  executable: string;
  args: string[];
  stateDir?: string;
  nodeBinDir?: string;
}

function resolveRuntimeFile(root: string, entry: unknown) {
  if (typeof entry !== "string" || !entry || isAbsolute(entry)) throw new Error("运行时入口无效。");
  const path = resolve(root, entry);
  const fromRoot = relative(root, path);
  if (!fromRoot || isAbsolute(fromRoot) || fromRoot === ".." || fromRoot.startsWith(".." + sep)) {
    throw new Error("运行时入口超出安装目录。");
  }
  return path;
}

export async function resolveGatewayCommand(runtime?: BundledGatewayRuntime): Promise<GatewayCommand> {
  const systemCli = process.env.OPENCLAW_BIN;
  // 开发环境使用系统 CLI 时也沿用调用方指定的状态目录。
  const fallback = { executable: systemCli || "openclaw", args: [], stateDir: runtime?.stateDir };
  if (!runtime || (!runtime.required && systemCli)) return fallback;

  // 第一步，校验当前平台的运行时清单和可执行入口，开发模式缺少清单时可使用系统 CLI。
  let manifestText: string;
  try {
    manifestText = await readFile(join(runtime.root, RUNTIME_MANIFEST), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT" && !runtime.required) return fallback;
    throw new Error("无法读取 OpenClaw 运行时清单，请检查运行时是否已准备。", { cause: error });
  }

  let executable: string;
  let entry: string;
  try {
    const manifest = JSON.parse(manifestText);
    if (manifest.format !== 1 || manifest.platform !== process.platform || manifest.arch !== process.arch) {
      throw new Error("运行时清单与当前平台不匹配。");
    }
    executable = resolveRuntimeFile(runtime.root, manifest.nodeExecutable);
    entry = resolveRuntimeFile(runtime.root, manifest.openclawEntry);
    await Promise.all([access(executable, constants.X_OK), access(entry, constants.R_OK)]);
  } catch (error) {
    throw new Error("OpenClaw 运行时与当前平台不匹配或文件缺失。", { cause: error });
  }

  // 第二步，运行时资源用于执行，配置、模型凭据和会话写入独立的应用数据目录。
  await mkdir(runtime.stateDir, { recursive: true, mode: 0o700 });
  return { executable, args: [entry], stateDir: runtime.stateDir, nodeBinDir: dirname(executable) };
}
