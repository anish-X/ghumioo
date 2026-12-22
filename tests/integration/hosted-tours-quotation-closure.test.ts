import { Pool, type PoolClient } from "pg";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SimulatedResendEmailAdapter } from "@/server/notifications/adapters/simulated-resend";
import { SimulatedSparrowSmsAdapter } from "@/server/notifications/adapters/simulated-sparrow-sms";
import { runNotificationWorkerPass } from "@/server/notifications/worker";
import { postgresInterruption } from "../support/postgres-interruption";

let app: Awaited<ReturnType<typeof import("../support/hosted-tours-issuance")["prepareHostedToursIssuance"]>>;
let ready = false;
let issuance: typeof import("@/server/opportunities/hosted-tours-issuance");
let offers: typeof import("@/server/quotations/hosted-tours-package");
let quotes: typeof import("@/server/quotations/package-quotations");
let database: typeof import("@/server/database/connection");

beforeEach(async () => {
  ready = false;
  // Better Auth caches its provider and pool per module. Each revocation case
  // needs an independent generation with its own live provider and pool.
  vi.resetModules();
  const support = await import("../support/hosted-tours-issuance");
  [issuance, offers, quotes, database] = await Promise.all([
    import("@/server/opportunities/hosted-tours-issuance"),
    import("@/server/quotations/hosted-tours-package"),
    import("@/server/quotations/package-quotations"),
    import("@/server/database/connection"),
  ]);
  app = await support.prepareHostedToursIssuance({ quotation: true });
  ready = true;
  await app.grant();
  await app.admin.query(`INSERT INTO hosted_tours_quotation_capability(generation,capability)
    VALUES($1,'authoring'),($1,'publication')`, [app.pilot.generation]);
  await app.admin.query(`INSERT INTO hosted_tours_quote_exception_grant(generation,operator_id,grant_id,auth_generation)
    SELECT $1,u.id,p.grant_id,u.decision_auth_generation FROM "user" u JOIN platform_administrator p ON p.user_id=u.id
    WHERE u.id=$2`, [app.pilot.generation,app.operator.id]);
  app.env.GHUMIOO_HOSTED_TOURS_QUOTATION_ENABLED = "true";
  app.env.GHUMIOO_HOSTED_TOURS_QUOTATION_PUBLICATION_ENABLED = "true";
});

afterEach(async () => {
  if (!ready) return;
  try {
    const { rows } = await app.admin.query(`
      SELECT (SELECT count(*)::int FROM marketplace_notice) AS notices,
        (SELECT count(*)::int FROM marketplace_notice_delivery) AS deliveries,
        (SELECT count(*)::int FROM supplier_notification_intent) AS intents,
        (SELECT count(*)::int FROM supplier_notification_job) AS jobs,
        (SELECT count(*)::int FROM supplier_opportunity_sms_reservation) AS reservations,
        (SELECT count(*)::int FROM supplier_notification_attempt) AS attempts,
        (SELECT count(*)::int FROM supplier_notification_sim_ledger) AS ledger,
        (SELECT count(*)::int FROM consumer_package_selection) AS choices,
        (SELECT count(*)::int FROM consumer_package_reconfirmation) AS reconfirmations,
        (SELECT count(*)::int FROM consumer_package_reconfirmation_response) AS responses,
        (SELECT count(*)::int FROM consumer_package_acceptance) AS acceptances`);
    expect(Object.values(rows[0])).toEqual(Array(11).fill(0));
    const adapters = { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() };
    const email = vi.spyOn(adapters.email, "dispatch");
    const sms = vi.spyOn(adapters.sms, "dispatch");
    await expect(runNotificationWorkerPass({ adapters, env: {
      ...app.env, GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION: "true", GHUMIOO_NOTIFICATION_PROVIDER: "simulated",
    } })).rejects.toThrow("tours_pilot_in_app_only");
    expect(email).not.toHaveBeenCalled();
    expect(sms).not.toHaveBeenCalled();
  } finally {
    try {
      await app.admin.query("SELECT public.revoke_hosted_tours_pilot_authority($1,$2)", [app.pilot.id, app.pilot.generation]);
    } finally {
      await app.close();
    }
  }
});

