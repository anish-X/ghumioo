import { randomUUID } from "node:crypto";
import { Client, escapeIdentifier, Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { allowAuthAttempt } from "@/server/auth/limiter";
import { database, transaction, UnknownCommitOutcomeError } from "@/server/database/connection";
import { postgresInterruption } from "../support/postgres-interruption";
import { isolatedTestDatabase } from "../support/test-database";

let proxy: Awaited<ReturnType<typeof postgresInterruption>>;
let observer: Pool;
let pool: Pool;

beforeAll(async () => {
  const runtime = isolatedTestDatabase(process.env.TEST_DATABASE_URL);
  const owner = isolatedTestDatabase(process.env.TEST_MIGRATION_DATABASE_URL);
  if (runtime.host !== owner.host || runtime.pathname !== owner.pathname || runtime.username === owner.username) {
    throw new Error("Use separate PostgreSQL runtime and migration roles on the same loopback test database.");
  }
  proxy = await postgresInterruption(runtime.href);
  observer = new Pool({ connectionString: runtime.href, connectionTimeoutMillis: 2_000 });
  const { rows: [identity] } = await observer.query(
    "SELECT current_database() AS db, current_user AS role, host(inet_server_addr()) AS ip, inet_server_port() AS port",
  );
  expect(identity).toMatchObject({ db: runtime.pathname.slice(1), role: decodeURIComponent(runtime.username), ip: runtime.hostname, port: Number(runtime.port || 5432) });
  for (const [key, value] of Object.entries({
    DATABASE_URL: proxy.url, BETTER_AUTH_URL: "http://127.0.0.1:3100", BETTER_AUTH_SECRET: "phase62-database-fixture-only-secret",
    SMTP_URL: "smtp://127.0.0.1:2525", AUTH_FROM_EMAIL: "accounts@example.test", AUTH_LOCAL_TEST_MODE: "true",
  })) vi.stubEnv(key, value);
  pool = database();
});

afterAll(async () => {
  try {
    await Promise.all([pool?.end(), observer?.end()]);
  } finally {
    await proxy?.close();
    vi.unstubAllEnvs();
  }
});

async function backend(client: PoolClient) {
  return (await client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
}

test("reuses a healthy client after application and statement errors and detects a rolled back COMMIT", async () => {
  const pid = await transaction(backend);
  const invalid = new Error("fixture application validation");
  await expect(transaction(async () => { throw invalid; })).rejects.toBe(invalid);
  await expect(transaction(client => client.query("SELECT 1/0"))).rejects.toMatchObject({ code: "22012" });
  await expect(transaction(async client => {
    await client.query("SELECT 1/0").catch(() => undefined);
  })).rejects.toThrow("rolled back");
  expect(database()).toBe(pool);
  expect(await transaction(backend)).toBe(pid);
});

test("preserves the primary error when the connection disappears during rollback", async () => {
  const primary = new Error("fixture primary failure");
  const pid = await transaction(backend);
  const events = proxy.interruptions;
  proxy.arm("ROLLBACK", "query");
  await expect(transaction(async () => { throw primary; })).rejects.toBe(primary);
  expect(proxy.interruptions).toBe(events + 1);
  expect(pool.totalCount).toBe(0);
  expect(await transaction(backend)).not.toBe(pid);
});

test("loses the connection before BEGIN and does not execute the callback", async () => {
  const work = vi.fn(async () => undefined);
  const events = proxy.interruptions;
  proxy.arm("BEGIN;", "query");
  await expect(transaction(work)).rejects.toThrow();
  expect(work).not.toHaveBeenCalled();
  expect(proxy.interruptions).toBe(events + 1);
  expect(pool.totalCount).toBe(0);
  await expect(transaction(backend)).resolves.toBeGreaterThan(0);
});

test("handles backend termination between statements and discards the checked-out client", async () => {
  let pid = 0;
  const statements = vi.fn();
  await expect(transaction(async client => {
    pid = await backend(client);
    const disconnected = new Promise<void>(resolve => client.once("end", resolve));
    const { rows: [kill] } = await observer.query("SELECT pg_terminate_backend($1) AS terminated", [pid]);
    expect(kill?.terminated).toBe(true);
    await disconnected;
    statements();
    await client.query("SELECT 1");
  })).rejects.not.toBeInstanceOf(UnknownCommitOutcomeError);
  expect(statements).toHaveBeenCalledOnce();
  expect(pool.totalCount).toBe(0);
  expect(await transaction(backend)).not.toBe(pid);
});

test("observes real lock waiting, enforces the lock timeout and survives termination of a blocked backend", async () => {
  const locker = await observer.connect();
  const key = 620_274;
  try {
    await locker.query("BEGIN");
    await locker.query("SELECT pg_advisory_xact_lock($1)", [key]);
    const blocker = await backend(locker);
    const contend = () => {
      let pid = 0;
      const done = transaction(async client => {
        pid = await backend(client);
        await client.query("SELECT pg_advisory_xact_lock($1)", [key]);
      }).catch((error: unknown) => error);
      const waiting = () => expect.poll(async () => (await observer.query(
        "SELECT $1 = ANY(pg_blocking_pids($2)) AS blocked", [blocker, pid],
      )).rows[0]?.blocked).toBe(true);
      return { done, waiting, pid: () => pid };
    };
    const timed = contend();
    await timed.waiting();
    expect(await timed.done).toMatchObject({ code: "55P03" });
    expect(await transaction(backend)).toBe(timed.pid());
    const killed = contend();
    await killed.waiting();
    expect((await observer.query("SELECT pg_terminate_backend($1) AS terminated", [killed.pid()])).rows[0]?.terminated).toBe(true);
    expect(await killed.done).toBeInstanceOf(Error);
    expect(await transaction(backend)).not.toBe(killed.pid());
  } finally {
    await locker.query("ROLLBACK");
    locker.release();
  }
});

test("reads transaction-local budgets and handles statement cancellation and definite COMMIT rejection", async () => {
  await transaction(async client => {
    const { rows: [settings] } = await client.query(`SELECT current_setting('statement_timeout') AS statement,
      current_setting('lock_timeout') AS lock, current_setting('idle_in_transaction_session_timeout') AS idle`);
    expect(settings).toEqual({ statement: "10s", lock: "5s", idle: "15s" });
  });
  const pid = await transaction(backend);
  await expect(transaction(async client => {
    await client.query("SET LOCAL statement_timeout = '100ms'");
    await client.query("SELECT pg_sleep(1)");
  })).rejects.toMatchObject({ code: "57014" });

  // The restricted runtime need only insert. Keep fixture DDL on the owner
  // connection, including on clusters that revoke TEMP from PUBLIC.
  const role = isolatedTestDatabase(process.env.TEST_DATABASE_URL).username;
  const owner = new Client({ connectionString: isolatedTestDatabase(process.env.TEST_MIGRATION_DATABASE_URL).href });
  const table = "public.late_unique_" + randomUUID().replaceAll("-", "");
  await owner.connect();
  try {
    await owner.query(`CREATE TABLE ${table} (n int UNIQUE DEFERRABLE INITIALLY DEFERRED)`);
    try {
      await owner.query(`GRANT INSERT ON ${table} TO ${escapeIdentifier(decodeURIComponent(role))}`);
      await expect(transaction(async client => {
        await client.query(`INSERT INTO ${table} VALUES (1), (1)`);
      })).rejects.toMatchObject({ code: "23505" });
      expect((await owner.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n).toBe(0);
    } finally {
      await owner.query(`DROP TABLE ${table}`);
    }
  } finally {
    await owner.end();
  }
  expect(await transaction(backend)).toBe(pid);
});

test("times out a queued acquisition at pool capacity and recovers after the database becomes reachable", async () => {
  const held = await Promise.all(Array.from({ length: 8 }, () => pool.connect()));
  try {
    expect(pool.totalCount).toBe(8);
    const work = vi.fn(async () => undefined);
    const start = performance.now();
    const pending = transaction(work);
    expect(pool.waitingCount).toBe(1);
    await expect(pending).rejects.toThrow("timeout exceeded");
    expect(performance.now() - start).toBeGreaterThanOrEqual(4_900);
    expect(pool.waitingCount).toBe(0);
    expect(work).not.toHaveBeenCalled();
  } finally {
    for (const client of held) client.release();
  }
  proxy.setAvailable(false);
  try {
    await expect.poll(() => pool.totalCount).toBe(0);
    await expect(transaction(backend)).rejects.toThrow();
  } finally {
    proxy.setAvailable(true);
  }
  await expect(transaction(backend)).resolves.toBeGreaterThan(0);
});

test("handles concurrent shared rate-limit cold inserts, avoids nested pool checkout, and preserves increments on typed failures", async () => {
  const coldBucket = `reliability-cold-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const concurrentOutcomes = await Promise.all(
    Array.from({ length: 8 }, () =>
      transaction(async (client) => {
        const allowed = await allowAuthAttempt("reliability-race", "global", coldBucket, 5, 60, client);
        return { ok: allowed };
      }),
    ),
  );
  expect(concurrentOutcomes.filter((r) => r.ok)).toHaveLength(5);
  expect(concurrentOutcomes.filter((r) => !r.ok)).toHaveLength(3);

  // Hold 7 of 8 pool connections and execute transactional rate limiting on the 8th connection.
  // Any unsafe nested pool checkout would starve and fail with pool_wait_timeout.
  const typedBucket = `reliability-typed-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const held = await Promise.all(Array.from({ length: 7 }, () => pool.connect()));
  try {
    const first = await transaction(async (client) => {
      const allowed = await allowAuthAttempt("reliability-typed", "account", typedBucket, 1, 60, client);
      return { ok: false as const, allowed };
    });
    expect(first).toEqual({ ok: false, allowed: true });

    const second = await transaction(async (client) => {
      const allowed = await allowAuthAttempt("reliability-typed", "account", typedBucket, 1, 60, client);
      return { ok: false as const, allowed };
    });
    expect(second).toEqual({ ok: false, allowed: false });
  } finally {
    for (const client of held) client.release();
  }
});
