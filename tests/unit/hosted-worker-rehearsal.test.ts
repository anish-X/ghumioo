import { createHash, randomUUID } from "node:crypto";
import { expect, test, vi } from "vitest";
import { authorizeHostedWorkerRequest, runHostedWorkerRequest } from "@/server/database/hosted-worker-simulation";
import { stagingAlert } from "@/server/operations/staging-alert";

vi.mock("server-only", () => ({}));

const token = "a".repeat(64);
const nonce = randomUUID();
const now = 1_800_000_000_000;
const env = {
  VERCEL: "1", NODE_ENV: "production", VERCEL_TARGET_ENV: "staging", VERCEL_REGION: "sin1",
  GHUMIOO_DEPLOYMENT_STAGE: "staging", GHUMIOO_STAGING_REHEARSAL_DATABASE: "ghumioo_2c1_0123456789ab_test",
  GHUMIOO_STAGING_REHEARSAL_BEARER_SHA256: createHash("sha256").update(token).digest("hex"),
  GHUMIOO_STAGING_REHEARSAL_EXPIRES_MS: String(now + 60_000),
} as const;

function request(secret = token, host = "staging.ghumioo.com", id: string = nonce) {
  return new Request(`https://${host}/api/internal/hosted-worker-rehearsal`, {
    method: "POST", headers: { host, authorization: `Bearer ${secret}`, "x-ghumioo-invocation": id },
  });
}

test("binds the rehearsal to the exact protected staging origin, explicit lease and an isolated database", () => {
  expect(authorizeHostedWorkerRequest(request(), env, now)).toEqual({ nonce, expiry: now + 60_000, name: env.GHUMIOO_STAGING_REHEARSAL_DATABASE });
  expect(authorizeHostedWorkerRequest(request(), { NODE_ENV: "test" }, now)).toBeNull();
  expect(authorizeHostedWorkerRequest(request(), { ...env, VERCEL_REGION: "iad1" }, now)).toBeNull();
  expect(authorizeHostedWorkerRequest(request(), { ...env, VERCEL_TARGET_ENV: "production" }, now)).toBeNull();
  expect(authorizeHostedWorkerRequest(request(), { ...env, GHUMIOO_STAGING_REHEARSAL_DATABASE: "neondb" }, now)).toBeNull();
  expect(authorizeHostedWorkerRequest(request(), env, now + 60_000)).toBeNull();
  expect(authorizeHostedWorkerRequest(request("b".repeat(64)), env, now)).toBeNull();
  expect(authorizeHostedWorkerRequest(request(token, "alias.vercel.app"), env, now)).toBeNull();
  expect(authorizeHostedWorkerRequest(request(token, "staging.ghumioo.com", "raw-id"), env, now)).toBeNull();
});

test("L5.7 rejects even an otherwise authorized staging worker when a pilot profile is retained", async () => {
  for (const [key,value] of Object.entries(env)) vi.stubEnv(key,value);
  vi.stubEnv("GHUMIOO_STAGING_REHEARSAL_EXPIRES_MS",String(Date.now()+60_000));
  vi.stubEnv("GHUMIOO_HOSTED_TOURS_PILOT_PROFILE","synthetic-retained-profile");
  const work = vi.fn(async () => "simulated worker");
  try {
    expect(authorizeHostedWorkerRequest(request())).toBeTruthy();
    expect(await runHostedWorkerRequest(request(),true,work)).toEqual({status:"closed"});
    expect(work).not.toHaveBeenCalled();
  } finally { vi.unstubAllEnvs(); }
});

test("renders fixed operational alert fields without serializing caller details", () => {
  expect(stagingAlert("probe", "sin1", 1, new Date(now))).toEqual({
    environment: "staging", region: "sin1", timestamp: new Date(now).toISOString(), count: 1,
    category: "synthetic_check", severity: "info", diagnostic: "/operations/foundation/notifications",
  });
  expect(() => stagingAlert("probe", "sin1", Number.NaN)).toThrow("Invalid staging alert fields.");
});
