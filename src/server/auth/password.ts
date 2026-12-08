import "server-only";
import { createHash } from "node:crypto";
import { foundationConfig } from "@/server/database/environment";
export { hashPassword, verifyPassword } from "./password-crypto";

export class PasswordPolicyError extends Error {
  constructor(readonly code: "WEAK_PASSWORD" | "PASSWORD_CHECK_UNAVAILABLE") {
    super(code);
  }
}

const common = new Set([
  "123456789012345", "passwordpassword", "password123456789", "qwertyuiopasdfgh", "letmeinletmeinletmein",
  "correcthorsebatterystaple", "iloveyouiloveyou", "adminadminadmin", "ghumiooghumioo123",
]);

export async function validateNewPassword(value: string) {
  const normalized = value.normalize("NFC");
  const length = [...normalized].length;
  if (length < 15 || length > 128 || common.has(normalized.toLowerCase()) || /^([\s\S])\1+$/u.test(normalized)) {
    throw new PasswordPolicyError("WEAK_PASSWORD");
  }
  // Local, offline development keeps the blocklist above. Public environments fail
  // closed if the breach corpus cannot be checked.
  if (foundationConfig()?.local) return;
  const digest = createHash("sha1").update(normalized).digest("hex").toUpperCase();
  let entries: string;
  try {
    const response = await fetch(`https://api.pwnedpasswords.com/range/${digest.slice(0, 5)}`, {
      headers: { "Add-Padding": "true", "User-Agent": "Ghumioo" },
      redirect: "error", signal: AbortSignal.timeout(3_000), cache: "no-store",
    });
    if (!response.ok) throw new Error();
    entries = await response.text();
    if (!/^[A-F0-9]{35}:\d+\r?$/m.test(entries)) throw new Error();
  } catch {
    throw new PasswordPolicyError("PASSWORD_CHECK_UNAVAILABLE");
  }
  if (entries.split(/\r?\n/).some((line) => line.startsWith(`${digest.slice(5)}:`) && Number(line.slice(36)) > 0)) {
    throw new PasswordPolicyError("WEAK_PASSWORD");
  }
}

