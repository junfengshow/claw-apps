import { constants, existsSync } from "node:fs";
import { cp, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import {
  appAgentTemplatesPath,
  bundledPluginsPath,
  LOCAL_PLUGIN_INDEX,
  runtimeAgentsPath,
} from "../src/runtime/layout.ts";
import { channelPlugins } from "../src/settings/channels/plugins.ts";

const pinnedPackagesById = new Map(
  Object.values(channelPlugins).map(({ id, packageName }) => [id, packageName]),
);
const copyPackage = { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE };

async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (fallback !== undefined && error.code === "ENOENT") return fallback;
    throw error;
  }
}

async function readLocalPluginIds(runtimeDir, openclawEntry) {
  const extensions = bundledPluginsPath(runtimeDir, openclawEntry);
  const ids = await readJson(join(extensions, LOCAL_PLUGIN_INDEX), []);
  // 清单中的 ID 会作为扩展目录名使用，确保后续读取和清理只作用于对应插件。
  if (
    !Array.isArray(ids) ||
    ids.some(
      (id) => typeof id !== "string" || !id || id === "." || id === ".." || basename(id) !== id,
    )
  ) {
    throw new Error("本地插件清单无效。");
  }
  return ids;
}

async function buildPlugin(source, output, id, npm) {
  // 第一步，验证目录与声明的插件 ID，再把源码复制到临时目录构建。
  const manifest = await readJson(join(source, "openclaw.plugin.json"));
  if (manifest.id !== id) throw new Error(`本地插件目录 ${id} 必须与清单中的 ID 一致。`);
  const pkg = await readJson(join(source, "package.json"));
  await cp(source, output, {
    ...copyPackage,
    filter: (path) => !["node_modules", ".git", ".DS_Store"].includes(basename(path)),
  });
  // 第二步，使用随包 npm 安装插件的依赖。OpenClaw 本身由运行时提供。
  const hasDependencies = [pkg.dependencies, pkg.devDependencies, pkg.optionalDependencies].some(
    (dependencies) => Object.keys(dependencies ?? {}).length > 0,
  );
  if (hasDependencies) {
    const locked = existsSync(join(output, "package-lock.json"));
    npm(
      [
        locked ? "ci" : "install",
        ...(locked ? [] : ["--no-package-lock"]),
        "--legacy-peer-deps",
        "--no-audit",
        "--no-fund",
      ],
      output,
    );
  }
  // 第三步，构建声明了 build 的插件，完成后从产物移除开发依赖。
  if (pkg.scripts?.build) npm(["run", "build"], output);
  if (pkg.devDependencies && hasDependencies) {
    npm(["prune", "--omit=dev", "--legacy-peer-deps", "--no-audit", "--no-fund"], output);
  }
}

async function publishDirectory(source, destination, backup) {
  const existed = await rename(destination, backup).then(
    () => true,
    (error) => {
      if (error.code === "ENOENT") return false;
      throw error;
    },
  );
  try {
    await rename(source, destination);
  } catch (error) {
    // 发布失败时恢复上次的目录，避免留下缺少可用产物的路径。
    if (existed) await rename(backup, destination);
    throw error;
  }
}

async function stagePluginExtensions({ packageDir, runtimeDir, openclawEntry, temporary, npm }) {
  const sources = join(packageDir, "plugins");
  const sourceIds = new Set(
    (await readdir(sources, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
      .map((entry) => entry.name)
      .sort(),
  );
  const previousIds = new Set(await readLocalPluginIds(runtimeDir, openclawEntry));
  if (!sourceIds.size && !previousIds.size) return;

  // 第一步，从现有扩展目录制作待发布的版本，让未涉及的 OpenClaw 插件保留原样。
  const extensions = bundledPluginsPath(runtimeDir, openclawEntry);
  const staged = join(temporary, "extensions");
  await cp(extensions, staged, copyPackage);

  // 第二步，构建当前源码，按上次的清单清除已删除的本地插件。
  for (const id of new Set([...sourceIds, ...previousIds])) {
    const target = join(staged, id);
    const pinned = pinnedPackagesById.get(id);
    const hasSource = sourceIds.has(id);
    // 条件 1，允许覆盖项目锁定的通道插件或项目上次构建的插件。其余同名项属于 OpenClaw。
    if (hasSource && !pinned && !previousIds.has(id) && existsSync(target)) {
      throw new Error(`本地插件 ${id} 与 OpenClaw 自带插件重名。`);
    }
    await rm(target, { recursive: true, force: true });
    if (hasSource) {
      await buildPlugin(join(sources, id), target, id, npm);
    } else if (pinned) {
      // 条件 2，没了同 ID 的源码时，使用 npm 锁定的版本恢复随包通道插件。
      await cp(join(runtimeDir, "node_modules", pinned), target, copyPackage);
    }
  }
  await writeFile(join(staged, LOCAL_PLUGIN_INDEX), JSON.stringify([...sourceIds]) + "\n");
  return { source: staged, destination: extensions, count: sourceIds.size };
}

export async function prepareLocalAssets(packageDir, runtimeDir, openclawEntry, npm) {
  const temporary = await mkdtemp(join(runtimeDir, ".local-assets-"));
  try {
    // 第一步，在临时目录准备 Agent 和插件。任一插件构建失败时沿用上次成功的运行时。
    const agents = runtimeAgentsPath(temporary);
    const apps = join(packageDir, "../../apps");
    const templates = (await readdir(apps, { withFileTypes: true })).flatMap((entry) => {
      if (!entry.isDirectory()) return [];
      const source = appAgentTemplatesPath(join(apps, entry.name));
      return existsSync(source) ? [{ name: entry.name, source }] : [];
    });
    // 共享默认模板和各应用的 Agent 目录分别发布，保留各 Agent 自己的资料和 Skill。
    await Promise.all([
      cp(join(packageDir, "agents", "main"), join(agents, "main"), copyPackage),
      ...templates.map(({ name, source }) => cp(source, join(agents, name), copyPackage)),
    ]);
    const plugins = await stagePluginExtensions({
      packageDir,
      runtimeDir,
      openclawEntry,
      temporary,
      npm,
    });

    // 第二步，构建全部成功后才发布扩展和模板，供网关下次启动读取。
    if (plugins) {
      await publishDirectory(
        plugins.source,
        plugins.destination,
        join(temporary, "previous-extensions"),
      );
    }
    await publishDirectory(
      agents,
      runtimeAgentsPath(runtimeDir),
      join(temporary, "previous-agents"),
    );
    console.log(`已同步 Agent 模板和 ${plugins?.count ?? 0} 个本地插件。`);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
