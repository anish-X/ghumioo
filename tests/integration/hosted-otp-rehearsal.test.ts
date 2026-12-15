import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { computeOtpDigest } from "@/server/auth/otp-crypto";
import { otpExecutionMode, rehearsalDatabaseUrl } from "@/server/auth/otp-dispatch/execution";
import { sealOtpDispatchPayload } from "@/server/auth/otp-dispatch/local";
import { runOtpRehearsalWorker } from "@/server/auth/otp-dispatch/rehearsal";

const activation = randomUUID();
const fixtureOtp = "041327";
const mobileFor = (n: number) => "+977980000" + String(n).padStart(4, "0");
const digestSecret = randomBytes(32).toString("hex");
const encryptionSecret = randomBytes(32).toString("hex");
const workerUrl = process.env.OTP_REHEARSAL_TEST_WORKER;
const workerEnv = {
  PATH: process.env.PATH,
  NODE_ENV: "test" as const,
  GHUMIOO_OTP_EXECUTION_MODE: "hosted-rehearsal",
  GHUMIOO_OTP_REHEARSAL_ID: activation,
  GHUMIOO_OTP_REHEARSAL_WORKER_URL: workerUrl,
  AUTH_OTP_SECRET: digestSecret,
  AUTH_OTP_DISPATCH_KEY: encryptionSecret,
};

type Claim = { id: string; fence: string; challenge_id: string };
type Role = "OWNER" | "APP" | "WORKER" | "PAUSE";

