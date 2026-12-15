import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { parseMobileNumber } from "@/features/accounts/phone";
import { cancelPhoneChange, requestPhoneOtp, startPhoneChange, updateUnverifiedPhone, verifyPhoneOtp } from "@/server/auth/phone-verification";
import * as adapter from "@/server/auth/otp-dispatch/aakash";
import { enqueueLocalOtpDispatch, localOtpDispatchConfig, openOtpDispatchPayload } from "@/server/auth/otp-dispatch/local";
import { claimLocalOtpDispatch, dispatchLocalOtpClaim, runLocalOtpDispatch } from "@/server/auth/otp-dispatch/worker";
import { computeOtpDigest, generateNumericOtp } from "@/server/auth/otp-crypto";
import { transaction } from "@/server/database/connection";
import { fixtureAddress, fixturePassword, startFoundation } from "../support/foundation";

let app: Awaited<ReturnType<typeof startFoundation>>;
const encryptionKey = randomBytes(32).toString("hex");
const workerSecret = randomBytes(32).toString("hex");
const purpose = "verify_account_phone" as const;

beforeAll(async () => {
  app = await startFoundation(3191, true);
  for (const [key, value] of Object.entries(app.env)) if (value !== undefined) vi.stubEnv(key, value);
  vi.stubEnv("GHUMIOO_OTP_AAKASH_MOCK", "true");
  vi.stubEnv("AUTH_OTP_DISPATCH_KEY", encryptionKey);
  vi.stubEnv("AUTH_OTP_DISPATCH_WORKER_SECRET", workerSecret);
});

beforeEach(async () => {
  await app.admin.query(
    `INSERT INTO phone_otp_mock_control
       (active_from, expires_at, paused, recipient_allowlist, account_attempt_cap, recipient_attempt_cap,
        attempt_cap, segment_cap, paisa_per_segment, monetary_cap_paisa, reconciled_segment_ceiling, balance_observed_at)
     VALUES (clock_timestamp() - interval '1 minute', clock_timestamp() + interval '15 minutes', false, ARRAY['+9779800000000'],
       10, 10, 10, 10, 100, 1000, 10, clock_timestamp())`,
  );
});

afterEach(async () => {
  vi.restoreAllMocks();
  await app.admin.query("DELETE FROM phone_otp_dispatch_receipt");
  await app.admin.query("DELETE FROM phone_otp_dispatch_job");
  await app.admin.query("DELETE FROM phone_otp_mock_control");
});

afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});

async function allowPhone(phone: string) {
  await app.admin.query("UPDATE phone_otp_mock_control SET recipient_allowlist = array_append(recipient_allowlist, $1)", [phone]);
}

async function user(phone?: string, verified = false) {
  const provisioned = await app.provision(fixtureAddress(), "Local OTP fixture", {}, { phone, verifyPhone: verified });
  await allowPhone(provisioned.phone);
  return provisioned;
}

async function issue(identity: Awaited<ReturnType<typeof user>>) {
  const result = await requestPhoneOtp(identity.session, { purpose }, identity.ip);
  if (!result.ok) throw new Error(`Local OTP issuance failed: ${result.code}`);
  return result.challengeId;
}

async function backdateChallenge(actor: Awaited<ReturnType<typeof user>>, seconds: number) {
  return transaction(async client => {
    const { rows: [identity] } = await client.query<{ id: string; auth_generation: number; phone_generation: number; now: Date }>(
      `SELECT u.id, u.decision_auth_generation AS auth_generation, c.phone_verification_generation AS phone_generation,
              clock_timestamp() AS now FROM "user" u JOIN user_contact c ON c.user_id = u.id WHERE u.email = $1`,
      [actor.email],
    );
    const { id: userId, auth_generation: authGeneration, phone_generation: phoneGeneration, now } = identity!;
    const challengeId = randomUUID();
    const createdAt = new Date(now.getTime() - seconds * 1000);
    const expiresAt = new Date(createdAt.getTime() + 300_000);
    const otp = generateNumericOtp(6);
    const input = { challengeId, userId, otp, phoneE164: actor.phone, purpose, authGeneration, phoneGeneration };
    await client.query(
      `INSERT INTO phone_verification_challenge
         (id, user_id, purpose, phone_e164, phone_country, otp_digest, auth_generation, phone_generation,
          resend_available_at, created_at, expires_at)
       VALUES ($1, $2, $3, $4, 'NP', $5, $6, $7, $8, $9, $10)`,
      [challengeId, userId, purpose, actor.phone, computeOtpDigest(input, app.env.AUTH_OTP_SECRET),
        authGeneration, phoneGeneration, new Date(createdAt.getTime() + 60_000), createdAt, expiresAt],
    );
    await enqueueLocalOtpDispatch(client, { ...input, createdAt, expiresAt }, localOtpDispatchConfig()!);
    return challengeId;
  });
}

