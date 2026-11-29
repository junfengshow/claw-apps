import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { bundleOpenClawRuntime } from "@claw-apps/openclaw/build/bundle-runtime";
import { Arch, Platform, build } from "electron-builder";

const desktopDir = join(import.meta.dirname, "..");
const outDir = join(desktopDir, "out");
const appDir = join(outDir, "package-app");
const directoryOnly = process.argv.slice(2).includes("--dir");
const metadata = JSON.parse(await readFile(join(desktopDir, "package.json"), "utf8"));
const require = createRequire(import.meta.url);

// 第一步，复制已构建的应用文件，避免把工作区源码和开发依赖收进安装包。
await rm(appDir, { recursive: true, force: true });
await mkdir(join(appDir, "out"), { recursive: true });
for (const folder of ["main", "preload", "renderer"]) {
  await cp(join(outDir, folder), join(appDir, "out", folder), { recursive: true });
}
const { version, description, type, main } = metadata;
await writeFile(join(appDir, "package.json"), JSON.stringify({
  name: "claw-apps-desktop", version, description, type, main,
}, null, 2) + "\n");

// 第二步，打包应用构建产物，并在签名前把完整运行时复制到 ASAR 外。
require("electron");
await build({
  projectDir: desktopDir,
  targets: Platform.current().createTarget(directoryOnly ? ["dir"] : undefined, Arch[process.arch]),
  publish: "never",
  config: {
    appId: "com.clawapps.desktop",
    productName: "Claw Apps",
    electronVersion: metadata.devDependencies.electron,
    electronDist: join(dirname(require.resolve("electron/package.json")), "dist"),
    directories: { app: appDir, output: join(desktopDir, "dist") },
    // 默认文件规则会排除 node_modules，需要将主进程动态加载的 ws 显式加入 ASAR。
    files: ["out/**/*", { from: "out/main/node_modules/ws", to: "out/main/node_modules/ws" }],
    beforeBuild: () => false,
    async afterPack({ appOutDir, packager }) {
      await bundleOpenClawRuntime(packager.getResourcesDir(appOutDir));
    },
    mac: {
      target: "dmg",
      category: "public.app-category.productivity",
      icon: require.resolve("@claw-apps/ui/icons/logo/logo-red.png"),
    },
    win: { target: "nsis" },
    linux: { target: "AppImage", category: "Utility" },
  },
});
