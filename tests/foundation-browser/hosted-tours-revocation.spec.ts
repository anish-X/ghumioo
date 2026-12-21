import { fork, spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { devices, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { Pool } from "pg";
import { hostedToursSharingConsent, packageOpportunityPolicy } from "@/features/opportunities/contract";
import { blankDraft, blankService, type RequestDraft } from "@/features/travel-requests/draft";
import { startFoundation } from "../support/foundation";
import { syntheticPilotProfile } from "../support/hosted-tours-pilot";
import { fixtureUserId } from "../support/opportunities";
import { isolatedTestDatabase } from "../support/test-database";

type Foundation = Awaited<ReturnType<typeof startFoundation>>;
type PilotProfile = Omit<ReturnType<typeof syntheticPilotProfile>, "state"> & { state: "approved" | "revoked" };
type RuntimeCase =
  | { operation: "profile"; profile: PilotProfile; travellerId: string }
  | { operation: "inspect"; travellerId: string }
  | { operation: "draft"; cookie: string; draft: RequestDraft }
  | { operation: "save-replacement"; cookie: string; id: string; draft: RequestDraft; revision: number; base: number }
  | { operation: "submit" | "read"; cookie: string; id: string; revision?: number }
  | { operation: "replace"; cookie: string; id: string; change: object; consent?: string };

async function endProcess(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const stopped = once(child, "exit");
  const force = setTimeout(() => child.kill("SIGKILL"), 5_000);
  child.kill();
  try { await stopped; } finally { clearTimeout(force); }
}

function startRuntime(app: Foundation, label: "a" | "b") {
  const child = fork(resolve("tests/support/hosted-tours-rehearsal-runtime.mjs"), [], {
    execArgv: ["--import", resolve("scripts/register-ts-alias.mjs")],
    env: { ...app.env, NODE_ENV: "production", PGAPPNAME: `ghumioo-l52-${label}` },
    stdio: ["ignore", "ignore", "inherit", "ipc"],
  });

  function call(command: RuntimeCase) {
    return new Promise<{ value?: unknown; code?: string }>((done, fail) => {
      const ticket = randomUUID();
      const finish = () => {
        clearTimeout(timeout);
        child.off("message", reply);
        child.off("exit", stopped);
      };
      const stopped = () => {
        finish();
        fail(new Error(`Rehearsal runtime ${label} exited early.`));
      };
      const reply = ({ ticket: replyTicket, ...result }: { ticket: string; value?: unknown; code?: string }) => {
        if (replyTicket !== ticket) return;
        finish();
        done(result);
      };
      const timeout = setTimeout(() => {
        finish();
        fail(new Error(`Rehearsal runtime ${label} timed out.`));
      }, 15_000);
      child.on("message", reply);
      child.once("exit", stopped);
      child.send({ ticket, command }, (error) => {
        if (!error) return;
        finish();
        fail(error);
      });
    });
  }

  return { pid: child.pid, call, close: () => endProcess(child) };
}

async function startFallback(app: Foundation, directory: string) {
  const origin = new URL(app.baseURL);
  if (origin.hostname !== "127.0.0.1" || !origin.port) throw new Error("Rollback must use the loopback origin.");
  const server = spawn(process.execPath,
    [resolve(directory, "node_modules/next/dist/bin/next"), "start", "--hostname", origin.hostname, "--port", origin.port],
    { cwd: directory, env: { ...app.env, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" }, stdio: "pipe" });
  let output = "";
  server.stdout.on("data", data => { output = (output + data).slice(-8000); });
  server.stderr.on("data", data => { output = (output + data).slice(-8000); });
  try {
    await expect.poll(async () => {
      if (server.exitCode !== null) throw new Error(output);
      const response = await fetch(app.baseURL + "/api/account/session", { signal: AbortSignal.timeout(1_000) }).catch(() => null);
      return response?.ok && output.includes("Ready");
    }, { timeout: 12_000 }).toBe(true);
    return { close: () => endProcess(server) };
  } catch (error) {
    await endProcess(server);
    throw error;
  }
}

const closedDownstream = {
  geography: false, matching: false, opportunities: false, anonymousOffers: false, publication: false,
};

const originalNotes = "Synthetic L5.2 private original itinerary";
const replacementNotes = "Synthetic L5.2 pending replacement itinerary";
const draft = {
  ...blankDraft(), destination: { known: "pokhara", custom: "" }, startingLocation: { known: "kathmandu", custom: "" },
  budgetMinor: 6_432_100, adults: 2, duration: 2, notes: originalNotes, step: 3,
  services: [
    { ...blankService("tours-experiences"), quantity: 2, matchingLocation: { known: "pokhara", custom: "" } },
    { ...blankService("hotels-stays"), matchingLocation: { known: "pokhara", custom: "" } },
  ],
};

async function traveller(app: Foundation) {
  const { email, session } = await app.provision();
  return { id: await fixtureUserId(app.admin, email), cookie: session.get("cookie")! };
}

async function prepareDraft(runtime: ReturnType<typeof startRuntime>, cookie: string) {
  const receipt = await runtime.call({ operation: "draft", cookie, draft });
  expect(receipt).toEqual({ value: { id: expect.any(String), revision: 2 } });
  return receipt.value as { id: string; revision: number };
}

function snapshot(admin: Pool, ids: readonly string[]) {
  return admin.query(
    `SELECT
      ARRAY(SELECT to_jsonb(q) FROM travel_request q WHERE q.id=ANY($1::uuid[]) ORDER BY q.id) AS requests,
      ARRAY(SELECT to_jsonb(r) FROM travel_request_revision r WHERE r.request_id=ANY($1::uuid[]) ORDER BY r.request_id,r.revision) AS revisions,
      ARRAY(SELECT to_jsonb(l) FROM travel_request_service l WHERE l.request_id=ANY($1::uuid[]) ORDER BY l.request_id,l.revision,l.position) AS services,
      ARRAY(SELECT to_jsonb(d) FROM travel_request_replacement d WHERE d.request_id=ANY($1::uuid[]) ORDER BY d.request_id) AS replacements,
      ARRAY(SELECT to_jsonb(c) FROM travel_opportunity_consent c WHERE c.request_id=ANY($1::uuid[]) ORDER BY c.request_id,c.revision) AS consents,
      ARRAY(SELECT to_jsonb(a) FROM audit_event a WHERE a.resource_id=ANY($1::text[]) ORDER BY a.id) AS audits`,
    [ids],
  ).then(result => result.rows[0]);
}

async function checkHistory(page: Page, context: BrowserContext, origin: string, id: string, evidence: string, stage: string) {
  const detail = `/account/travel-requests/${id}`;
  await page.goto(origin + "/account/travel-requests");
  await expect(page.getByRole("heading", { name: "My travel requests" })).toBeVisible();
  await page.locator(`a[href="${detail}"]`).click();
  await expect(page).toHaveURL(origin + detail);
  await expect(page.getByRole("heading", { name: "Request submitted" })).toBeVisible();
  await expect(page.getByText(originalNotes, { exact: true })).toBeVisible();
  await expect(page.getByText(/NPR 64,321/).first()).toBeVisible();
  await expect(page.getByText(replacementNotes, { exact: true })).toHaveCount(0);
  await expect(page.getByText("Supplier sharing is closed", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit travel request", exact: true })).toHaveCount(0);
  expect((await context.request.get(origin + detail + "/revision")).status()).toBe(404);
  expect((await context.request.get(origin + detail + "/package-quotations")).status()).toBe(404);
  for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: resolve(evidence, "screenshots", `${stage}-${viewport.width}.png`), fullPage: true });
  }
}

test.skip(
  !process.env.GHUMIOO_L52_EVIDENCE || !process.env.GHUMIOO_L52_FALLBACK ||
    !process.env.GHUMIOO_L52_CANDIDATE_BUILD || !process.env.GHUMIOO_L52_FALLBACK_BUILD,
  "The rehearsal requires pinned local builds and the dedicated L5.2 database.",
);

test("rehearses cross-runtime Tours revocation and rolls back to the accepted build on the same database", async ({ browser }) => {
  test.setTimeout(120_000);
  const target = isolatedTestDatabase(process.env.TEST_MIGRATION_DATABASE_URL);
  expect(target.host + target.pathname).toBe("127.0.0.1:55432/ghumioo_l52_test");
  const fallbackDirectory = await realpath(process.env.GHUMIOO_L52_FALLBACK ?? "");
  const evidence = await realpath(process.env.GHUMIOO_L52_EVIDENCE ?? "");
  const builds = {
    candidate: (await readFile(".next/BUILD_ID", "utf8")).trim(),
    fallback: (await readFile(resolve(fallbackDirectory, ".next/BUILD_ID"), "utf8")).trim(),
  };
  expect(builds).toEqual({
    candidate: process.env.GHUMIOO_L52_CANDIDATE_BUILD,
    fallback: process.env.GHUMIOO_L52_FALLBACK_BUILD,
  });
  expect(builds.candidate).not.toBe(builds.fallback);

  const admin = new Pool({ connectionString: target.href, max: 3 });
  let app: Foundation | undefined;
  let fallback: Awaited<ReturnType<typeof startFallback>> | undefined;
  let appOpen = false;
  const runtimes: ReturnType<typeof startRuntime>[] = [];
  const contexts: BrowserContext[] = [];
  try {
    const candidate = await startFoundation(3295, true);
    app = candidate;
    appOpen = true;
    const [owner, ownerA, ownerB, outsider] = await Promise.all([
      traveller(candidate), traveller(candidate), traveller(candidate), traveller(candidate),
    ]);
    const { rows: [anchor] } = await admin.query<{ revision: number }>(
      `SELECT revision FROM geographic_place WHERE place_key='kathmandu' AND verification_status='verified'
       AND verified_at IS NOT NULL AND retired_at IS NULL AND NOT is_broad_centroid
       AND provenance <> 'reviewed-synthetic-fixture'`,
    );
    expect(anchor?.revision).toBeGreaterThan(0);
    const a = startRuntime(candidate, "a");
    const b = startRuntime(candidate, "b");
    runtimes.push(a, b);
    expect(a.pid).toBeTruthy();
    expect(b.pid).toBeTruthy();
    expect(a.pid).not.toBe(b.pid);

    const approved: PilotProfile = { ...syntheticPilotProfile([owner.id, ownerA.id, ownerB.id], Date.now(), anchor!.revision),
      id: "synthetic-l52", state: "approved" };
    const revoked = { ...approved, state: "revoked" } satisfies PilotProfile;
    const configure = (runtime: typeof a, profile: PilotProfile) =>
      runtime.call({ operation: "profile", profile, travellerId: owner.id });
    expect(await configure(a, approved)).toMatchObject({ value: { pid: a.pid, pilot: approved.id, ...closedDownstream } });
    expect(await configure(b, approved)).toMatchObject({ value: { pid: b.pid, pilot: approved.id, ...closedDownstream } });
    console.log("Pinned builds and independent runtime PIDs", { ...builds, a: a.pid, b: b.pid });

    const initial = await prepareDraft(a, owner.cookie);
    const openDraft = await prepareDraft(a, owner.cookie);
    const draftA = await prepareDraft(a, ownerA.cookie);
    const draftB = await prepareDraft(b, ownerB.cookie);
    const closedDraft = await prepareDraft(a, owner.cookie);
    const ids = [initial.id, openDraft.id, draftA.id, draftB.id, closedDraft.id];

    await expect(a.call({ operation: "submit", cookie: owner.cookie, ...initial })).resolves.toEqual({ value: initial.id });
    const base = initial.revision;
    await expect(a.call({ operation: "replace", cookie: owner.cookie, id: initial.id,
      change: { intent: "start", base } })).resolves.toEqual({ value: null });
    const { rows: [cursor] } = await admin.query<{ revision: number }>(
      "SELECT draft_revision AS revision FROM travel_request_replacement WHERE request_id=$1", [initial.id]);
    const saved = await a.call({ operation: "save-replacement", cookie: owner.cookie, id: initial.id,
      revision: cursor!.revision, base, draft: { ...draft, notes: replacementNotes } });
    const replacementRevision = cursor!.revision + 1;
    expect(saved).toEqual({ value: { revision: replacementRevision } });
    const openReplacement = { operation: "replace", cookie: owner.cookie, id: initial.id,
      change: { intent: "submit", base, draft: replacementRevision }, consent: hostedToursSharingConsent } as const;
    const openInquiry = { operation: "submit", cookie: owner.cookie, ...openDraft } as const;
    expect(await a.call({ operation: "read", cookie: owner.cookie, id: initial.id }))
      .toMatchObject({ value: { status: "submitted", revision: base, replacementRevision, canReplace: true } });
    expect(await a.call({ operation: "read", cookie: owner.cookie, id: openDraft.id }))
      .toMatchObject({ value: { status: "draft", hostedPilot: true } });
    const beforeClosure = await snapshot(admin, [initial.id]);
    expect(beforeClosure.consents).toEqual([expect.objectContaining({
      revision: base, policy_version: packageOpportunityPolicy, withdrawn_at: null,
    })]);

    // Both transactions reach audit INSERT after their request and consent writes. The observer holds
    // a compatible table lock for reads, leaving their writes uncommitted until revocation is delivered.
    const beforeRace = await snapshot(admin, [draftA.id, draftB.id]);
    const blocker = await admin.connect();
    let overlapping: ReturnType<typeof a.call>[] = [];
    try {
      await blocker.query("BEGIN");
      await blocker.query("LOCK TABLE audit_event IN SHARE MODE");
      overlapping = [
        a.call({ operation: "submit", cookie: ownerA.cookie, ...draftA }),
        b.call({ operation: "submit", cookie: ownerB.cookie, ...draftB }),
      ];
      await expect.poll(async () => (await admin.query(
        `SELECT a.application_name FROM pg_locks l JOIN pg_stat_activity a ON a.pid=l.pid
         WHERE l.relation='audit_event'::regclass AND l.mode='RowExclusiveLock' AND NOT l.granted
         AND a.datname=current_database() AND a.application_name IN ('ghumioo-l52-a','ghumioo-l52-b')
         ORDER BY a.application_name`,
      )).rows.map(row => row.application_name), { timeout: 3_000, intervals: [25, 50, 100] })
        .toEqual(["ghumioo-l52-a", "ghumioo-l52-b"]);
      expect(await snapshot(admin, [draftA.id, draftB.id])).toEqual(beforeRace);
      expect(await configure(a, revoked)).toMatchObject({ value: { pilot: null, ...closedDownstream } });
      expect(await b.call({ operation: "inspect", travellerId: owner.id }))
        .toMatchObject({ value: { pilot: approved.id, ...closedDownstream } });
      console.log("Both transactions waiting on audit INSERT when only runtime A received revocation");
    } finally {
      await blocker.query("ROLLBACK");
      blocker.release();
    }
    expect(await Promise.all(overlapping)).toEqual([{ code: "forbidden" }, { value: draftB.id }]);
    const afterRace = await snapshot(admin, [draftA.id, draftB.id]);
    expect(afterRace.requests).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: draftA.id, status: "draft", revision: draftA.revision }),
      expect.objectContaining({ id: draftB.id, status: "submitted", revision: draftB.revision }),
    ]));
    expect(afterRace.consents).toEqual([expect.objectContaining({ request_id: draftB.id, revision: draftB.revision, withdrawn_at: null })]);
    expect(afterRace.audits.filter((audit: { action: string }) =>
      ["travel_request.submitted", "opportunity_consent.granted"].includes(audit.action))).toEqual([
      expect.objectContaining({ resource_id: draftB.id, action: "opportunity_consent.granted" }),
      expect.objectContaining({ resource_id: draftB.id, action: "travel_request.submitted" }),
    ]);

    expect(await a.call(openInquiry)).toEqual({ code: "forbidden" });
    expect(await a.call(openReplacement)).toEqual({ code: "missing" });
    expect((await snapshot(admin, [openDraft.id])).consents).toHaveLength(0);
    expect(await b.call(openInquiry)).toEqual({ value: openDraft.id });
    console.log("NO-GO for shared revocation. Runtime B admitted a new inquiry using the retained profile and pre-revocation session.");

    // Existing sessions still go through Better Auth and the live session row.
    await admin.query('UPDATE "session" SET "expiresAt"=clock_timestamp()-interval \'1 second\' WHERE "userId"=$1', [ownerA.id]);
    expect(await b.call({ operation: "submit", cookie: ownerA.cookie, ...draftA })).toEqual({ code: "unauthenticated" });
    expect(await configure(b, revoked)).toMatchObject({ value: { pilot: null, ...closedDownstream } });
    expect(await b.call(openReplacement)).toEqual({ code: "missing" });
    expect(await b.call({ operation: "submit", cookie: owner.cookie, ...closedDraft })).toEqual({ code: "forbidden" });
    expect(await b.call({ operation: "submit", cookie: ownerB.cookie, ...draftB })).toEqual({ code: "forbidden" });
    expect(await b.call({ operation: "read", cookie: owner.cookie, id: initial.id }))
      .toMatchObject({ value: { status: "submitted", revision: base, canReplace: false } });
    expect(await configure(b, { ...approved, version: 2 })).toMatchObject({ value: { pilot: null, ...closedDownstream } });
    expect(await snapshot(admin, [initial.id])).toEqual(beforeClosure);
    const beforeRollback = await snapshot(admin, ids);

    const context = await browser.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 1 });
    const otherContext = await browser.newContext();
    contexts.push(context, otherContext);
    for (const [scope, actor] of [[context, owner], [otherContext, outsider]] as const) {
      const split = actor.cookie.indexOf("=");
      await scope.addCookies([{ url: candidate.baseURL, name: actor.cookie.slice(0, split), value: actor.cookie.slice(split + 1) }]);
    }
    const page = await context.newPage();
    const privacy = async () => {
      const blocked = await otherContext.request.get(candidate.baseURL + `/account/travel-requests/${initial.id}`);
      expect(blocked.status()).toBe(404);
      const html = await blocked.text();
      expect(html).not.toContain(originalNotes);
      expect(html).not.toContain(replacementNotes);
      expect(html).not.toContain("64,321");
    };

    await checkHistory(page, context, candidate.baseURL, initial.id, evidence, "candidate");
    await privacy();
    for (const runtime of runtimes.splice(0)) await runtime.close();
    await candidate.close();
    appOpen = false;

    fallback = await startFallback(candidate, fallbackDirectory);
    await checkHistory(page, context, candidate.baseURL, initial.id, evidence, "fallback");
    await privacy();
    await page.goto(candidate.baseURL + `/account/travel-requests/${closedDraft.id}/edit`);
    await expect(page.getByText("Request submission is currently closed.", { exact: false })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save draft", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /^(Submit pilot inquiry|Submit (and share )?quote request)$/ })).toHaveCount(0);
    expect(await snapshot(admin, ids)).toEqual(beforeRollback);
    for (const table of ["geographic_match_job", "supplier_opportunity", "supplier_quotation", "consumer_package_quotation", "anonymous_offer"]) {
      expect((await admin.query(`SELECT 1 FROM ${table} WHERE request_id=ANY($1::uuid[])`, [ids])).rowCount).toBe(0);
    }
    console.log("Both runtimes closed locally. The pinned fallback retained owner history, privacy, consent and audit integrity on the same schema.");
  } finally {
    for (const context of contexts) await context.close();
    for (const runtime of runtimes) await runtime.close();
    await fallback?.close();
    if (appOpen) await app?.close();
    await admin.end();
  }
});