async function jobs() {
  const result = await app.admin.query<{
    id: string; challenge_id: string; state: string; reason: string | null; encrypted_payload: Buffer | null;
    reserved_segments: number | null; reserved_paisa: number | null;
  }>("SELECT * FROM phone_otp_dispatch_job ORDER BY created_at, id");
  return result.rows;
}

async function waitForAdmission() {
  for (let i = 0; i < 150; i++) {
    if ((await jobs()).some(row => row.state === "admitted")) return;
    await delay(20);
  }
  throw new Error("Mock dispatch admission did not become visible.");
}

test("uses the existing authenticated challenge and verifies with the existing single-use lifecycle", async () => {
  const actor = await user();
  await expect(requestPhoneOtp(new Headers(), { purpose }, actor.ip)).rejects.toMatchObject({ code: "unauthenticated" });
  const challengeId = await issue(actor);
  const [job] = await jobs();
  expect(job).toMatchObject({ challenge_id: challengeId, state: "queued", reserved_segments: null });
  expect(job!.encrypted_payload).toHaveLength(34);
  const { rows: [challenge] } = await app.admin.query<{ user_id: string }>(
    "SELECT user_id FROM phone_verification_challenge WHERE id = $1", [challengeId],
  );
  const binding = { id: job!.id, challengeId, purpose, phoneE164: actor.phone, userId: challenge!.user_id };
  const otp = openOtpDispatchPayload(binding, job!.encrypted_payload!, encryptionKey);
  for (const changed of [
    { ...binding, id: challengeId }, { ...binding, challengeId: job!.id },
    { ...binding, purpose: "verify_phone_change" as const },
  ]) expect(() => openOtpDispatchPayload(changed, job!.encrypted_payload!, encryptionKey)).toThrow();
  expect((await app.app.query("SELECT 1 FROM phone_otp_sim_outbox WHERE challenge_id = $1", [challengeId])).rowCount).toBe(0);
  expect(await requestPhoneOtp(actor.session, { purpose }, actor.ip)).toMatchObject({ code: "COOLDOWN_ACTIVE" });
  expect(await runLocalOtpDispatch(workerSecret)).toMatchObject({ claimed: 1, receipts: 1, settled: 1 });
  expect((await jobs())[0]).toMatchObject({ state: "accepted", encrypted_payload: null, reserved_segments: 1, reserved_paisa: 100 });
  const valid = await verifyPhoneOtp(actor.session, { code: otp, purpose }, actor.ip);
  expect(valid.ok).toBe(true);
  expect(await verifyPhoneOtp(actor.session, { code: otp, purpose }, actor.ip)).toMatchObject({ code: "CHALLENGE_UNAVAILABLE" });
});

test("rolls back the challenge and delivery intent together if enqueue fails", async () => {
  const actor = await user();
  await app.admin.query("ALTER TABLE phone_otp_dispatch_job ADD CONSTRAINT fixture_fails_enqueue CHECK (false) NOT VALID");
  try {
    await expect(issue(actor)).rejects.toMatchObject({ code: "23514" });
    expect(await jobs()).toEqual([]);
    const { rowCount } = await app.admin.query("SELECT 1 FROM phone_verification_challenge WHERE phone_e164 = $1", [actor.phone]);
    expect(rowCount).toBe(0);
  } finally {
    await app.admin.query("ALTER TABLE phone_otp_dispatch_job DROP CONSTRAINT fixture_fails_enqueue");
  }
});

