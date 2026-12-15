import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import type { OtpPurpose } from "@/features/accounts/otp-policy";

export type OtpDigestInput = {
  challengeId: string;
  userId: string;
  purpose: OtpPurpose;
  phoneE164: string;
  authGeneration: number;
  phoneGeneration: number;
  otp: string;
};

/**
 * Generates a cryptographically secure 6-digit numeric OTP, preserving leading zeros.
 * Never uses Math.random().
 */
export function generateNumericOtp(digits = 6): string {
  if (!Number.isInteger(digits) || digits < 4 || digits > 10) {
    throw new RangeError("OTP digit length must be an integer between 4 and 10.");
  }
  const max = 10 ** digits;
  return randomInt(0, max).toString().padStart(digits, "0");
}

export function deriveOtpSubkey(secret: string, subpurpose: "digest" | "destination" | "sim-outbox" | "aakash-outbox" | "sparrow-outbox" | "hosted-rehearsal-outbox"): Buffer {
  if (!secret || secret.length < 32) {
    throw new Error("AUTH_OTP_SECRET must be at least 32 characters.");
  }
  return Buffer.from(hkdfSync("sha256", secret, "", `ghumioo/otp/v1/${subpurpose}`, 32));
}

/**
 * Computes a 32-byte HMAC-SHA256 digest binding the OTP unambiguously to
 * challenge ID, account ID, verification purpose, normalized destination,
 * account authorization generation, and phone verification generation.
 */
export function computeOtpDigest(input: OtpDigestInput, secret: string): Buffer {
  const key = deriveOtpSubkey(secret, "digest");
  const canonical = JSON.stringify([
    "ghumioo-otp-v1",
    input.challengeId,
    input.userId,
    input.purpose,
    input.phoneE164,
    input.authGeneration,
    input.phoneGeneration,
    input.otp,
  ]);
  return createHmac("sha256", key).update(canonical).digest();
}

export function verifyOtpDigest(input: OtpDigestInput, storedDigest: Buffer, secret: string): boolean {
  if (!Buffer.isBuffer(storedDigest) || storedDigest.length !== 32) return false;
  const candidate = computeOtpDigest(input, secret);
  return candidate.length === storedDigest.length && timingSafeEqual(candidate, storedDigest);
}

export function computeDestinationDigest(phoneE164: string, secret: string): Buffer {
  const key = deriveOtpSubkey(secret, "destination");
  return createHmac("sha256", key).update(phoneE164).digest();
}

export function sealSimulatedOtpPayload(
  challengeId: string,
  payload: { otp: string; phoneE164: string; purpose: OtpPurpose; issuedAt: string },
  secret: string,
): string {
  const key = deriveOtpSubkey(secret, "sim-outbox");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(`otp-sim:${challengeId}`));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64url");
}

export function unsealSimulatedOtpPayload(
  challengeId: string,
  sealed: string,
  secret: string,
): { otp: string; phoneE164: string; purpose: OtpPurpose; issuedAt: string } {
  const key = deriveOtpSubkey(secret, "sim-outbox");
  const raw = Buffer.from(sealed, "base64url");
  const cipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
  cipher.setAAD(Buffer.from(`otp-sim:${challengeId}`));
  cipher.setAuthTag(raw.subarray(12, 28));
  const decoded = JSON.parse(Buffer.concat([cipher.update(raw.subarray(28)), cipher.final()]).toString("utf8")) as {
    otp: string;
    phoneE164: string;
    purpose: OtpPurpose;
    issuedAt: string;
  };
  return decoded;
}
