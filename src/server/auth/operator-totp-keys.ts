import { createHash } from "node:crypto";

// The first key seals new credentials. Retained keys are read-only for existing ciphertext.
export function readOperatorTotpKeys(value: string | undefined) {
  if (!value) return;
  const entries = value.split(",");
  if (entries.length > 4 || entries.some((entry) => !/^[0-9a-fA-F]{64}$/.test(entry))) return;
  const keys = new Map<string, Buffer>();
  for (const entry of entries) {
    const key = Buffer.from(entry, "hex");
    const id = createHash("sha256").update(key).digest("hex").slice(0, 32);
    if (keys.has(id)) return;
    keys.set(id, key);
  }
  return keys;
}