async function reviewed() {
  const request = await app.prepare();
  const { opportunityId } = await issuance.issueHostedToursOpportunity(app.operator.headers, { ...request, ...app.first });
  const keys = { opportunityId, organizationId: app.first.organizationId };
  await quotes.writePackageQuotation(app.recipient.headers, { ...keys, intent: "start" });
  const saved = (await quotes.readPackageQuotation(app.recipient.headers, keys.organizationId, opportunityId))!;
  const terms = {
    ...saved.draft!, total: "1200.01",
    services: saved.draft!.services.map(line => ({ ...line, availability: "conditional" })),
  };
  await quotes.writePackageQuotation(app.recipient.headers, { ...keys, intent: "review", editVersion: saved.editVersion, draft: terms });
  const { rows: [header] } = await app.admin.query<{ reference: string; edit: number }>(
    'SELECT public_reference AS reference,edit_version AS edit FROM consumer_package_quotation WHERE opportunity_id=$1', [opportunityId],
  );
  return { ...keys, ...request, ...header! };
}
type Quote = Awaited<ReturnType<typeof reviewed>>;
const submit = (q: Quote) => quotes.writePackageQuotation(app.recipient.headers, {
  opportunityId: q.opportunityId, organizationId: q.organizationId, editVersion: q.edit, intent: "submit", complete: true,
});
const offer = (q: Quote) => Promise.resolve(offers.readHostedToursPackageOffer(app.traveller.headers, q.requestId, q.reference, "1"));
const supplierRead = (q: Quote) => Promise.resolve(quotes.readPackageQuotation(app.recipient.headers, q.organizationId, q.opportunityId));
const release = (q: Quote) => offers.hostedToursPackageExceptions(app.operator.headers, { command: "release", reference: q.reference, version: 1 });
const deny = (work: Promise<unknown>) => expect(work).rejects.toMatchObject({ code: "missing" });

async function hold(q: Quote) {
  app.env.GHUMIOO_HOSTED_TOURS_QUOTATION_PUBLICATION_ENABLED = "false";
  try { await submit(q); } finally { app.env.GHUMIOO_HOSTED_TOURS_QUOTATION_PUBLICATION_ENABLED = "true"; }
}

async function persisted(q: Quote) {
  const { rows: [state] } = await app.admin.query(`SELECT
    (SELECT to_jsonb(h) FROM consumer_package_quotation h WHERE h.opportunity_id=$1) AS header,
    ARRAY(SELECT to_jsonb(v) FROM consumer_package_quotation_version v WHERE v.opportunity_id=$1 ORDER BY version) AS versions,
    ARRAY(SELECT to_jsonb(e) FROM consumer_package_publication_event e WHERE e.opportunity_id=$1 ORDER BY version,sequence) AS events,
    ARRAY(SELECT action FROM audit_event WHERE resource_type='hosted_tours_package_quotation' AND resource_id=$1::text
      AND action IN ('hosted_tours_package_quotation.submitted','hosted_tours_package_quotation.release') ORDER BY action) AS audits`,
  [q.opportunityId]);
  return state;
}

