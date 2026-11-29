import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { bundleOpenClawRuntime } from "@claw-apps/openclaw/build/bundle-runtime";

export async function packageDesktopApp({ appDir, appId, productName, icon, directoryOnly }) {
  const outDir = join(appDir, "out");
  const stagingDir = join(outDir, "package-app");
  const packagePath = join(appDir, "package.json");
  const metadata = JSON.parse(await readFile(packagePath, "utf8"));
  const require = createRequire(packagePath);
  const { Arch, Platform, build } = require("electron-builder");

  // 第一步，复制已构建的应用文件，避免把工作区源码和开发依赖收进安装包。
  await rm(stagingDir, { recursive: true, force: true });
  await mkdir(join(stagingDir, "out"), { recursive: true });
  for (const folder of ["main", "preload", "renderer"]) {
    await cp(join(outDir, folder), join(stagingDir, "out", folder), { recursive: true });
  }
  const { name, version, description, type, main } = metadata;
  const packagedMetadata = {
    name: name.replace(/^@([^/]+)\//, "$1-"),
    version,
    description,
    type,
    main,
  };
  await writeFile(
    join(stagingDir, "package.json"),
    JSON.stringify(packagedMetadata, null, 2) + "\n",
  );

  // 第二步，使用当前应用安装的 Electron，在签名前把完整运行时复制到 ASAR 外。
  require("electron");
  await build({
    projectDir: appDir,
    targets: Platform.current().createTarget(
      directoryOnly ? ["dir"] : undefined,
      Arch[process.arch],
    ),
    publish: "never",
    config: {
      appId,
      productName,
      electronVersion: metadata.devDependencies.electron,
      electronDist: join(dirname(require.resolve("electron/package.json")), "dist"),
      directories: { app: stagingDir, output: join(appDir, "dist") },
      // 默认文件规则排除 node_modules，显式收录主进程动态加载的 ws。
      files: ["out/**/*", { from: "out/main/node_modules/ws", to: "out/main/node_modules/ws" }],
      beforeBuild: () => false,
      async afterPack({ appOutDir, packager }) {
        await bundleOpenClawRuntime(packager.getResourcesDir(appOutDir));
      },
      mac: { target: "dmg", category: "public.app-category.productivity", icon },
      win: { target: "nsis" },
      linux: { target: "AppImage", category: "Utility" },
    },
  });
}
