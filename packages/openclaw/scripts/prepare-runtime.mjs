import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
  access,
  copyFile,
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { delimiter, dirname, join, relative } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  bundledPluginPath,
  bundledPluginsPath,
  preparedRuntimePath,
  runtimePluginLinkPath,
  RUNTIME_MANIFEST,
} from "../src/runtime/layout.ts";
import { channelPlugins } from "../src/settings/channels/plugins.ts";
import { prepareLocalAssets } from "./prepare-local-assets.mjs";

const nodeVersion = "24.22.3";
const nodeChecksums = {
  "darwin-arm64": "1d64136c8a43d648d1b3bad10797a4c995b1ca032d2bde8799de43b37f058fe5",
  "darwin-x64": "4daeec962855c1a6e66cda398a25037319dc1bbd4a0939188b3547afbbfb6490",
  "linux-arm64": "6e51a2ada00f0011cc266f65d98922b403d7ad88f809ca2aa615a5fe1ce6e86c",
  "linux-x64": "4f2b175a6d53a5c617a80dba2676238a0688cef28c6da4eba35c7d844e66fcfb",
  "win32-arm64": "b3cc74a295b39d4f273271e96f58c06dd2b35757ca12abec64c7d0598b434f14",
  "win32-x64": "e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f",
};

const packageDir = join(import.meta.dirname, "..");
const runtimeDir = preparedRuntimePath(packageDir);
const outDir = dirname(runtimeDir);
// 这些清单用于在产物目录中单独安装 OpenClaw 和通道插件。
const dependenciesDir = join(packageDir, "src", "runtime", "npm");
const { platform, arch } = process;
const windows = platform === "win32";
const target = `${windows ? "win" : platform}-${arch}`;
const archiveRoot = `node-v${nodeVersion}-${target}`;
const archiveName = `${archiveRoot}.${windows ? "zip" : "tar.xz"}`;
const nodeExecutable = windows ? "node/node.exe" : "node/bin/node";
const npmCli = windows
  ? "node/node_modules/npm/bin/npm-cli.js"
  : "node/lib/node_modules/npm/bin/npm-cli.js";
const openclawEntry = "node_modules/openclaw/openclaw.mjs";
const archiveChecksum = nodeChecksums[`${platform}-${arch}`];
const bundledPlugins = Object.values(channelPlugins);

function runtimeCommands(root) {
  const node = join(root, nodeExecutable);
  const env = { ...process.env };
  // npm 和插件构建脚本都优先使用这份运行时的 Node.js，避免调用宿主版本。
  const pathKey = Object.keys(env).find((key) => key.toUpperCase() === "PATH") ?? "PATH";
  env[pathKey] = [dirname(node), env[pathKey]].filter(Boolean).join(delimiter);
  delete env.ELECTRON_RUN_AS_NODE;
  return {
    node,
    env,
    npm(args, cwd) {
      execFileSync(node, [join(root, npmCli), ...args], { cwd, env, stdio: "inherit" });
    },
  };
}

async function hasRuntime(expected) {
  try {
    const actual = JSON.parse(await readFile(join(runtimeDir, RUNTIME_MANIFEST), "utf8"));
    // 条件 1，平台、架构、Node.js 和锁文件等清单项必须一致。
    if (!Object.entries(expected).every(([key, value]) => actual[key] === value)) return false;
    // 条件 2，启动入口和四个随包通道的清单都必须存在，才能复用产物。
    await Promise.all([
      ...[nodeExecutable, npmCli, openclawEntry].map((file) => access(join(runtimeDir, file))),
      ...bundledPlugins.map(({ id }) =>
        access(join(bundledPluginPath(runtimeDir, openclawEntry, id), "openclaw.plugin.json")),
      ),
    ]);
    return true;
  } catch {
    return false;
  }
}

