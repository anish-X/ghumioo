import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const secretFormatVersion = 1;
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function totpSetupKey(secret: Buffer) {
  const bits = [...secret].map((byte) => byte.toString(2).padStart(8, "0")).join("");
  return (bits.match(/.{1,5}/g) ?? []).map((group) => alphabet[Number.parseInt(group.padEnd(5, "0"), 2)]).join("");
}

export function totpUri(email: string, setupKey: string) {
  const parameters = new URLSearchParams({ secret: setupKey, issuer: "Ghumioo", algorithm: "SHA1", digits: "6", period: "30" });
  return `otpauth://totp/Ghumioo:${encodeURIComponent(email)}?${parameters}`;
}

function totpCode(secret: Buffer, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", secret).update(counter).digest();
  const offset = digest.readUInt8(19) & 0x0f;
  const code = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return Buffer.from(code.toString().padStart(6, "0"));
}

export function matchingTotpStep(secret: Buffer, code: string, now: number, lastStep = -1) {
  if (secret.length !== 20 || !/^[0-9]{6}$/.test(code)) return;
  const candidate = Buffer.from(code);
  const current = Math.floor(now / 30_000);
  let matched: number | undefined;
  // Prefer the newest match if adjacent steps happen to have the same six digits.
  for (const step of [current - 1, current, current + 1]) {
    if (step >= 0 && timingSafeEqual(candidate, totpCode(secret, step)) && step > lastStep) matched = step;
  }
  return matched;
}

type SecretContext = { id: string; userId: string; grantId: string; origin: string };
const contextBytes = ({ id, userId, grantId, origin }: SecretContext) =>
  Buffer.from(JSON.stringify(["ghumioo/operator-totp/aes-256-gcm/v1", id, userId, grantId, origin]));

export function sealTotpSecret(secret: Buffer, key: Buffer, context: SecretContext) {
  if (secret.length !== 20 || key.length !== 32) throw new Error("Invalid operator TOTP encryption configuration.");
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(contextBytes(context));
  const ciphertext = Buffer.concat([cipher.update(secret), cipher.final()]);
  return Buffer.concat([Buffer.from([secretFormatVersion]), nonce, cipher.getAuthTag(), ciphertext]);
}

export function openTotpSecret(sealed: Buffer, key: Buffer | undefined, context: SecretContext) {
  if (sealed.length !== 49 || sealed[0] !== secretFormatVersion || key?.length !== 32) return;
  try {
    const cipher = createDecipheriv("aes-256-gcm", key, sealed.subarray(1, 13));
    cipher.setAAD(contextBytes(context));
    cipher.setAuthTag(sealed.subarray(13, 29));
    return Buffer.concat([cipher.update(sealed.subarray(29)), cipher.final()]);
  } catch {
    return;
  }
}

export function generateRecoveryCodes() {
  return Array.from({ length: 10 }, () => randomBytes(16).toString("hex").match(/.{8}/g)!.join("-"));
}

export function recoveryDigest(code: string) {
  return createHash("sha256").update("ghumioo/operator-recovery/v1:").update(code.toLowerCase()).digest();
}
