import { fork, spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { devices, expect, test } from "@playwright/test";
import { Pool, type PoolClient } from "pg";
import { hostedToursSharingConsent } from "@/features/opportunities/contract";
import { blankDraft, blankService } from "@/features/travel-requests/draft";
import { startFoundation } from "../support/foundation";
import { syntheticPilotProfile } from "../support/hosted-tours-pilot";
import { fixtureUserId } from "../support/opportunities";
import { isolatedTestDatabase } from "../support/test-database";

type Foundation = Awaited<ReturnType<typeof startFoundation>>;
type Reply = { value?: unknown; code?: string };

async function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const stopped = once(child, "exit");
  const timer = setTimeout(() => child.kill("SIGKILL"), 5_000);
  child.kill();
  try { await stopped; } finally { clearTimeout(timer); }
}

function runtime(app: Foundation, label: "a" | "b") {
  const name = `ghumioo-l53-${label}`;
  const child = fork(resolve("tests/support/hosted-tours-rehearsal-runtime.mjs"), [], {
    execArgv: ["--import", resolve("scripts/register-ts-alias.mjs")],
    env: { ...app.env, NODE_ENV: "production", PGAPPNAME: name },
    stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  return {
    name, pid: child.pid, close: () => stop(child),
    call(operation: string, args: object): Promise<Reply> {
      const ticket = randomUUID();
      return new Promise((done, fail) => {
        function finish() {
          clearTimeout(timer);
          child.off("message", reply);
          child.off("exit", exited);
        }
        function reply({ ticket: responseTicket, ...result }: Reply & { ticket: string }) {
          if (responseTicket !== ticket) return;
          finish();
          done(result);
        }
        function exited() {
          finish();
          fail(new Error(`${name} exited during ${operation}.`));
        }
        const timer = setTimeout(exited, 16_000);
        child.on("message", reply);
        child.once("exit", exited);
        child.send({ ticket, command: { operation, ...args } }, error => {
          if (!error) return;
          finish();
          fail(error);
        });
      });
    },
  };
}

const draft = {
  ...blankDraft(), destination: { known: "pokhara", custom: "" }, startingLocation: { known: "kathmandu", custom: "" },
  duration: 2, notes: "Synthetic L5.3 private itinerary", budgetMinor: 750_000, step: 3,
  services: [{ ...blankService("tours-experiences"), matchingLocation: { known: "pokhara", custom: "" } }],
};

async function traveller(app: Foundation) {
  const { email, session } = await app.provision();
  return { id: await fixtureUserId(app.admin, email), cookie: session.get("cookie")! };
}

async function savedDraft(instance: ReturnType<typeof runtime>, cookie: string) {
  const result = await instance.call("draft", { cookie, draft });
  expect(result).toEqual({ value: { id: expect.any(String), revision: 2 } });
  return result.value as { id: string; revision: number };
}

async function state(admin: Pool, id: string) {
  const { rows: [snapshot] } = await admin.query(
    `SELECT to_jsonb(q) AS request,
       ARRAY(SELECT to_jsonb(r) FROM travel_request_revision r WHERE r.request_id=q.id ORDER BY r.revision) AS revisions,
       ARRAY(SELECT to_jsonb(l) FROM travel_request_service l WHERE l.request_id=q.id ORDER BY l.revision,l.position) AS services,
       ARRAY(SELECT to_jsonb(c) FROM travel_opportunity_consent c WHERE c.request_id=q.id ORDER BY c.revision) AS consent,
       ARRAY(SELECT to_jsonb(a) FROM audit_event a WHERE a.resource_id=q.id::text ORDER BY a.id) AS audit,
       (SELECT to_jsonb(d) FROM travel_request_replacement d WHERE d.request_id=q.id) AS replacement
     FROM travel_request q WHERE q.id=$1`, [id],
  );
  return snapshot;
}

async function lockedBy(admin: Pool, waiter: string, blocker: string, blockerPid?: number) {
  return (await admin.query(
    `SELECT 1 FROM pg_stat_activity waiting JOIN pg_stat_activity holding
        ON holding.pid=ANY(pg_blocking_pids(waiting.pid))
      WHERE waiting.application_name=$1 AND holding.application_name=$2
        AND ($3::integer IS NULL OR holding.pid=$3)
        AND waiting.datname=current_database()`, [waiter, blocker, blockerPid ?? null],
  )).rowCount === 1;
}

async function maintenanceTransaction(client: PoolClient) {
  await client.query("BEGIN; SET LOCAL statement_timeout='10s'; SET LOCAL lock_timeout='5s'");
}

const provision = "SELECT public.provision_hosted_tours_pilot_authority($1,$2,$3)";
const revoke = "SELECT public.revoke_hosted_tours_pilot_authority($1,$2) AS revoked_at";
const lockFunction = "public.lock_hosted_tours_pilot_authority(text,integer,text)";
const authorityTable = "public.hosted_tours_pilot_authority";
const closedDownstream = { geography: false, matching: false, opportunities: false, anonymousOffers: false, publication: false };

test.skip(!process.env.GHUMIOO_L53_EVIDENCE || !process.env.GHUMIOO_L53_FALLBACK,
  "Requires the disposable L5.3 database and the pinned fallback build.");

test("shared Tours authority orders both submission boundaries against revocation and preserves fallback history", async ({ browser }) => {
  test.setTimeout(100_000);
  const target = isolatedTestDatabase(process.env.TEST_MIGRATION_DATABASE_URL);
  expect(target.host + target.pathname).toBe("127.0.0.1:55432/ghumioo_l53_test");
  const fallback = await realpath(process.env.GHUMIOO_L53_FALLBACK!);
  expect((await readFile(resolve(fallback, ".next/BUILD_ID"), "utf8")).trim()).toBe("a3PPWLzvj1Hh982jYX6Te");
  const candidateBuild = (await readFile(".next/BUILD_ID", "utf8")).trim();
  const app = await startFoundation(3296, true);
  const admin = new Pool({ connectionString: target.href, application_name: "ghumioo-l53-maintenance", max: 4 });
  const a = runtime(app, "a");
  const b = runtime(app, "b");
  const context = await browser.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 1 });
  let fallbackServer: ChildProcess | undefined;
  let candidateOpen = true;
  const wait = { timeout: 3_500, intervals: [25, 50, 100] };
  try {
    expect(a.pid).toBeTruthy();
    expect(b.pid).toBeTruthy();
    expect(a.pid).not.toBe(b.pid);
    console.log("L5.3 runtime identities", { a: a.pid, b: b.pid, candidateBuild, fallbackBuild: "a3PPWLzvj1Hh982jYX6Te" });
    const [owner, racer, outsider] = await Promise.all([traveller(app), traveller(app), traveller(app)]);
    const { rows: [anchor] } = await admin.query<{ revision: number }>(
      `SELECT revision FROM geographic_place WHERE place_key='kathmandu'
        AND verified_at IS NOT NULL AND retired_at IS NULL AND verification_status='verified'
        AND NOT is_broad_centroid AND provenance <> 'reviewed-synthetic-fixture'`,
    );
    expect(anchor?.revision).toBeGreaterThan(0);
    const { rows: [tip] } = await admin.query<{ latest: number }>(
      `SELECT COALESCE(max(generation),0) AS latest FROM ${authorityTable}`,
    );
    const profile = { ...syntheticPilotProfile([owner.id, racer.id], Date.now(), anchor!.revision, tip!.latest + 1),
      id: "synthetic-l53" };
    const setProfile = (which: typeof a, next = profile) =>
      which.call("profile", { profile: next, travellerId: owner.id });
    const approval = await setProfile(a);
    expect(approval).toMatchObject({ value: { pilot: profile.id, ...closedDownstream } });
    expect(await setProfile(b)).toMatchObject({ value: { pilot: profile.id, ...closedDownstream } });
    const fingerprint = (approval.value as { fingerprint: string }).fingerprint;
    const key = [profile.id, profile.generation];

    const initial = await savedDraft(a, owner.cookie);
    const racing = await savedDraft(a, racer.cookie);
    const unsubmitted = await savedDraft(b, owner.cookie);
    const submit = (which: typeof a, record = unsubmitted, cookie = owner.cookie) => which.call("submit", { cookie, ...record });
    const beforeUnsubmitted = await state(admin, unsubmitted.id);
    expect(await submit(a)).toEqual({ code: "forbidden" });
    expect(await submit(b)).toEqual({ code: "forbidden" });

    const { rows: [rights] } = await app.app.query(
      `SELECT current_user AS runtime,
         has_table_privilege(current_user, $1, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS direct,
         has_function_privilege(current_user, $2, 'EXECUTE') AS lock,
         has_function_privilege(current_user, 'public.provision_hosted_tours_pilot_authority(text,integer,text)', 'EXECUTE') AS provision,
         has_function_privilege(current_user, 'public.revoke_hosted_tours_pilot_authority(text,integer)', 'EXECUTE') AS revoke`,
      [authorityTable, lockFunction],
    );
    expect(rights).toEqual({ runtime: "ghumioo_test_app", direct: false, lock: true, provision: false, revoke: false });
    const { rows: [definition] } = await admin.query(
      `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner)=current_user AS maintenance_owner,
         p.proconfig @> ARRAY['search_path=pg_catalog, pg_temp'] AS fixed_path,
         EXISTS (SELECT 1 FROM aclexplode(p.proacl) acl WHERE acl.grantee=0 AND acl.privilege_type='EXECUTE') AS public_execute
       FROM pg_proc p WHERE p.oid=$1::regprocedure`, [lockFunction],
    );
    expect(definition).toEqual({ definer: true, maintenance_owner: true, fixed_path: true, public_execute: false });
    for (const sql of [
      `INSERT INTO ${authorityTable} (generation,profile_id,configuration_fingerprint) VALUES ($2,$1,$3)`,
      `UPDATE ${authorityTable} SET state='revoked' WHERE generation=$2 AND profile_id=$1 AND configuration_fingerprint=$3`,
      `DELETE FROM ${authorityTable} WHERE generation=$2 AND profile_id=$1 AND configuration_fingerprint=$3`,
      provision,
    ]) {
      await expect(app.app.query(sql, [...key, fingerprint])).rejects.toMatchObject({ code: "42501" });
    }
    await expect(app.app.query(revoke, key)).rejects.toMatchObject({ code: "42501" });
    await admin.query(provision, [...key, fingerprint]);
    expect(await submit(a, initial)).toEqual({ value: initial.id });
    const replace = (which: typeof a, change: object) => which.call("replace", {
      cookie: owner.cookie, id: initial.id, change, consent: hostedToursSharingConsent,
    });
    expect(await replace(a, { intent: "start", base: initial.revision })).toEqual({ value: null });
    const previous = await state(admin, initial.id);
    const pending = { intent: "submit", base: initial.revision, draft: previous.replacement.draft_revision };

    await setProfile(b, { ...profile, generation: profile.generation + 1 });
    expect(await submit(b)).toEqual({ code: "forbidden" });
    await setProfile(b, { ...profile, tripStarts: [...profile.tripStarts, { key: "pokhara", revision: 1 }] });
    expect(await replace(b, pending)).toEqual({ code: "forbidden" });
    await setProfile(b);

    await admin.query(`REVOKE EXECUTE ON FUNCTION ${lockFunction} FROM ghumioo_test_app`);
    try {
      expect(await submit(b)).toEqual({ code: "42501" });
    } finally {
      await admin.query(`GRANT EXECUTE ON FUNCTION ${lockFunction} TO ghumioo_test_app`);
    }
    expect(await state(admin, unsubmitted.id)).toEqual(beforeUnsubmitted);

    const ownerLock = await admin.connect();
    const ownerPid = (await ownerLock.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
    const authority = async (generation: number) => (await admin.query(
      `SELECT state,revoked_at,revoked_by,provisioned_at,provisioned_by FROM ${authorityTable} WHERE generation=$1`, [generation],
    )).rows[0];
    try {
      await maintenanceTransaction(ownerLock);
      // Hold the exact authority row until the application transaction reaches its lock timeout.
      await ownerLock.query(`SELECT 1 FROM ${authorityTable} WHERE generation=$1 FOR UPDATE`, [profile.generation]);
      const timedOut = submit(b);
      await expect.poll(() => lockedBy(admin, b.name, "ghumioo-l53-maintenance", ownerPid), wait).toBe(true);
      expect(await timedOut).toEqual({ code: "55P03" });
      await ownerLock.query("ROLLBACK");
      expect(await state(admin, unsubmitted.id)).toEqual(beforeUnsubmitted);

      const approved = await authority(profile.generation);
      await maintenanceTransaction(ownerLock);
      await ownerLock.query(revoke, key);
      await expect(ownerLock.query("SELECT 1 / 0")).rejects.toMatchObject({ code: "22012" });
      await ownerLock.query("ROLLBACK");
      expect(await authority(profile.generation)).toEqual(approved);

      const auditLock = await admin.connect();
      try {
        await auditLock.query("BEGIN; LOCK TABLE public.audit_event IN SHARE MODE");
        const admitting = submit(a, racing, racer.cookie);
        await expect.poll(async () => (await admin.query(
          `SELECT 1 FROM pg_locks l JOIN pg_stat_activity a ON a.pid=l.pid
           WHERE a.application_name=$1 AND a.datname=current_database() AND l.relation='public.audit_event'::regclass
             AND l.mode='RowExclusiveLock' AND NOT l.granted`, [a.name],
        )).rowCount, wait).toBe(1);
        await maintenanceTransaction(ownerLock);
        const revoking = ownerLock.query(revoke, key);
        await expect.poll(() => lockedBy(admin, "ghumioo-l53-maintenance", a.name), wait).toBe(true);
        await auditLock.query("ROLLBACK");
        expect(await admitting).toEqual({ value: racing.id });
        const firstRevocation = (await revoking).rows[0]!.revoked_at;
        // Admission is externally visible while the revocation still awaits its commit.
        const admitted = await state(admin, racing.id);
        expect(admitted.request.status).toBe("submitted");
        expect(new Date(admitted.consent[0].granted_at).getTime()).toBeLessThanOrEqual(firstRevocation.getTime());
        expect(await authority(profile.generation)).toEqual(approved);
        await ownerLock.query("COMMIT");

        const revoked = await authority(profile.generation);
        expect(revoked).toMatchObject({ state: "revoked", revoked_by: "ghumioo_test_migrator", revoked_at: firstRevocation });
        expect((await admin.query(revoke, key)).rows[0]).toEqual({ revoked_at: firstRevocation });
        expect(await authority(profile.generation)).toEqual(revoked);
        console.log("Admission held a shared lock. Maintenance waited, then committed the audited revocation.");
      } finally {
        await auditLock.query("ROLLBACK");
        auditLock.release();
      }

      expect(await submit(a)).toEqual({ code: "forbidden" });
      expect(await submit(b)).toEqual({ code: "forbidden" });
      await expect(admin.query(provision, ["synthetic-reused-generation", profile.generation, fingerprint]))
        .rejects.toMatchObject({ code: "23514" });
      await expect(admin.query(`UPDATE ${authorityTable} SET state='active',revoked_at=NULL,revoked_by=NULL WHERE generation=$1`,
        [profile.generation])).rejects.toMatchObject({ code: "23514" });

      const newer = { ...profile, generation: profile.generation + 1 };
      const newApproval = await setProfile(b, newer);
      const nextKey = [profile.id, newer.generation];
      await admin.query(provision, [...nextKey, (newApproval.value as { fingerprint: string }).fingerprint]);
      await maintenanceTransaction(ownerLock);
      await ownerLock.query(revoke, nextKey);
      const replacing = replace(b, pending);
      await expect.poll(() => lockedBy(admin, b.name, "ghumioo-l53-maintenance", ownerPid), wait).toBe(true);
      expect(await state(admin, initial.id)).toEqual(previous);
      await ownerLock.query("COMMIT");
      expect(await replacing).toEqual({ code: "forbidden" });
      expect(await submit(b)).toEqual({ code: "forbidden" });
      expect(await state(admin, initial.id)).toEqual(previous);
      expect(await state(admin, unsubmitted.id)).toEqual(beforeUnsubmitted);
      console.log("Maintenance held the row first. A waiting replacement denied after revocation committed.");
    } finally {
      await ownerLock.query("ROLLBACK");
      ownerLock.release();
    }

    await a.close();
    await b.close();
    await app.close();
    candidateOpen = false;

    const origin = new URL(app.baseURL);
    fallbackServer = spawn(process.execPath, [resolve(fallback, "node_modules/next/dist/bin/next"),
      "start", "--hostname", origin.hostname, "--port", origin.port], {
      cwd: fallback, env: { ...app.env, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" }, stdio: "ignore",
    });
    const detail = origin.origin + `/account/travel-requests/${initial.id}`;
    await expect.poll(async () => {
      const response = await fetch(origin.origin + "/api/account/session", { signal: AbortSignal.timeout(500) }).catch(() => null);
      return Boolean(response?.ok);
    }, { timeout: 12_000 }).toBe(true);
    const split = owner.cookie.indexOf("=");
    await context.addCookies([{ url: origin.origin, name: owner.cookie.slice(0, split), value: owner.cookie.slice(split + 1) }]);
    const page = await context.newPage();
    await page.goto(detail);
    await expect(page.getByRole("heading", { name: "Request submitted" })).toBeVisible();
    await expect(page.getByText(draft.notes, { exact: true })).toBeVisible();
    await expect(page.getByText("Supplier sharing is closed", { exact: false })).toBeVisible();
    for (const size of [{ width: 1440, height: 900 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(size);
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: resolve(process.env.GHUMIOO_L53_EVIDENCE!, "screenshots", `fallback-${size.width}.png`), fullPage: true });
    }
    const inaccessible = await fetch(detail, { headers: { Cookie: outsider.cookie }, redirect: "manual" });
    expect(inaccessible.status).toBe(404);
    expect(await inaccessible.text()).not.toContain(draft.notes);
    expect(await state(admin, initial.id)).toEqual(previous);
    for (const table of ["geographic_match_job", "supplier_opportunity", "supplier_quotation", "consumer_package_quotation", "anonymous_offer"]) {
      expect((await admin.query(`SELECT 1 FROM ${table} WHERE request_id=ANY($1::uuid[])`,
        [[initial.id, racing.id, unsubmitted.id]])).rowCount).toBe(0);
    }
    console.log("Fallback read authorized history on migration 044. Tested requests generated no downstream records.");
  } finally {
    await context.close();
    await a.close();
    await b.close();
    if (fallbackServer) await stop(fallbackServer);
    if (candidateOpen) await app.close();
    await admin.end();
  }
});
