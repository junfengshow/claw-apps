import { exposeDesktopBridge } from "@claw-apps/desktop-electron/preload";

exposeDesktopBridge({ extensions: true, library: true });
