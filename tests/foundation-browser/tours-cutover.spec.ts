import { expect, test, devices } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { Pool } from "pg";
import { hostedToursSharingConsent, packageOpportunityPolicy } from "@/features/opportunities/contract";
import { blankDraft, blankService } from "@/features/travel-requests/draft";
import { startFoundation } from "../support/foundation";
import { fixtureUserId } from "../support/opportunities";
import { syntheticPilotProfile } from "../support/hosted-tours-pilot";
import { isolatedTestDatabase } from "../support/test-database";
import { closedRuntimeEnv, cutoverRuntime, startCutoverServer, type Version } from "../support/tours-cutover";

test.skip(!process.env.GHUMIOO_L55_EVIDENCE, "L5.5 uses pinned isolated artifacts.");

const draft = {
  ...blankDraft(), destination: { known: "pokhara", custom: "" }, startingLocation: { known: "kathmandu", custom: "" },
  duration: 2, notes: "Synthetic L5.5 private history", budgetMinor: 739_000, step: 3,
  services: [{ ...blankService("tours-experiences"), matchingLocation: { known: "pokhara", custom: "" } }],
};

function snapshot(admin: Pool, ids: string[], generation: number) {
  return admin.query(
    `SELECT ARRAY(SELECT to_jsonb(q) FROM travel_request q WHERE id=ANY($1::uuid[]) ORDER BY id) AS requests,
      ARRAY(SELECT to_jsonb(r) FROM travel_request_revision r WHERE request_id=ANY($1::uuid[]) ORDER BY request_id,revision) AS revisions,
      ARRAY(SELECT to_jsonb(s) FROM travel_request_service s WHERE request_id=ANY($1::uuid[]) ORDER BY request_id,revision,position) AS services,
      ARRAY(SELECT to_jsonb(c) FROM travel_opportunity_consent c WHERE request_id=ANY($1::uuid[]) ORDER BY request_id,revision) AS consents,
      ARRAY(SELECT to_jsonb(d) FROM travel_request_replacement d WHERE request_id=ANY($1::uuid[]) ORDER BY request_id) AS pending,
      ARRAY(SELECT to_jsonb(a) FROM audit_event a WHERE resource_id=ANY($1::text[]) ORDER BY id) AS audit,
      (SELECT to_jsonb(p) FROM hosted_tours_pilot_authority p WHERE generation=$2) AS authority`, [ids,generation],
  ).then(r => r.rows[0]);
}

const blocked = { matching: false, opportunities: false, anonymousOffers: false, publication: false, notifications: false };