test("concurrent claims are distinct and duplicate admission cannot call the adapter", async () => {
  const actorA = await user();
  const actorB = await user();
  await Promise.all([issue(actorA), issue(actorB)]);
  const candidates = await Promise.all(Array.from({ length: 3 }, () => claimLocalOtpDispatch(workerSecret)));
  const claims = candidates.filter(claim => claim !== null);
  expect(new Set(claims.map(claim => claim.id)).size).toBe(2);
  const [claim, other] = claims;
  const sender = vi.spyOn(adapter, "dispatchAakashMock");
  const first = await Promise.all([dispatchLocalOtpClaim(workerSecret, claim!), dispatchLocalOtpClaim(workerSecret, claim!)]);
  expect(first.filter(Boolean)).toHaveLength(1);
  expect(await dispatchLocalOtpClaim(workerSecret, other!)).toBe(true);
  expect(sender).toHaveBeenCalledTimes(2);
  expect(await runLocalOtpDispatch(workerSecret)).toMatchObject({ claimed: 0, settled: 2 });
  expect((await jobs()).map(row => row.reserved_segments)).toEqual([1, 1]);
});

test("rejects a stale claim after lease recovery and reconciles a saved receipt without a send", async () => {
  const actor = await user();
  await issue(actor);
  const stale = (await claimLocalOtpDispatch(workerSecret))!;
  const sender = vi.spyOn(adapter, "dispatchAakashMock");
  await app.admin.query("UPDATE phone_otp_dispatch_job SET lease_until = clock_timestamp() - interval '1 second'");
  expect(await dispatchLocalOtpClaim(workerSecret, stale)).toBe(false);
  expect(await runLocalOtpDispatch(workerSecret)).toMatchObject({ recovered: 1, receipts: 1 });
  expect(await dispatchLocalOtpClaim(workerSecret, stale)).toBe(false);
  expect(sender).toHaveBeenCalledTimes(1);

  const second = await user();
  await issue(second);
  const next = (await claimLocalOtpDispatch(workerSecret))!;
  expect(await dispatchLocalOtpClaim(workerSecret, next)).toBe(true);
  // Simulate recovery racing the committed receipt at the lease boundary.
  await app.admin.query("UPDATE phone_otp_dispatch_job SET lease_until = clock_timestamp() - interval '1 second' WHERE id = $1", [next.id]);
  await app.admin.query(
    "UPDATE phone_otp_dispatch_job SET state = 'ambiguous', reason = 'claim_lost', lease_until = NULL WHERE id = $1", [next.id],
  );
  expect(await runLocalOtpDispatch(workerSecret)).toMatchObject({ claimed: 0, receipts: 0, settled: 1 });
  expect((await jobs()).map(row => row.state)).toEqual(["accepted", "accepted"]);
  expect(sender).toHaveBeenCalledTimes(2);
});

test("quarantines timeout, malformed acceptance and interruption after admission with reservations intact", async () => {
  for (const [fault, reason] of [
    [{ kind: "timeout" }, "timeout"],
    [{ kind: "http", status: 200, body: { error: false } }, "unrecognized_response"],
  ] as const) {
    const actor = await user();
    const challengeId = await issue(actor);
    expect(await runLocalOtpDispatch(workerSecret, fault)).toMatchObject({ receipts: 1, settled: 1 });
    expect((await jobs()).find(row => row.challenge_id === challengeId)).toMatchObject({
      state: "ambiguous", reason, reserved_segments: 1, encrypted_payload: null,
    });
  }
  const actor = await user();
  await issue(actor);
  const claim = (await claimLocalOtpDispatch(workerSecret))!;
  const sender = vi.spyOn(adapter, "dispatchAakashMock").mockImplementationOnce(() => { throw new Error("Interrupted after admission"); });
  await expect(dispatchLocalOtpClaim(workerSecret, claim)).rejects.toThrow("Interrupted after admission");
  await app.admin.query("UPDATE phone_otp_dispatch_job SET lease_until = clock_timestamp() - interval '1 second' WHERE id = $1", [claim.id]);
  expect(await runLocalOtpDispatch(workerSecret)).toMatchObject({ claimed: 0, receipts: 0, quarantined: 1 });
  expect(await dispatchLocalOtpClaim(workerSecret, claim)).toBe(false);
  expect((await jobs()).find(row => row.id === claim.id)).toMatchObject({
    state: "ambiguous", reason: "claim_lost", reserved_segments: 1, encrypted_payload: null,
  });
  expect(sender).toHaveBeenCalledTimes(1);
});

