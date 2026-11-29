import { createDesktopViteConfig } from "@claw-apps/desktop-electron/build/vite-config";
import react from "@vitejs/plugin-react";

export default createDesktopViteConfig(import.meta.dirname, [react()]);