test("L5.5 admits across independent current runtimes, excludes incompatible versions and restarts closed", async ({ browser }, info) => {
  test.setTimeout(120_000);
  const target = isolatedTestDatabase(process.env.TEST_MIGRATION_DATABASE_URL);
  expect(target.host + target.pathname).toBe("127.0.0.1:55432/ghumioo_l55_cutover_test");
  const app = await startFoundation(3299, true, true);
  const admin = new Pool({ connectionString: target.href });
  const env = closedRuntimeEnv({ ...process.env, ...app.env, NODE_ENV: "production" });
  const runtimes: Awaited<ReturnType<typeof cutoverRuntime>>[] = [];
  let appOpen = true;
  let server: Awaited<ReturnType<typeof startCutoverServer>> | undefined;
  const context = await browser.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 1, reducedMotion: "reduce" });
  let active: { id: string; generation: number } | undefined;

  async function launch(version: Version, label: string) {
    const runtime = await cutoverRuntime(version, label, env);
    runtimes.push(runtime);
    return runtime;
  }
  try {
    const [owner, other] = await Promise.all([app.provision(), app.provision()]);
    const ownerId = await fixtureUserId(app.admin, owner.email);
    const cookie = owner.session.get("cookie")!;
    const { rows: [scope] } = await admin.query<{ revision: number; generation: number }>(
      `SELECT revision, (SELECT COALESCE(max(generation),0)+1 FROM hosted_tours_pilot_authority) AS generation
       FROM geographic_place WHERE place_key='kathmandu' AND retired_at IS NULL AND verified_at IS NOT NULL
         AND provenance<>'reviewed-synthetic-fixture'`,
    );
    const profile = { ...syntheticPilotProfile([ownerId], Date.now(), scope!.revision,scope!.generation), id: "synthetic-l55" };
    const a = await launch("current","serving-a");
    const b = await launch("current","serving-b");
    const old = await launch("prior","prior-negative");
    const configure = (r: typeof a) => r.call("profile",{ profile,travellerId:ownerId });
    const approval = await configure(a);
    expect(approval).toMatchObject({ value: { pilot: profile.id, ...blocked } });
    expect(await configure(b)).toMatchObject({ value: { pilot: profile.id, ...blocked } });
    expect(await configure(old)).toMatchObject({ value: { pilot: profile.id, ...blocked } });
    await admin.query("SELECT public.provision_hosted_tours_pilot_authority($1,$2,$3)",
      [profile.id,profile.generation,(approval.value as { fingerprint: string }).fingerprint]);
    active = profile;

    async function create() {
      const reply = await a.call("draft",{ cookie,draft });
      expect(reply).toEqual({ value: { id: expect.any(String), revision: 2 } });
      return reply.value as { id: string; revision: number };
    }
    const main = await create();
    const negative = await create();
    const pending = await create();
    const origin = app.baseURL;
    const split = cookie.indexOf("=");
    await context.addCookies([{url:origin,name:cookie.slice(0,split),value:cookie.slice(split+1)}]);
    // Keep an actual local-mode form open across the application shutdown. The
    // synthetic hosted profile is confined to the separately pinned service processes.
    const stale = await context.newPage();
    await stale.goto(`${origin}/account/travel-requests/${pending.id}/edit`);
    const staleSubmit = stale.getByRole("button",{name:"Submit quote request",exact:true});
    await expect(staleSubmit).toBeVisible();
    const submit = (r: typeof a, request: typeof main) => r.call("submit",{ cookie,...request,consent:hostedToursSharingConsent });
    const replacement = (r: typeof a, id: string, change: object) => r.call("replace",{cookie,id,change,consent:hostedToursSharingConsent});
    const withdraw = (r: typeof a,id:string,revision:number) => r.call("withdraw",{cookie,input:{id,revision,policy:packageOpportunityPolicy,decision:"withdraw"}});
    expect(await submit(a,main)).toEqual({ value: main.id });
    expect(await replacement(b,main.id,{intent:"start",base:main.revision})).toEqual({ value:null });
    const firstReplacement = (await b.call("replacement",{cookie,id:main.id})).value as { revision:number };
    expect(await replacement(b,main.id,{intent:"submit",base:main.revision,draft:firstReplacement.revision,baseSharingWithdrawn:false}))
      .toEqual({value:null});
    const base = firstReplacement.revision;
    expect(await replacement(a,main.id,{intent:"start",base})).toEqual({value:null});
    const next = (await b.call("replacement",{cookie,id:main.id})).value as {revision:number};
    expect(await withdraw(a,main.id,base)).toEqual({value:null});
    expect(await replacement(b,main.id,{intent:"submit",base,draft:next.revision,baseSharingWithdrawn:false})).toEqual({code:"conflict"});

    // Bounded negative control: the accepted older binary lacks the new confirmation check.
    expect(await submit(a,negative)).toEqual({value:negative.id});
    expect(await replacement(old,negative.id,{intent:"start",base:negative.revision})).toEqual({value:null});
    const oldDraft = (await old.call("replacement",{cookie,id:negative.id})).value as {revision:number};
    expect(await withdraw(a,negative.id,negative.revision)).toEqual({value:null});
    expect(await replacement(old,negative.id,{intent:"submit",base:negative.revision,draft:oldDraft.revision})).toEqual({value:null});
    console.log("Negative control: L5.3 submitted a stale replacement after the base consent was withdrawn.");
    expect(await withdraw(a,negative.id,oldDraft.revision)).toEqual({value:null});

    await admin.query("SELECT public.revoke_hosted_tours_pilot_authority($1,$2)",[profile.id,profile.generation]);
    for (const r of [a,b]) {
      expect(await submit(r,pending)).toEqual({code:"forbidden"});
      expect(await replacement(r,main.id,{intent:"submit",base,draft:next.revision,baseSharingWithdrawn:true})).toEqual({code:"forbidden"});
    }
    expect(await submit(old,pending)).toEqual({code:"forbidden"});
    expect(await replacement(old,main.id,{intent:"submit",base,draft:next.revision})).toEqual({code:"forbidden"});
    await old.stop();
    const ids = [main.id,negative.id,pending.id];
    const closed = await snapshot(admin,ids,profile.generation);
    expect(closed.authority.state).toBe("revoked");
    expect(closed.pending).toHaveLength(1);
    expect(closed.consents.filter((c: {withdrawn_at:string|null}) => c.withdrawn_at)).toHaveLength(3);
    await a.stop();
    await b.stop();

    // Launch the older binary with its local and hosted processing switches closed.
    // The fixture demonstrates capability exclusion as a runtime lifecycle procedure.
    for (const version of ["prior","fallback"] as const) {
      const restricted = await launch(version,`${version}-restricted`);
      expect(await restricted.call("inspect")).toMatchObject({value:blocked});
      expect(await submit(restricted,pending)).toEqual({code:"forbidden"});
      expect(await replacement(restricted,main.id,{intent:"submit",base,draft:next.revision})).toEqual({code:"missing"});
      expect(await restricted.call("match")).toEqual({value:false});
      expect(await restricted.call("legacy-claim")).toEqual({value:false});
      expect(await restricted.call("claim")).toEqual({code:"disabled"});
      expect(await restricted.call("read",{cookie,id:main.id})).toMatchObject({value:{status:"submitted",revision:base}});
      await restricted.stop();
    }

    const detail = origin + "/account/travel-requests/" + main.id;
    const page = await context.newPage();
    await page.goto(detail);
    await expect(page.getByText("Consent was withdrawn for this revision.")).toBeVisible();
    await app.close();
    appOpen = false;
    server = await startCutoverServer("current",origin,env);
    await staleSubmit.tap();
    await expect(stale.getByText("Request submission is currently closed.",{exact:false})).toBeVisible();
    expect(await snapshot(admin,ids,profile.generation)).toEqual(closed);
    await stale.reload();
    await expect(staleSubmit).toHaveCount(0);
    await stale.close();
    await server.stop();
    server = undefined;
    for (const version of ["prior","fallback","current"] as const) {
      server = await startCutoverServer(version,origin,env);
      // Force a full document navigation to prevent a previously hydrated page from masking the artifact.
      await page.goto(detail);
      await expect(page.getByRole("heading",{name:"Request submitted"})).toBeVisible();
      await expect(page.getByText(draft.notes,{exact:true})).toBeVisible();
      await expect(page.getByRole("link",{name:/Compare.*quotations/})).toHaveCount(0);
      const unauthorized = await fetch(detail,{headers:other.session,redirect:"manual"});
      expect(unauthorized.status).toBe(404);
      expect(await unauthorized.text()).not.toContain(draft.notes);
      expect((await context.request.get(detail + "/revision")).status()).toBe(404);
      expect((await context.request.get(detail + "/package-quotations")).status()).toBe(404);
      for (const viewport of [{width:1440,height:900},{width:768,height:1024},{width:390,height:844}]) {
        await page.setViewportSize(viewport);
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        const audit = await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"]).analyze();
        expect(audit.violations.map(({id}) => id)).toEqual([]);
        await page.screenshot({path:info.outputPath(`${version}-history-${viewport.width}.png`),fullPage:true});
      }
      if (version === "current") await expect(page.getByText("Consent was withdrawn for this revision.")).toBeVisible();
      expect(await snapshot(admin,ids,profile.generation)).toEqual(closed);
      await server.stop();
      server = undefined;
    }
    const fresh = await launch("current","restarted-stale-profile");
    expect(await configure(fresh)).toMatchObject({value:{pilot:profile.id,...blocked}});
    expect(await submit(fresh,pending)).toEqual({code:"forbidden"});
    expect(await replacement(fresh,main.id,{intent:"submit",base,draft:next.revision,baseSharingWithdrawn:true})).toEqual({code:"forbidden"});
    expect(await fresh.call("consent",{cookie,id:main.id})).toMatchObject({value:{revision:base,status:"withdrawn"}});
    expect(await snapshot(admin,ids,profile.generation)).toEqual(closed);
    for (const table of ["geographic_match_job","supplier_opportunity","consumer_package_quotation","supplier_quotation","anonymous_offer"]) {
      expect((await admin.query(`SELECT 1 FROM ${table} WHERE request_id=ANY($1::uuid[])`,[ids])).rowCount).toBe(0);
    }
    console.log("Revocation and withdrawal remained effective after both rollback and current restart.");
  } finally {
    for (const r of runtimes) await r.stop();
    await server?.stop();
    await context.close();
    if (active) await admin.query("SELECT public.revoke_hosted_tours_pilot_authority($1,$2)",[active.id,active.generation]);
    if (appOpen) await app.close();
    await admin.end();
  }
});