test("pause prevents admission and permits a previously admitted request to settle", async () => {
  const actor = await user();
  await issue(actor);
  const claim = (await claimLocalOtpDispatch(workerSecret))!;
  await app.admin.query("UPDATE phone_otp_mock_control SET paused = true");
  expect(await dispatchLocalOtpClaim(workerSecret, claim)).toBe(false);
  expect(await claimLocalOtpDispatch(workerSecret)).toBeNull();
  expect((await jobs())[0]).toMatchObject({ state: "queued", reserved_segments: null });
  await app.admin.query("UPDATE phone_otp_mock_control SET paused = false");

  const blocker = await app.admin.connect();
  let pending: Promise<boolean> | undefined;
  try {
    await blocker.query("BEGIN");
    await blocker.query("LOCK TABLE phone_otp_dispatch_receipt IN SHARE MODE");
    const next = (await claimLocalOtpDispatch(workerSecret))!;
    pending = dispatchLocalOtpClaim(workerSecret, next);
    void pending.catch(() => {});
    await waitForAdmission();
    expect((await jobs())[0]).toMatchObject({ state: "admitted", reserved_segments: 1, encrypted_payload: null });
    await app.admin.query("UPDATE phone_otp_mock_control SET paused = true");
  } finally {
    await blocker.query("ROLLBACK");
    blocker.release();
  }
  expect(await pending).toBe(true);
  expect(await runLocalOtpDispatch(workerSecret)).toMatchObject({ claimed: 0, settled: 1 });
});

test.each([
  ["global attempt", 1, 10, 1000, 10],
  ["global segment", 10, 1, 1000, 10],
  ["monetary", 10, 10, 100, 10],
  ["reconciled balance", 10, 10, 1000, 1],
])("%s cap serializes competing workers and retains the charge ceiling on rejection", async (_name, attempts, segments, paisa, balance) => {
  await app.admin.query(
    "UPDATE phone_otp_mock_control SET attempt_cap = $1, segment_cap = $2, monetary_cap_paisa = $3, reconciled_segment_ceiling = $4",
    [attempts, segments, paisa, balance],
  );
  const [a, b] = await Promise.all([user(), user()]);
  await Promise.all([issue(a), issue(b)]);
  const claims = await Promise.all([claimLocalOtpDispatch(workerSecret), claimLocalOtpDispatch(workerSecret)]);
  const sender = vi.spyOn(adapter, "dispatchAakashMock");
  const reject = { kind: "http", status: 200, body: { error: true, message: "Not enough balance.", data: [] } } as const;
  await Promise.all(claims.map(claim => dispatchLocalOtpClaim(workerSecret, claim!, reject)));
  expect(await runLocalOtpDispatch(workerSecret)).toMatchObject({ claimed: 0, settled: 1 });
  expect(sender).toHaveBeenCalledTimes(1);
  expect(await jobs()).toEqual(expect.arrayContaining([
    expect.objectContaining({ state: "rejected", reason: "insufficient_credits", reserved_segments: 1 }),
    expect.objectContaining({ state: "canceled", reason: "budget_exhausted", reserved_segments: null }),
  ]));
});

test("recipient mismatch, identity generation drift and replacement cancellation scrub pending payloads", async () => {
  const [a, b] = await Promise.all([user(), user()]);
  const [targetA, targetB] = await Promise.all([issue(a), issue(b)]);
  await app.admin.query(
    `UPDATE user_contact SET phone_e164 = $1
       WHERE user_id = (SELECT user_id FROM phone_verification_challenge WHERE id = $2)`, [await app.fixturePhone(), targetA],
  );
  for (const verified of [false, true]) {
    await app.admin.query(
      `UPDATE "user" SET "emailVerified" = $2
         WHERE id = (SELECT user_id FROM phone_verification_challenge WHERE id = $1)`, [targetB, verified],
    );
  }
  expect(await runLocalOtpDispatch(workerSecret)).toMatchObject({ claimed: 2, receipts: 0 });
  expect((await jobs()).every(row => row.reason === "stale_identity" && row.encrypted_payload === null)).toBe(true);

  const actor = await user(undefined, true);
  const replacement = await app.fixturePhone();
  await allowPhone(replacement);
  const parsed = parseMobileNumber(replacement, "NP");
  if (!parsed.ok) throw new Error("Could not normalize fixture.");
  const started = await startPhoneChange(actor.session, { password: fixturePassword, phone: parsed.value }, actor.ip);
  expect(started.ok).toBe(true);
  const claim = (await claimLocalOtpDispatch(workerSecret))!;
  await cancelPhoneChange(actor.session);
  expect(await dispatchLocalOtpClaim(workerSecret, claim)).toBe(false);
  expect((await jobs()).find(row => row.id === claim.id)).toMatchObject({ state: "canceled", encrypted_payload: null });
});

