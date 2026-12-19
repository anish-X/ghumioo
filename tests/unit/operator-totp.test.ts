import { describe, expect, test, vi } from "vitest";
import { generateRecoveryCodes, matchingTotpStep, openTotpSecret, recoveryDigest, sealTotpSecret, totpSetupKey, totpUri } from "@/server/auth/operator-totp-crypto";
import { readOperatorTotpKeys } from "@/server/auth/operator-totp-keys";

vi.mock("server-only", () => ({}));

const vectorSecret = Buffer.from("12345678901234567890");
const context = { id: "credential", userId: "operator", grantId: "grant", origin: "https://ghumioo.com" };

describe("operator authenticator interoperability and secret protection", () => {
  test.each([
    [59, "287082"],
    [1_111_111_109, "081804"],
    [1_111_111_111, "050471"],
    [1_234_567_890, "005924"],
    [2_000_000_000, "279037"],
    [20_000_000_000, "353130"],
  ])("matches RFC 6238 SHA1 at Unix time %s, reduced to six digits", (seconds, code) => {
    expect(matchingTotpStep(vectorSecret, code, seconds * 1000)).toBe(Math.floor(seconds / 30));
  });

  test("enforces one adjacent step, monotonic use and six ASCII digits", () => {
    for (const now of [0, 59_999, 60_000, 89_999]) {
      expect(matchingTotpStep(vectorSecret, "287082", now)).toBe(1);
    }
    expect(matchingTotpStep(vectorSecret, "287082", 90_000)).toBeUndefined();
    expect(matchingTotpStep(vectorSecret, "287082", 59_000, 1)).toBeUndefined();
    expect(matchingTotpStep(vectorSecret, "287082", 59_000, 2)).toBeUndefined();
    expect(matchingTotpStep(vectorSecret, "287083", 59_000)).toBeUndefined();
    expect(matchingTotpStep(vectorSecret, "28708", 59_000)).toBeUndefined();
    expect(matchingTotpStep(Buffer.alloc(20, 99), "287082", 59_000)).toBeUndefined();
  });

  test("encodes a standard authenticator URI with a Base32 secret and escaped account label", () => {
    const secret = totpSetupKey(vectorSecret);
    expect(secret).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    const uri = new URL(totpUri("owner+operator@example.test", secret));
    expect(uri.protocol).toBe("otpauth:");
    expect(uri.hostname).toBe("totp");
    expect(decodeURIComponent(uri.pathname)).toBe("/Ghumioo:owner+operator@example.test");
    expect(Object.fromEntries(uri.searchParams)).toEqual({ secret, issuer: "Ghumioo", algorithm: "SHA1", digits: "6", period: "30" });
  });

  test("uses distinct nonces and authenticates ciphertext and all credential bindings", () => {
    const key = Buffer.alloc(32, 7);
    const sealed = sealTotpSecret(vectorSecret, key, context);
    expect(sealed).not.toEqual(sealTotpSecret(vectorSecret, key, context));
    expect(openTotpSecret(sealed, key, context)).toEqual(vectorSecret);
    expect(openTotpSecret(sealed, Buffer.alloc(32, 8), context)).toBeUndefined();
    expect(openTotpSecret(sealed.subarray(1), key, context)).toBeUndefined();
    for (const field of ["id", "userId", "grantId", "origin"]) {
      expect(openTotpSecret(sealed, key, { ...context, [field]: "different" })).toBeUndefined();
    }
    const oldKey = key.toString("hex");
    const newKey = "11".repeat(32);
    const keyId = readOperatorTotpKeys(oldKey)?.keys().next().value;
    const rotated = readOperatorTotpKeys(newKey + "," + oldKey);
    expect(openTotpSecret(sealed, rotated?.get(keyId!), context)).toEqual(vectorSecret);
    expect(readOperatorTotpKeys(oldKey + ",bad")).toBeUndefined();
    expect(readOperatorTotpKeys(oldKey + "," + oldKey)).toBeUndefined();
  });

  test("generates ten independent 128-bit recovery codes and stable digests", () => {
    const codes = generateRecoveryCodes();
    expect(new Set(codes).size).toBe(10);
    const [first] = codes;
    expect(codes.every((code) => /^[0-9a-f]{8}(?:-[0-9a-f]{8}){3}$/.test(code))).toBe(true);
    expect(recoveryDigest(first!)).toEqual(recoveryDigest(first!.toUpperCase()));
    expect(new Set(codes.map((code) => recoveryDigest(code).toString("hex"))).size).toBe(10);
  });
});