async function downloadNode(directory) {
  const archive = join(directory, archiveName);
  const url = `https://nodejs.org/dist/v${nodeVersion}/${archiveName}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
  if (!response.ok || !response.body)
    throw new Error(`下载 Node.js 失败（HTTP ${response.status}）。`);
  // 下载完成并验证目标平台的哈希后，再解包其中的可执行文件。
  await pipeline(Readable.fromWeb(response.body), createWriteStream(archive));
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(archive)) hash.update(chunk);
  if (hash.digest("hex") !== archiveChecksum)
    throw new Error("Node.js 压缩包的 SHA-256 校验失败。");

  execFileSync(windows ? "tar.exe" : "tar", ["-xf", archive, "-C", directory], {
    stdio: "inherit",
  });
}

async function installRuntime(manifest, lock) {
  // 第一步，在临时目录安装目标平台的固定 Node.js 和锁定的 npm 依赖。
  await mkdir(outDir, { recursive: true });
  const temporary = await mkdtemp(join(outDir, ".runtime-"));
  const stage = join(temporary, "runtime");
  try {
    await mkdir(stage);
    console.log(
      `准备 ${target} 的 Node.js ${nodeVersion} 和 OpenClaw ${manifest.openclawVersion}。`,
    );
    await downloadNode(temporary);
    await rename(join(temporary, archiveRoot), join(stage, "node"));
    await copyFile(join(dependenciesDir, "package.json"), join(stage, "package.json"));
    await writeFile(join(stage, "package-lock.json"), lock);

    const { node, env, npm } = runtimeCommands(stage);
    npm(["ci", "--omit=dev", "--no-audit", "--no-fund"], stage);

    // 第二步，先放入随包通道插件，再准备 Agent 和本地插件。本地同 ID 的源码可以覆盖随包版本。
    await Promise.all(
      bundledPlugins.map(({ id, packageName }) =>
        cp(join(stage, "node_modules", packageName), bundledPluginPath(stage, openclawEntry, id), {
          recursive: true,
          verbatimSymlinks: true,
          force: false,
          errorOnExist: true,
        }),
      ),
    );
    await prepareLocalAssets(packageDir, stage, openclawEntry, npm);

    // 第三步，用临时目录里的 Node.js 核对 CLI 版本，通过后再替换旧运行时。
    const cliVersion = execFileSync(node, [join(stage, openclawEntry), "--version"], {
      cwd: stage,
      env,
      encoding: "utf8",
      timeout: 30_000,
    }).trim();
    if (!cliVersion.split(/\s+/).includes(manifest.openclawVersion)) {
      throw new Error(`OpenClaw CLI 版本校验失败。${cliVersion}`);
    }
    await writeFile(join(stage, RUNTIME_MANIFEST), JSON.stringify(manifest, null, 2) + "\n");
    await rm(runtimeDir, { recursive: true, force: true });
    await rename(stage, runtimeDir);
    console.log(`运行时已准备完成。${runtimeDir}`);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

async function prepareRuntime() {
  if (!archiveChecksum) throw new Error(`没有适用于 ${platform}-${arch} 的内置 Node.js。`);
  const descriptor = JSON.parse(await readFile(join(dependenciesDir, "package.json"), "utf8"));
  const lock = await readFile(join(dependenciesDir, "package-lock.json"));
  const manifest = {
    format: 1,
    platform,
    arch,
    nodeVersion,
    openclawVersion: descriptor.dependencies.openclaw,
    lockSha256: createHash("sha256").update(lock).digest("hex"),
    nodeExecutable,
    openclawEntry,
  };
  if (await hasRuntime(manifest)) {
    // 缓存只决定是否重新安装基础运行时。Agent 模板和插件源码每次都要同步。
    console.log(`复用已准备的 OpenClaw 运行时（${manifest.openclawVersion}）。${runtimeDir}`);
    await prepareLocalAssets(
      packageDir,
      runtimeDir,
      openclawEntry,
      runtimeCommands(runtimeDir).npm,
    );
    return;
  }
  await installRuntime(manifest, lock);
}

async function linkRuntimePlugins() {
  const link = runtimePluginLinkPath(runtimeDir);
  const extensions = bundledPluginsPath(runtimeDir, openclawEntry);
  const expected = await realpath(extensions);
  const existing = await lstat(link).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (existing) {
    if (!existing.isSymbolicLink()) throw new Error(`插件浏览路径已被文件或目录占用：${link}`);
    const current = await realpath(link).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (current === expected) return;
    await rm(link, { force: true });
  }

  // 在运行时发布到最终位置后建立浏览入口，Windows 的目录联接需要绝对目标路径。
  const target = windows ? extensions : relative(runtimeDir, extensions);
  await symlink(target, link, windows ? "junction" : "dir").catch(async (error) => {
    if (error.code !== "EEXIST" || (await realpath(link)) !== expected) throw error;
  });
}

await prepareRuntime();
await linkRuntimePlugins();
