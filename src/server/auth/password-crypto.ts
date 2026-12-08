import "server-only";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

function derive(password: string, salt: Buffer | string, legacy: boolean): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize(legacy ? "NFKC" : "NFC"), salt, legacy ? 64 : 32, {
      N: legacy ? 16_384 : 32_768, r: legacy ? 16 : 8, p: legacy ? 1 : 3, maxmem: 64 * 1024 * 1024,
    }, (error, hash) => error ? reject(error) : resolve(hash));
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, false);
  return `scrypt-v1:${salt.toString("hex")}:${key.toString("hex")}`;
}

export async function verifyPassword({ password, hash }: { password: string; hash: string }) {
  const current = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{64})$/.exec(hash);
  if (current?.[1] && current[2]) {
    return timingSafeEqual(await derive(password, Buffer.from(current[1], "hex"), false), Buffer.from(current[2], "hex"));
  }
  // Better Auth previously stored the salt as an ASCII hex string.
  const legacy = /^([a-f0-9]{32}):([a-f0-9]{128})$/.exec(hash);
  return !!legacy?.[1] && !!legacy[2] && timingSafeEqual(await derive(password, legacy[1], true), Buffer.from(legacy[2], "hex"));
}