describe.skipIf(process.env.OTP_REHEARSAL_TEST !== "true")("restricted hosted OTP rehearsal", () => {
  let owner: Pool;
  let app: Pool;
  let worker: Pool;
  let pause: Pool;
  let grants: Record<Role, URL>;
  const accounts = Object.fromEntries(Array.from({ length: 54 }, (_, n) =>
    [`hosted-otp-fixture-${n}`, mobileFor(n < 3 ? 0 : n)]));

  beforeAll(async () => {
    const roles: Role[] = ["OWNER", "APP", "WORKER", "PAUSE"];
    grants = Object.fromEntries(roles.map(role => {
      const url = rehearsalDatabaseUrl(process.env[`OTP_REHEARSAL_TEST_${role}`]);
      if (!url || !/^\/rehearsal_[a-z0-9_]+$/.test(url.pathname)) throw new Error("Supply four roles on a disposable rehearsal database.");
      return [role, url];
    })) as Record<Role, URL>;
    if (new Set(roles.map(role => grants[role].username)).size !== roles.length ||
        roles.some(role => grants[role].host !== grants.OWNER.host || grants[role].pathname !== grants.OWNER.pathname)) {
      throw new Error("Use a dedicated database and distinct OTP rehearsal logins.");
    }
    const { OWNER, APP, WORKER, PAUSE } = grants;
    [owner, app, worker, pause] = [OWNER, APP, WORKER, PAUSE].map(url => new Pool({ connectionString: url.href, max: 12 })) as [Pool, Pool, Pool, Pool];
    expect((await owner.query("SELECT 1 FROM phone_otp_hosted_policy")).rowCount).toBe(0);
  });

  afterAll(async () => {
    await Promise.all([owner, app, worker, pause].map(pool => pool?.end()));
  });

  async function result<T>(db: Pool, query: string, ...args: unknown[]) {
    return (await db.query<{ result: T }>(`SELECT ${query} AS result`, args)).rows[0]!.result;
  }

  async function claim(db = worker, id = activation) {
    return (await db.query<Claim>("SELECT * FROM phone_otp_rehearsal_claim($1)", [id])).rows[0];
  }

  const admit = (item: Claim, id = activation) =>
    result<Date | null>(worker, "phone_otp_rehearsal_admit($1,$2,$3)", id, item.id, item.fence);
  const receipt = (item: Claim, code = "queued", outcome = "accepted", id = activation) =>
    result<boolean>(worker, "phone_otp_rehearsal_receipt($1,$2,$3,$4,$5)", id, item.id, item.fence, outcome, code);
  const recover = () => worker.query("SELECT * FROM phone_otp_rehearsal_recover($1)", [activation]);

  async function enqueue(index: number, opts?: { mobile?: string; rollback?: boolean; badPayload?: boolean }) {
    const userId = `hosted-otp-fixture-${index}`;
    const phoneE164 = opts?.mobile ?? accounts[userId]!;
    const challengeId = randomUUID();
    const id = randomUUID();
    const purpose = "verify_account_phone";
    await owner.query(
      'INSERT INTO "user" (id,name,email,"emailVerified") VALUES ($1,$1,$1 || \'@example.test\',true) ON CONFLICT DO NOTHING',
      [userId],
    );
    await owner.query("INSERT INTO user_contact (user_id,phone_e164,phone_country,phone_provenance) VALUES ($1,$2,'NP','fixture') ON CONFLICT DO NOTHING",
      [userId, phoneE164]);
    const conn = await app.connect();
    try {
      await conn.query("BEGIN");
      await conn.query(
        "UPDATE phone_verification_challenge SET status='superseded' WHERE user_id=$1 AND status='active'", [userId],
      );
      const binding = { id, challengeId, userId, purpose, phoneE164, activationId: activation } as const;
      const digest = computeOtpDigest({ ...binding, authGeneration: 0, phoneGeneration: 0, otp: fixtureOtp }, digestSecret);
      await conn.query(
        `INSERT INTO phone_verification_challenge (id,user_id,purpose,phone_e164,phone_country,otp_digest,
          auth_generation,phone_generation,max_attempts,created_at,resend_available_at,expires_at)
         SELECT $1,$2,$3,$4,'NP',$5,0,0,5,t,t+interval '60 seconds',t+interval '5 minutes'
         FROM (SELECT clock_timestamp() t) stamp`, [challengeId, userId, purpose, phoneE164, digest],
      );
      const payload = sealOtpDispatchPayload(binding, opts?.badPayload ? "123456" : fixtureOtp, encryptionSecret, "sparrow");
      const args = [activation, id, challengeId, payload];
      const { rows: [queued] } = await conn.query<{ ok: boolean }>(
        "SELECT phone_otp_rehearsal_enqueue($1,$2,$3,$4) AS ok", args);
      if (queued?.ok) {
        const { rows: [duplicate] } = await conn.query<{ ok: boolean }>(
          "SELECT phone_otp_rehearsal_enqueue($1,$2,$3,$4) AS ok", [activation, randomUUID(), challengeId, payload]);
        expect(duplicate?.ok).toBe(false);
      }
      await conn.query(opts?.rollback || !queued?.ok ? "ROLLBACK" : "COMMIT");
      return { id, challengeId, queued: queued?.ok };
    } catch (error) {
      await conn.query("ROLLBACK");
      throw error;
    } finally {
      conn.release();
    }
  }

  async function activate(pool = owner, ids = grants, expired = false) {
    await pool.query(
      `INSERT INTO phone_otp_hosted_policy (activation_id,execution_scope,database_name,application_role,worker_role,
        pause_role,provider,sender,template_id,template_version,recipients,active_from,expires_at,paused,
        account_attempt_cap,recipient_attempt_cap,attempt_cap,segment_cap,paisa_per_segment,monetary_cap_paisa,
        opening_credit_balance,credit_reserve,balance_observed_at)
       VALUES ($1,'rehearsal',current_database(),$2,$3,$4,'sparrow','Demo','ghumioo-mobile-verification',1,$5,
        clock_timestamp()-interval '10 minutes',
        clock_timestamp() + CASE WHEN $6 THEN interval '-1 minute' ELSE interval '30 minutes' END,false,
        1,2,20,10,25,200,12,3,clock_timestamp()-interval '11 minutes')`,
      [activation, ids.APP.username, ids.WORKER.username, ids.PAUSE.username, JSON.stringify(accounts), expired],
    );
  }

  test("defaults to disabled and denies cross-purpose, owner and data access", async () => {
    expect(await claim()).toBeUndefined();
    expect(await result(app, "phone_otp_rehearsal_recipient($1,$2,$3)", activation, "hosted-otp-fixture-0", mobileFor(0))).toBe(false);
    for (const table of ["phone_otp_hosted_policy", "phone_otp_dispatch_job", "phone_otp_dispatch_receipt", "ghumioo_migrations", "audit_event"]) {
      await expect(app.query(`SELECT 1 FROM ${table}`)).rejects.toMatchObject({ code: "42501" });
      await expect(worker.query(`SELECT 1 FROM ${table}`)).rejects.toMatchObject({ code: "42501" });
    }
    for (const table of ["transactional_email", "supplier_notification_job", "supplier_notification_control", '"user"']) {
      await expect(worker.query(`SELECT 1 FROM ${table}`)).rejects.toMatchObject({ code: "42501" });
    }
    expect(await claim(owner)).toBeUndefined();
    await expect(claim(app)).rejects.toMatchObject({ code: "42501" });
    await expect(result(worker, "phone_otp_rehearsal_pause($1)", activation)).rejects.toMatchObject({ code: "42501" });
    await expect(result(pause, "phone_otp_rehearsal_recover($1)", activation)).rejects.toMatchObject({ code: "42501" });
    await expect(result(app, "phone_otp_rehearsal_policy($1,'app')", activation)).rejects.toMatchObject({ code: "42501" });
    expect(await result(worker, `(SELECT NOT rolcreatedb AND NOT rolcreaterole AND NOT rolsuper AND NOT rolbypassrls
      AND NOT has_schema_privilege(current_user,'public','CREATE') AND
      NOT has_database_privilege(current_user,current_database(),'CREATE') AND NOT pg_has_role(current_user,$1,'MEMBER')
      FROM pg_roles WHERE rolname=current_user)`, grants.OWNER.username)).toBe(true);
  });

  test("rejects missing, conflicting or hosted execution and wrong worker connections", async () => {
    expect(otpExecutionMode(workerEnv)).toBe("hosted-rehearsal");
    for (const overrides of [
      { GHUMIOO_OTP_REHEARSAL_ID: undefined }, { GHUMIOO_OTP_SPARROW_MOCK: "true" },
      { GHUMIOO_OTP_LOCAL_SIMULATION: "true" }, { GHUMIOO_OTP_EXECUTION_MODE: "unknown" },
      { GHUMIOO_OTP_EXECUTION_MODE: "staging" }, { GHUMIOO_DEPLOYMENT_STAGE: "staging" },
      { VERCEL: "1" }, { NODE_ENV: "production" }, { RESEND_API_KEY: "fake" },
    ]) expect(otpExecutionMode({ ...workerEnv, ...overrides })).toBe("disabled");
    expect(otpExecutionMode({ NODE_ENV: "production", GHUMIOO_OTP_AAKASH_MOCK: "true" })).toBe("disabled");
    await expect(runOtpRehearsalWorker(workerEnv)).rejects.toThrow("scope is unavailable");
    await expect(runOtpRehearsalWorker({ ...workerEnv, DATABASE_URL: grants.APP.href })).rejects.toThrow("authorization");
    const wrongDatabase = new URL(grants.WORKER);
    wrongDatabase.pathname += "_test";
    await expect(runOtpRehearsalWorker({ ...workerEnv, GHUMIOO_OTP_REHEARSAL_WORKER_URL: wrongDatabase.href })).rejects.toThrow("authorization");
  });

  test("allows only exact synthetic pairs and atomically creates a single job", async () => {
    await activate();
    expect(await claim(worker, randomUUID())).toBeUndefined();
    expect(await claim(owner)).toBeUndefined();
    expect((await enqueue(5000, { mobile: mobileFor(0) })).queued).toBe(false);
    expect((await enqueue(0, { mobile: mobileFor(12) })).queued).toBe(false);
    await owner.query("UPDATE user_contact SET phone_e164=$1 WHERE user_id='hosted-otp-fixture-0'", [mobileFor(0)]);
    const aborted = await enqueue(0, { rollback: true });
    expect(aborted.queued).toBe(true);
    expect(await result(owner, "(SELECT count(*)::int FROM phone_verification_challenge WHERE id=$1)", aborted.challengeId)).toBe(0);
    expect(await result(owner, "(SELECT count(*)::int FROM phone_otp_dispatch_job WHERE id=$1)", aborted.id)).toBe(0);
    expect((await enqueue(0)).queued).toBe(true);
    const contenders = await Promise.all(Array.from({ length: 12 }, () => claim()));
    const claimed = contenders.filter(item => item !== undefined);
    expect(claimed).toHaveLength(1);
    const item = claimed[0]!;
    expect(await admit(item, randomUUID())).toBeNull();
    expect(await admit({ ...item, fence: randomUUID() })).toBeNull();
    expect(await admit(item)).toBeInstanceOf(Date);
    expect(await admit(item)).toBeNull();
    expect(await receipt(item, "queued", "accepted", randomUUID())).toBe(false);
    expect(await receipt(item)).toBe(true);
    expect(await receipt(item)).toBe(false);
    expect((await recover()).rows[0]).toMatchObject({ settled: 1 });
    expect((await recover()).rows[0]).toMatchObject({ settled: 0 });
    await expect(owner.query("UPDATE phone_otp_hosted_policy SET provider='aakash'")).rejects.toMatchObject({ code: "23514" });
    await expect(activate()).rejects.toMatchObject({ code: "23505" });
  });

  test("denies expired and superseded challenges and stale leases", async () => {
    await enqueue(0);
    const accountCap = (await claim())!;
    expect(await admit(accountCap)).toBeNull();

    await enqueue(1);
    const eligible = (await claim())!;
    expect(await admit(eligible)).toBeInstanceOf(Date);
    expect(await receipt(eligible, "authentication", "rejected")).toBe(true);
    expect((await recover()).rows[0]).toMatchObject({ settled: 1 });

    await enqueue(2);
    expect(await admit((await claim())!)).toBeNull();

    await enqueue(3);
    const stale = (await claim())!;
    await owner.query("UPDATE phone_otp_dispatch_job SET lease_until=clock_timestamp()-interval '1 second' WHERE id=$1", [stale.id]);
    expect(await admit(stale)).toBeNull();
    expect((await recover()).rows[0]).toMatchObject({ reclaimed: 1 });
    const reclaimed = (await claim())!;
    expect(reclaimed.id).toBe(stale.id);
    expect(reclaimed.fence).not.toBe(stale.fence);
    await enqueue(3);
    expect(await admit(reclaimed)).toBeNull();

    const current = (await claim())!;
    await owner.query("UPDATE phone_otp_dispatch_job SET created_at=clock_timestamp()-interval '5 minutes', expires_at=clock_timestamp()-interval '2 seconds' WHERE id=$1", [current.id]);
    expect(await admit(current)).toBeNull();
    expect((await recover()).rows[0]).toMatchObject({ canceled: 1 });
  });

  test("quarantines a killed worker's durable admission without replay", async () => {
    const queued = await enqueue(4);
    const blocker = await owner.connect();
    try {
      await blocker.query("BEGIN; LOCK TABLE phone_otp_dispatch_receipt IN SHARE MODE");
      const child = spawn(process.execPath, ["--conditions=react-server", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
        "--import", "./scripts/register-ts-alias.mjs", "scripts/otp-rehearsal-worker.mjs"], {
        env: workerEnv, stdio: "ignore",
      });
      const exited = once(child, "exit");
      try {
        let state: string | undefined;
        for (let i = 0; i < 100; i++) {
          state = await result(owner, "(SELECT state FROM phone_otp_dispatch_job WHERE id=$1)", queued.id);
          if (state === "admitted" || child.exitCode !== null) break;
          await delay(50);
        }
        expect(state).toBe("admitted");
      } finally {
        child.kill("SIGKILL");
        await exited;
        // A PostgreSQL backend can finish an already-submitted query after SIGKILL.
        // Terminate the worker's blocked receipt session as its own login before releasing the lock.
        await worker.query(`SELECT pg_terminate_backend(pid, 5000) FROM pg_stat_activity
          WHERE pid <> pg_backend_pid() AND usename = current_user AND wait_event_type = 'Lock'
            AND query LIKE '%phone_otp_rehearsal_receipt%'`);
      }
    } finally {
      await blocker.query("ROLLBACK");
      blocker.release();
    }
    await owner.query("UPDATE phone_otp_dispatch_job SET lease_until=clock_timestamp()-interval '1 second' WHERE id=$1", [queued.id]);
    expect(await runOtpRehearsalWorker(workerEnv)).toMatchObject({ claimed: 0, receipts: 0, quarantined: 1 });
    expect(await result(owner, "(SELECT reserved_paisa FROM phone_otp_dispatch_job WHERE id=$1)", queued.id)).toBe(25);
  });

  test("settles synthetic ambiguous results and refuses invalid encrypted proof", async () => {
    const ambiguous = await enqueue(6);
    const bad = await enqueue(5, { badPayload: true });
    expect(await runOtpRehearsalWorker(workerEnv, { kind: "timeout" })).toMatchObject({ claimed: 2, receipts: 1, settled: 1 });
    expect(await result(owner, "(SELECT reason FROM phone_otp_dispatch_job WHERE id=$1)", ambiguous.id)).toBe("timeout");
    expect(await result(owner, "(SELECT reserved_paisa FROM phone_otp_dispatch_job WHERE id=$1)", bad.id)).toBeNull();
  });

  test("serializes a 40-attempt burst and reconciles across emergency pause", async () => {
    const retained = await owner.query("SELECT id,state,attempts FROM transactional_email WHERE kind='password_changed'");
    expect(retained.rowCount).toBe(1);
    const notifications = await owner.query("SELECT id,state,attempt_count FROM supplier_notification_job ORDER BY id");
    await Promise.all(Array.from({ length: 40 }, (_, n) => enqueue(n + 7)));
    const claims = (await Promise.all(Array.from({ length: 40 }, () => claim()))).filter(item => item !== undefined);
    expect(new Set(claims.map(item => item.id)).size).toBe(40);
    const outcomes = await Promise.all(claims.map(async item => ({ item, reservation: await admit(item) })));
    const admitted = outcomes.filter(item => item.reservation !== null).map(item => item.item);
    expect(admitted).toHaveLength(4);

    expect(await result(pause, "phone_otp_rehearsal_pause($1)", activation)).toBe(true);
    expect(await claim()).toBeUndefined();
    expect((await enqueue(53)).queued).toBe(false);
    expect(await result(pause, "phone_otp_rehearsal_pause($1)", activation)).toBe(false);
    await expect(owner.query("UPDATE phone_otp_hosted_policy SET paused=false")).rejects.toMatchObject({ code: "23514" });
    expect((await Promise.all(admitted.map(item => receipt(item)))).every(Boolean)).toBe(true);
    expect((await recover()).rows[0]).toMatchObject({ settled: 4, canceled: 1 });
    expect((await recover()).rows[0]).toMatchObject({ settled: 0, quarantined: 0 });
    const totals = await owner.query(`SELECT count(*)::int AS attempts, count(DISTINCT challenge_id)::int AS unique_challenges,
      sum(reserved_segments)::int AS segments, sum(reserved_paisa)::int AS paisa
      FROM phone_otp_dispatch_job WHERE admitted_at IS NOT NULL`);
    expect(totals.rows[0]).toEqual({ attempts: 8, unique_challenges: 8, segments: 8, paisa: 200 });
    expect((await owner.query("SELECT id,state,attempts FROM transactional_email WHERE kind='password_changed'")).rows).toEqual(retained.rows);
    expect((await owner.query("SELECT id,state,attempt_count FROM supplier_notification_job ORDER BY id")).rows).toEqual(notifications.rows);
  });
});
