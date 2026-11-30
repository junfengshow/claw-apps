import type { DeviceIdentity } from "@openclaw/gateway-client";
import { createHash, createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

function rawPublicKey(pem: string) {
  return createPublicKey(pem).export({ format: "der", type: "spki" }).subarray(-32);
}

export function loadDeviceIdentity(path: string): DeviceIdentity {
  try {
    const identity = JSON.parse(readFileSync(path, "utf8")) as DeviceIdentity;
    if (identity.deviceId && identity.privateKeyPem && identity.publicKeyPem) return identity;
    throw new Error("OpenClaw 设备身份文件不完整。");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  const keys = generateKeyPairSync("ed25519");
  const publicKeyPem = keys.publicKey.export({ format: "pem", type: "spki" }).toString();
  const privateKeyPem = keys.privateKey.export({ format: "pem", type: "pkcs8" }).toString();
  const deviceId = createHash("sha256").update(rawPublicKey(publicKeyPem)).digest("hex");
  const identity = { deviceId, publicKeyPem, privateKeyPem };
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(identity), { mode: 0o600, flag: "wx" });
  return identity;
}

export const deviceSigning = {
  publicKeyRawBase64UrlFromPem: (pem: string) => rawPublicKey(pem).toString("base64url"),
  signDevicePayload: (pem: string, payload: string) =>
    sign(null, Buffer.from(payload), pem).toString("base64url"),
};