test("prunes expired work before admission and supersedes a claimed challenge on resend", async () => {
  const [expiredActor, resendActor] = await Promise.all([user(), user()]);
  const expired = await backdateChallenge(expiredActor, 301);
  const replaced = await backdateChallenge(resendActor, 61);
  const beforeResend = (await claimLocalOtpDispatch(workerSecret))!;
  expect(beforeResend.challenge_id).toBe(replaced);
  const latest = await issue(resendActor);
  expect(await dispatchLocalOtpClaim(workerSecret, beforeResend)).toBe(false);
  expect(await runLocalOtpDispatch(workerSecret)).toMatchObject({ claimed: 1, receipts: 1 });
  const all = await jobs();
  expect(all.find(row => row.challenge_id === expired)).toMatchObject({ state: "canceled", reason: "expired", encrypted_payload: null });
  expect(all.find(row => row.challenge_id === replaced)).toMatchObject({ state: "canceled", reason: "challenge_closed", encrypted_payload: null });
  expect(all.find(row => row.challenge_id === latest)).toMatchObject({ state: "accepted", reserved_segments: 1 });
});

test("account and recipient caps independently apply across new challenges and accounts", async () => {
  await app.admin.query("UPDATE phone_otp_mock_control SET account_attempt_cap = 1, recipient_attempt_cap = 1");
  const first = await user();
  await issue(first);
  expect(await runLocalOtpDispatch(workerSecret)).toMatchObject({ receipts: 1 });
  const changed = await app.fixturePhone();
  await allowPhone(changed);
  const parsed = parseMobileNumber(changed, "NP");
  if (!parsed.ok) throw new Error("Could not normalize fixture.");
  await updateUnverifiedPhone(first.session, parsed.value);
  const sameAccount = await issue(first);
  const second = await user(first.phone);
  const sameRecipient = await issue(second);
  expect(await runLocalOtpDispatch(workerSecret)).toMatchObject({ claimed: 2, receipts: 0 });
  const blocked = (await jobs()).filter(row => [sameAccount, sameRecipient].includes(row.challenge_id));
  expect(blocked).toHaveLength(2);
  expect(blocked.every(row => row.reason === "budget_exhausted" && row.reserved_segments === null)).toBe(true);
});

test("fails closed for live credentials, missing keys, production, hosted flags and unauthorized commands", async () => {
  expect(localOtpDispatchConfig()).not.toBeNull();
  await expect(runLocalOtpDispatch(undefined)).rejects.toThrow("authorization required");
  await expect(runLocalOtpDispatch(randomBytes(32).toString("hex"))).rejects.toThrow("authorization required");
  for (const [name, value] of [
    ["AUTH_OTP_DISPATCH_KEY", ""], ["GHUMIOO_OTP_AAKASH_MOCK", ""], ["NODE_ENV", "production"],
    ["VERCEL", "1"], ["VERCEL_TARGET_ENV", "staging"], ["AAKASH_SMS_API_TOKEN", "credential-fixture"],
    ["GHUMIOO_LIVE_OTP_DELIVERY", "true"], ["GHUMIOO_OTP_TTL_SECONDS", "60"],
  ] as const) {
    const prior = process.env[name];
    vi.stubEnv(name, value);
    try {
      expect(localOtpDispatchConfig()).toBeNull();
      await expect(claimLocalOtpDispatch(workerSecret)).rejects.toThrow("authorization required");
    } finally {
      vi.stubEnv(name, prior);
    }
  }
  await expect(app.app.query("UPDATE phone_otp_mock_control SET paused = false")).rejects.toMatchObject({ code: "42501" });
  await expect(app.app.query("DELETE FROM phone_otp_dispatch_job")).rejects.toMatchObject({ code: "42501" });
  await expect(app.app.query("UPDATE phone_otp_dispatch_receipt SET code = 'queued'")).rejects.toMatchObject({ code: "42501" });
});

