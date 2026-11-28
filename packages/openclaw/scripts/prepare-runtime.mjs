import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { access, copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { delimiter, dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { preparedRuntimePath, RUNTIME_MANIFEST } from "../src/desktop/runtime-layout.ts";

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
const inputs = join(packageDir, "runtime");
const { platform, arch } = process;
const windows = platform === "win32";
const target = `${windows ? "win" : platform}-${arch}`;
const archiveRoot = `node-v${nodeVersion}-${target}`;
const archiveName = `${archiveRoot}.${windows ? "zip" : "tar.xz"}`;
const nodeExecutable = windows ? "node/node.exe" : "node/bin/node";
const npmCli = windows ? "node/node_modules/npm/bin/npm-cli.js" : "node/lib/node_modules/npm/bin/npm-cli.js";
const openclawEntry = "node_modules/openclaw/openclaw.mjs";
const archiveChecksum = nodeChecksums[`${platform}-${arch}`];

async function hasRuntime(expected) {
  try {
    const actual = JSON.parse(await readFile(join(runtimeDir, RUNTIME_MANIFEST), "utf8"));
    if (!Object.entries(expected).every(([key, value]) => actual[key] === value)) return false;
    await Promise.all([nodeExecutable, npmCli, openclawEntry].map((file) => access(join(runtimeDir, file))));
    return true;
  } catch {
    return false;
  }
}

async function downloadNode(directory) {
  const archive = join(directory, archiveName);
  const url = `https://nodejs.org/dist/v${nodeVersion}/${archiveName}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
  if (!response.ok || !response.body) throw new Error(`下载 Node.js 失败（HTTP ${response.status}）。`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(archive));
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(archive)) hash.update(chunk);
  if (hash.digest("hex") !== archiveChecksum) throw new Error("Node.js 压缩包的 SHA-256 校验失败。");

  execFileSync(windows ? "tar.exe" : "tar", ["-xf", archive, "-C", directory], { stdio: "inherit" });
}

async function prepareRuntime() {
  if (!archiveChecksum) throw new Error(`没有适用于 ${platform}-${arch} 的内置 Node.js。`);
  const descriptor = JSON.parse(await readFile(join(inputs, "package.json"), "utf8"));
  const lock = await readFile(join(inputs, "package-lock.json"));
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
    console.log(`复用已准备的 OpenClaw 运行时（${manifest.openclawVersion}）。${runtimeDir}`);
    return;
  }

  // 第一步，使用目标平台的固定 Node.js 二进制和 npm 锁文件准备完整运行时。
  await mkdir(outDir, { recursive: true });
  const temporary = await mkdtemp(join(outDir, ".runtime-"));
  const stage = join(temporary, "runtime");
  try {
    await mkdir(stage);
    console.log(`准备 ${target} 的 Node.js ${nodeVersion} 和 OpenClaw ${manifest.openclawVersion}。`);
    await downloadNode(temporary);
    await rename(join(temporary, archiveRoot), join(stage, "node"));
    await copyFile(join(inputs, "package.json"), join(stage, "package.json"));
    await writeFile(join(stage, "package-lock.json"), lock);

    const node = join(stage, nodeExecutable);
    const env = { ...process.env };
    const pathKey = Object.keys(env).find((key) => key.toUpperCase() === "PATH") ?? "PATH";
    env[pathKey] = [dirname(node), env[pathKey]].filter(Boolean).join(delimiter);
    delete env.ELECTRON_RUN_AS_NODE;
    execFileSync(node, [
      join(stage, npmCli), "ci", "--omit=dev", "--no-audit", "--no-fund",
    ], { cwd: stage, env, stdio: "inherit" });

    // 第二步，验证实际 CLI 可运行，再发布清单和运行时给应用打包。
    const cliVersion = execFileSync(node, [join(stage, openclawEntry), "--version"], {
      cwd: stage, env, encoding: "utf8", timeout: 30_000,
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

await prepareRuntime();
