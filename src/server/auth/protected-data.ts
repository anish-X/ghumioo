import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { foundationConfig } from "@/server/database/environment";

export function authKey(purpose: string) {
  const settings = foundationConfig();
  if (!settings) throw new Error("Account services are unavailable.");
  const secret = purpose === "mail" ? settings.AUTH_MAIL_KEY ?? settings.BETTER_AUTH_SECRET : settings.BETTER_AUTH_SECRET;
  return Buffer.from(hkdfSync("sha256", secret, "", `ghumioo/auth/v1/${purpose}`, 32));
}

export function seal(purpose: string, context: string, data: unknown) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", authKey(purpose), iv);
  cipher.setAAD(Buffer.from(context));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(data), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64url");
}

export function unseal(purpose: string, context: string, value: string): unknown {
  const data = Buffer.from(value, "base64url");
  const cipher = createDecipheriv("aes-256-gcm", authKey(purpose), data.subarray(0, 12));
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(data.subarray(12, 28));
  return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString("utf8"));
}