test("Sparrow uses the same reservation and receipt lifecycle without switching an existing Aakash job", async () => {
  const aakashActor = await user();
  const aakashChallenge = await issue(aakashActor);
  const aakashClaim = (await claimLocalOtpDispatch(workerSecret))!;
  vi.stubEnv("GHUMIOO_OTP_AAKASH_MOCK", "false");
  vi.stubEnv("GHUMIOO_OTP_SPARROW_MOCK", "true");
  try {
    expect(localOtpDispatchConfig()?.provider).toBe("sparrow");
    expect(await dispatchLocalOtpClaim(workerSecret, aakashClaim)).toBe(false);
    expect(await claimLocalOtpDispatch(workerSecret)).toBeNull();
    const actor = await user();
    const challenge = await issue(actor);
    const claim = (await claimLocalOtpDispatch(workerSecret))!;
    const admitted = await Promise.all([dispatchLocalOtpClaim(workerSecret, claim), dispatchLocalOtpClaim(workerSecret, claim)]);
    expect(admitted.filter(Boolean)).toHaveLength(1);
    expect(await runLocalOtpDispatch(workerSecret)).toMatchObject({ claimed: 0, settled: 1 });
    expect((await jobs()).find(row => row.challenge_id === aakashChallenge)).toMatchObject({ state: "claimed", reserved_segments: null });
    expect((await jobs()).find(row => row.challenge_id === challenge)).toMatchObject({ state: "accepted", reserved_segments: 1 });
    expect((await app.app.query(
      "SELECT mock_provider, outcome, provider_message_id, reported_credits, network FROM phone_otp_dispatch_receipt",
    )).rows).toEqual([{
      mock_provider: "sparrow", outcome: "accepted", provider_message_id: null, reported_credits: null, network: null,
    }]);
    await expect(app.app.query("UPDATE phone_otp_dispatch_job SET mock_provider = 'aakash' WHERE id = $1", [claim.id]))
      .rejects.toMatchObject({ code: "42501" });
    await expect(app.admin.query("UPDATE phone_otp_dispatch_job SET mock_provider = 'aakash' WHERE id = $1", [claim.id]))
      .rejects.toMatchObject({ code: "23514" });

    const throttled = await user();
    const throttledChallenge = await issue(throttled);
    expect(await runLocalOtpDispatch(workerSecret, { sparrow: { kind: "http", status: 429, body: "" } }))
      .toMatchObject({ receipts: 1, settled: 1 });
    expect((await jobs()).find(row => row.challenge_id === throttledChallenge))
      .toMatchObject({ state: "ambiguous", reason: "throttled", reserved_segments: 1 });
    expect(await runLocalOtpDispatch(workerSecret)).toMatchObject({ claimed: 0, receipts: 0 });

    vi.stubEnv("GHUMIOO_OTP_AAKASH_MOCK", "true");
    expect(localOtpDispatchConfig()).toBeNull();
    await expect(claimLocalOtpDispatch(workerSecret)).rejects.toThrow("authorization required");
    vi.stubEnv("GHUMIOO_OTP_AAKASH_MOCK", "false");
    for (const [key, value] of [["NODE_ENV", "production"], ["VERCEL_TARGET_ENV", "staging"], ["SPARROW_DEMO_TOKEN", "fixture-token"]]) {
      const prior = process.env[key!];
      vi.stubEnv(key!, value);
      expect(localOtpDispatchConfig()).toBeNull();
      vi.stubEnv(key!, prior);
    }
  } finally {
    vi.stubEnv("GHUMIOO_OTP_AAKASH_MOCK", "true");
    vi.stubEnv("GHUMIOO_OTP_SPARROW_MOCK", undefined);
  }
});
