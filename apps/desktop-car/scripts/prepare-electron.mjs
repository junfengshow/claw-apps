import { join } from "node:path";
import { prepareElectron } from "@claw-apps/desktop-electron/build/prepare-electron";

prepareElectron(join(import.meta.dirname, ".."));