async function backend(client: PoolClient) {
  return (await client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
}

async function waitForBlock(blocker: number) {
  let blocked: number | undefined;
  await expect.poll(async () => {
    const { rows: [row] } = await app.admin.query<{ pid: number }>(
      "SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))", [blocker],
    );
    blocked = row?.pid;
    return blocked;
  }, { timeout: 2500 }).toBeTypeOf("number");
  return blocked!;
}

const settle = (work: Promise<unknown>) => work.then(
  value => ({ status: "fulfilled" as const, value }),
  reason => ({ status: "rejected" as const, reason }),
);

async function headerBarrier(
  q: Quote, work: () => Promise<unknown>, releaseBarrier: (pending: ReturnType<typeof settle>) => Promise<unknown>,
) {
  const locker = await app.admin.connect();
  let pending: ReturnType<typeof settle> | undefined;
  try {
    await locker.query("BEGIN");
    await locker.query("SELECT 1 FROM consumer_package_quotation WHERE opportunity_id=$1 FOR UPDATE", [q.opportunityId]);
    const pid = await backend(locker);
    pending = settle(work());
    await waitForBlock(pid);
    await releaseBarrier(pending);
    await locker.query("COMMIT");
    return await pending;
  } finally {
    await locker.query("ROLLBACK");
    locker.release();
    await pending;
  }
}

async function shortReview(q: Quote) {
  const { rows: [header] } = await app.admin.query<{ deadline: Date; edit: number }>(
    `UPDATE consumer_package_quotation SET review_expires_at=clock_timestamp()+interval '3 seconds',edit_version=edit_version+1
      WHERE opportunity_id=$1 RETURNING review_expires_at AS deadline,edit_version AS edit`, [q.opportunityId],
  );
  return { ...q, ...header! };
}

async function crossDeadline(deadline: Date) {
  const expired = async () => (await app.admin.query<{ expired: boolean }>(
    "SELECT clock_timestamp() >= $1::timestamptz AS expired", [deadline],
  )).rows[0]!.expired;
  expect(await expired()).toBe(false);
  await expect.poll(expired, { timeout: 3550 }).toBe(true);
}

test("a hosted review expiring while submission waits prevents any version, projection or submission audit", async () => {
  const q = await shortReview(await reviewed());
  const before = await persisted(q);
  const outcome = await headerBarrier(q, () => submit(q), () => crossDeadline(q.deadline));
  expect(outcome).toMatchObject({ status: "rejected", reason: { code: "conflict" } });
  expect(await persisted(q)).toEqual(before);
  await deny(offer(q));
});

test("a published exact version expiring while the owner waits remains immutable and inaccessible", async () => {
  const q = await shortReview(await reviewed());
  await submit(q);
  expect((await offer(q))?.version).toBe(1);
  const before = await persisted(q);
  expect(before.versions).toHaveLength(1);
  expect(before.events).toMatchObject([{ version: 1, state: "published" }]);
  const outcome = await headerBarrier(q, () => offer(q), () => crossDeadline(q.deadline));
  expect(outcome).toMatchObject({ status: "rejected", reason: { code: "missing" } });
  await submit(q);
  await deny(offer(q));
  expect(await persisted(q)).toEqual(before);
});

test("a held version expiring while exception release waits stays private and unchanged", async () => {
  const q = await shortReview(await reviewed());
  await hold(q);
  const before = await persisted(q);
  expect(before.events).toMatchObject([{ state: "held", projection: null }]);
  const outcome = await headerBarrier(q, () => release(q), () => crossDeadline(q.deadline));
  expect(outcome).toMatchObject({ status: "rejected", reason: { code: "missing" } });
  await deny(offer(q));
  expect(await persisted(q)).toEqual(before);
});

test("a hosted quotation lock timeout leaves the draft replayable and checkout closed", async () => {
  const q = await reviewed();
  const before = await persisted(q);
  const outcome = await headerBarrier(q, () => submit(q), pending => pending);
  expect(outcome).toMatchObject({ status: "rejected", reason: { code: "55P03" } });
  expect(await persisted(q)).toEqual(before);
  await deny(offer(q));
  await submit(q);
  const after = await persisted(q);
  expect(after.versions).toMatchObject([{ version: 1, source_edit_version: q.edit }]);
  expect(after.events).toMatchObject([{ state: "published", version: 1 }]);
  expect(after.audits).toEqual(["hosted_tours_package_quotation.submitted"]);
  expect((await offer(q))?.version).toBe(1);

  const { readCheckout } = await import("@/server/checkout/orders");
  const { writeCustomerPackageDecision } = await import("@/server/quotations/package-acceptance");
  const exact = { requestId: q.requestId, revision: q.revision, reference: q.reference, version: 1 };
  await deny(readCheckout(app.traveller.headers, q.requestId));
  await deny(writeCustomerPackageDecision(app.traveller.headers, { ...exact, intent: "request_availability" }));
  await deny(writeCustomerPackageDecision(app.traveller.headers, { ...exact, intent: "accept", complete: true }));
  expect((await app.admin.query("SELECT 1 FROM consumer_checkout_order WHERE request_id=$1", [q.requestId])).rows).toEqual([]);
});

const revocations = {
  generation: (client: PoolClient) =>
    client.query("SELECT public.revoke_hosted_tours_pilot_authority($1,$2)", [app.pilot.id, app.pilot.generation]),
  issuance: (client: PoolClient) =>
    client.query("SELECT public.revoke_hosted_tours_issuance_grant($1,$2)", [app.pilot.generation, app.operator.id]),
  matching: (client: PoolClient) =>
    client.query("SELECT public.revoke_hosted_tours_matching_grant($1,$2)", [app.pilot.generation, app.operator.id]),
  authoring: (client: PoolClient) => client.query(
    "UPDATE hosted_tours_quotation_capability SET revoked_at=clock_timestamp() WHERE (generation,capability)=($1,'authoring')",
    [app.pilot.generation],
  ),
  publication: (client: PoolClient) => client.query(
    "UPDATE hosted_tours_quotation_capability SET revoked_at=clock_timestamp() WHERE (generation,capability)=($1,'publication')",
    [app.pilot.generation],
  ),
  exception: (client: PoolClient) => client.query(
    "UPDATE hosted_tours_quote_exception_grant SET revoked_at=clock_timestamp() WHERE (generation,operator_id)=($1,$2)",
    [app.pilot.generation, app.operator.id],
  ),
};
type Revocation = keyof typeof revocations;

async function raceRevocation(kind: Revocation, order: "revoke-first" | "write-first", write: () => Promise<unknown>) {
  const locker = await app.admin.connect();
  let pending: ReturnType<typeof settle> | undefined;
  let revoking: ReturnType<typeof settle> | undefined;
  try {
    await locker.query("BEGIN");
    const pid = await backend(locker);
    if (order === "revoke-first") {
      await revocations[kind](locker);
      pending = settle(write());
      await waitForBlock(pid);
    } else {
      await locker.query("LOCK TABLE audit_event IN SHARE MODE");
      pending = settle(write());
      const writing = await waitForBlock(pid);
      const revoker = await app.admin.connect();
      revoking = settle(revocations[kind](revoker).finally(() => revoker.release()));
      await waitForBlock(writing);
    }
    await locker.query("COMMIT");
    const result = await pending;
    if (revoking) expect(await revoking).toMatchObject({ status: "fulfilled" });
    return result;
  } finally {
    await locker.query("ROLLBACK");
    locker.release();
    await Promise.allSettled([pending, revoking]);
  }
}

const publicationRaces = (["generation", "issuance", "matching", "authoring", "publication"] as const)
  .flatMap(kind => (["revoke-first", "write-first"] as const).map(order => ({ kind, order })));

test.each(publicationRaces)("$kind revocation and exact publication serialize when $order", async ({ kind, order }) => {
  const existing = await reviewed();
  await submit(existing);
  expect((await offer(existing))?.version).toBe(1);
  const prior = await persisted(existing);
  const next = await reviewed();
  const before = await persisted(next);
  const result = await raceRevocation(kind, order, () => submit(next));
  if (order === "revoke-first" && kind !== "publication") {
    expect(result).toMatchObject({ status: "rejected", reason: { code: "missing" } });
    expect(await persisted(next)).toEqual(before);
  } else {
    expect(result.status).toBe("fulfilled");
    const state = await persisted(next);
    expect(state.versions).toMatchObject([{ version: 1, source_edit_version: next.edit }]);
    expect(state.events).toMatchObject([{ version: 1, state: order === "write-first" ? "published" : "held" }]);
    if (order === "revoke-first") expect(state.events[0].projection).toBeNull();
    expect(state.audits).toEqual(["hosted_tours_package_quotation.submitted"]);
  }

  await deny(offer(existing));
  await deny(offer(next));
  if (kind === "publication") {
    expect((await supplierRead(existing))?.versions).toMatchObject([{ version: 1, published: false }]);
    const saved = await persisted(next);
    await submit(next);
    expect(await persisted(next)).toEqual(saved);
  } else {
    await deny(supplierRead(existing));
    await deny(submit(next));
  }
  expect(await persisted(existing)).toEqual(prior);
});

test.each(["revoke-first", "write-first"] as const)("exception grant and held version release serialize when %s", async order => {
  const q = await reviewed();
  await hold(q);
  const before = await persisted(q);
  expect(before.events).toMatchObject([{ state: "held", projection: null }]);
  const result = await raceRevocation("exception", order, () => release(q));
  if (order === "revoke-first") {
    expect(result).toMatchObject({ status: "rejected", reason: { code: "missing" } });
    expect(await persisted(q)).toEqual(before);
    await deny(offer(q));
  } else {
    expect(result.status).toBe("fulfilled");
    const state = await persisted(q);
    expect(state.versions).toEqual(before.versions);
    expect(state.events).toMatchObject([{ sequence: 1, state: "held" }, { sequence: 2, state: "released" }]);
    expect(state.audits).toEqual(["hosted_tours_package_quotation.release", "hosted_tours_package_quotation.submitted"]);
    expect((await offer(q))?.version).toBe(1);
  }
  const next = await reviewed();
  await hold(next);
  await deny(release(next));
  await deny(offer(next));
});

test.each(["submit", "release"] as const)("projection persistence failure during %s is atomic and retryable", async operation => {
  const q = await reviewed();
  if (operation === "release") await hold(q);
  const before = await persisted(q);
  const write = () => operation === "submit" ? submit(q) : release(q);
  await app.admin.query(`CREATE FUNCTION l512_reject_projection() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.projection IS NOT NULL THEN
        RAISE EXCEPTION 'synthetic projection persistence failure' USING ERRCODE='23514';
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER l512_reject_projection BEFORE INSERT ON consumer_package_publication_event
      FOR EACH ROW EXECUTE FUNCTION l512_reject_projection()`);
  try {
    await expect(write()).rejects.toMatchObject({ code: "23514", message: "synthetic projection persistence failure" });
    expect(await persisted(q)).toEqual(before);
    await deny(offer(q));
  } finally {
    await app.admin.query("DROP TRIGGER l512_reject_projection ON consumer_package_publication_event; DROP FUNCTION l512_reject_projection()");
  }
  await write();
  const after = await persisted(q);
  expect(after.versions).toHaveLength(1);
  expect(after.events.map((event: { state: string }) => event.state))
    .toEqual(operation === "submit" ? ["published"] : ["held", "released"]);
  expect(after.audits).toEqual(operation === "submit"
    ? ["hosted_tours_package_quotation.submitted"]
    : ["hosted_tours_package_quotation.release", "hosted_tours_package_quotation.submitted"]);
  expect((await offer(q))?.version).toBe(1);
});

test.each(["dropped COMMIT request", "lost COMMIT acknowledgement"] as const)("%s is resolved by persisted state and exact replay", async fault => {
  const q = await reviewed();
  const before = await persisted(q);
  const proxy = await postgresInterruption(process.env.TEST_DATABASE_URL ?? app.runtime.options.connectionString, { hostedQuotationRehearsal: true });
  const pool = new Pool({ connectionString: proxy.url, connectionTimeoutMillis: 5000 });
  const state = globalThis as typeof globalThis & { ghumiooDatabasePool?: Pool };
  const committed = fault === "lost COMMIT acknowledgement";
  state.ghumiooDatabasePool = pool;
  try {
    proxy.arm(committed ? "write_hosted_tours_package_quotation" : "COMMIT", committed ? "commit" : "query");
    await expect(submit(q)).rejects.toBeInstanceOf(database.UnknownCommitOutcomeError);
    expect(proxy.interruptions).toBe(1);
    const interrupted = await persisted(q);
    if (committed) {
      expect(interrupted.versions).toMatchObject([{ version: 1, source_edit_version: q.edit }]);
      expect(interrupted.events).toMatchObject([{ state: "published", version: 1 }]);
      expect(interrupted.audits).toEqual(["hosted_tours_package_quotation.submitted"]);
      expect((await offer(q))?.version).toBe(1);
    } else {
      expect(interrupted).toEqual(before);
      await deny(offer(q));
    }
    await submit(q);
    const recovered = await persisted(q);
    if (committed) expect(recovered).toEqual(interrupted);
    expect(recovered.versions).toMatchObject([{ version: 1, source_edit_version: q.edit }]);
    expect(recovered.events).toMatchObject([{ state: "published", version: 1 }]);
    expect(recovered.audits).toEqual(["hosted_tours_package_quotation.submitted"]);
    expect((await offer(q))?.version).toBe(1);
  } finally {
    state.ghumiooDatabasePool = app.runtime;
    await pool.end();
    await proxy.close();
  }
});
