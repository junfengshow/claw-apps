import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { packageDesktopApp } from "@claw-apps/desktop-electron/build/package-app";
import { desktopApp } from "../src/shared/app.ts";

await packageDesktopApp({
  appDir: join(import.meta.dirname, ".."),
  appId: "com.clawapps.desktop",
  productName: desktopApp.name,
  icon: fileURLToPath(import.meta.resolve("@claw-apps/ui/icons/logo/logo-red.png")),
  directoryOnly: process.argv.slice(2).includes("--dir"),
});
