import { join } from "node:path";
import { packageDesktopApp } from "@claw-apps/desktop-electron/build/package-app";
import { desktopApp } from "../src/shared/app.ts";

await packageDesktopApp({
  appDir: join(import.meta.dirname, ".."),
  appId: desktopApp.bundleId,
  productName: desktopApp.name,
  icon: join(import.meta.dirname, "../assets/car.png"),
  directoryOnly: process.argv.slice(2).includes("--dir"),
});
