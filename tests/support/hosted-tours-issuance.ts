import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { hostedToursSharingConsent } from "@/features/opportunities/contract";
import { blankDraft, blankService } from "@/features/travel-requests/draft";
import { hashPassword } from "@/server/auth/password";
import { authentication } from "@/server/auth/provider";
import { readFoundationConfig } from "@/server/database/environment-config";
import { admitHostedToursMatch } from "@/server/geographic-matching/hosted-tours-matching";
import { runGeographicMatch } from "@/server/geographic-matching/matcher";
import { materializeHostedToursPackageScope } from "@/server/opportunities/hosted-tours-package-scope";
import { readHostedToursPilot } from "@/server/travel-requests/hosted-tours-pilot";
import { createTravelRequest, saveTravelRequest, transitionTravelRequest } from "@/server/travel-requests/requests";
import { originPoint } from "./geographic-fixtures";
import { syntheticHostedToursEnv, syntheticPilotProfile } from "./hosted-tours-pilot";
import { seedOperatorTotpAssurance } from "./operator-totp-fixture";
import { approveFixtureSupplier } from "./opportunities";
import { isolatedTestDatabase } from "./test-database";

function rehearsalUrl(value: string | undefined, quotation: boolean, response: boolean) {
  const url = new URL(value ?? "");
  if (((quotation || response) && /^\/ghumioo_l513_(rehearsal|browser|upgrade)(_final)?$/.test(url.pathname)) ||
      (quotation && /^\/ghumioo_l512_(rehearsal|browser)(?:_[a-z]+)?$/.test(url.pathname)) ||
      /^\/ghumioo_l511_issuance_(rehearsal|browser)(?:_[a-z]+)?$/.test(url.pathname)) {
    const isolated = new URL(url);
    isolated.pathname += "_test";
    isolatedTestDatabase(isolated.href);
    return url;
  }
  return isolatedTestDatabase(value);
}

export const privateNote = "Synthetic private traveller narrative 586120";
export const privatePickup = "Synthetic private address 931902";
export const draft = {
  ...blankDraft(), destination: { known: "pokhara", custom: "" }, startingLocation: { known: "kathmandu", custom: "" },
  duration: 3, adults: 2, budgetMinor: 689_531, notes: privateNote, pickup: privatePickup,
  services: [
    { ...blankService("tours-experiences"), quantity: 2, matchingLocation: { known: "pokhara", custom: "" } },
    { ...blankService("transport"), matchingLocation: { known: "kathmandu", custom: "" }, locations: [{ known: "pokhara", custom: "" }] },
  ], step: 3,
};

export async function prepareHostedToursIssuance({ quotation = false, response = false } = {}) {
  const ownerUrl = rehearsalUrl(process.env.TEST_MIGRATION_DATABASE_URL,quotation,response);
  const runtimeUrl = rehearsalUrl(process.env.TEST_DATABASE_URL,quotation,response);
  if (ownerUrl.host !== runtimeUrl.host || ownerUrl.pathname !== runtimeUrl.pathname ||
      ownerUrl.username === runtimeUrl.username || /demo|prod/i.test(ownerUrl.pathname)) throw Error("Use distinct disposable loopback roles.");
  const admin = new Pool({ connectionString: ownerUrl.href, max: 8 });
  const runtime = new Pool({ connectionString: runtimeUrl.href, max: 8 });
  const state = globalThis as typeof globalThis & { ghumiooDatabasePool?: Pool };
  if (state.ghumiooDatabasePool) throw Error("Use a clean process for the synthetic rehearsal.");
  state.ghumiooDatabasePool = runtime;
  const previous = process.env;
  const env: NodeJS.ProcessEnv = {
    ...syntheticHostedToursEnv, BETTER_AUTH_SECRET: randomBytes(40).toString("hex"),
    GHUMIOO_HOSTED_TOURS_PILOT_ENABLED: "true", GHUMIOO_HOSTED_TOURS_PACKAGE_SCOPE_ENABLED: "true",
    GHUMIOO_HOSTED_TOURS_CANDIDATE_MATCHING_ENABLED: "true", GHUMIOO_HOSTED_TOURS_OPPORTUNITY_ISSUANCE_ENABLED: "true",
    GHUMIOO_HOSTED_OPERATOR_TOTP: "true", OPERATOR_TOTP_KEYS: randomBytes(32).toString("hex"),
  };
  process.env = env;
  const origin = env.BETTER_AUTH_URL!;
  const close = async () => {
    process.env = previous;
    delete state.ghumiooDatabasePool;
    await Promise.all([admin.end(), runtime.end()]);
  };

  try {
    if (!ownerUrl.pathname.endsWith("_test")) {
      const { rows: [ledger] } = await admin.query(`SELECT count(*)::int AS total,max(name) AS tip,
        count(*) FILTER (WHERE name~'^04[12]_')::int AS fixture_count FROM ghumioo_migrations`);
      const tip = response || ownerUrl.pathname.startsWith("/ghumioo_l513_") ? "050_hosted_tours_traveller_quotation_response"
        : quotation ? "049_hosted_tours_package_quotation" : "048_hosted_tours_opportunity_issuance";
      if (ledger?.total !== Number(tip.slice(0,3)) - 2 || ledger.tip !== tip || ledger.fixture_count !== 0) {
        throw Error("Use the exact restricted ledger for the non-fixture rehearsal.");
      }
    }
    const password = randomBytes(18).toString("hex");
    const hash = await hashPassword(password);
    const auth = authentication()!;
    async function identity(suffix: string) {
      const id = randomUUID();
      const email = `synthetic-${id}@example.test`;
      const name = `L5.11 synthetic ${suffix}`;
      const phone = `+9779812${randomInt(100000,999999)}`;
      await admin.query(`INSERT INTO "user"(id,name,email,"emailVerified") VALUES($1,$2,$3,true)`, [id,name,email]);
      await admin.query(`INSERT INTO "account"(id,"accountId","providerId","userId",password,"updatedAt")
        VALUES($1,$2,'credential',$2,$3,clock_timestamp())`, [randomUUID(),id,hash]);
      await admin.query(`INSERT INTO user_contact(user_id,phone_e164,phone_country,phone_verified_at,phone_verification_generation,phone_provenance)
        VALUES($1,$2,'NP',clock_timestamp(),1,'fixture')`, [id,phone]);
      const login = await auth.api.signInEmail({ body: { email, password }, headers: new Headers({ Origin: origin }), asResponse: true });
      const cookie = login.headers.getSetCookie().find(value => value.includes("better-auth.session_token="))?.split(";")[0];
      if (!login.ok || !cookie) throw Error(`Synthetic Better Auth sign-in failed (${login.status}).`);
      const headers = new Headers({ Cookie: cookie, Origin: origin, Host: new URL(origin).host });
      const { rows: [session] } = await admin.query<{ id: string }>(`SELECT s.id FROM "session" s WHERE s."userId"=$1`, [id]);
      return { id, email, name, phone, headers, sessionId: session!.id };
    }

    const traveller = await identity("traveller");
    const operator = await identity("operator");
    const secondOperator = await identity("second operator");
    const reviewer = await identity("reviewer");
    const recipient = await identity("supplier A");
    const other = await identity("supplier B");
    const outsider = await identity("outsider");
    await admin.query("INSERT INTO platform_administrator(user_id) VALUES ($1),($2),($3)", [operator.id,secondOperator.id,reviewer.id]);
    await admin.query(`INSERT INTO geographic_location_operator(user_id,auth_generation)
      SELECT id,decision_auth_generation FROM "user" WHERE id=$1`, [reviewer.id]);
    const assurance = (age = 1) => seedOperatorTotpAssurance(
      { baseURL: "http://localhost", admin, env: { OPERATOR_TOTP_KEYS: env.OPERATOR_TOTP_KEYS } },
      operator.id, age, "https://ghumioo.com",
    );
    await assurance();
    await seedOperatorTotpAssurance({ baseURL: "http://localhost", admin, env: { OPERATOR_TOTP_KEYS: env.OPERATOR_TOTP_KEYS } },
      secondOperator.id, 1, "https://ghumioo.com");
    async function reference(key: string) {
      await admin.query(`UPDATE geographic_place SET verification_status='retired',retired_at=clock_timestamp()
        WHERE place_key=$1 AND verified_at IS NOT NULL AND retired_at IS NULL`, [key]);
      const { rows: [entry] } = await admin.query<{ revision: number }>(`INSERT INTO geographic_place(place_key,revision,locality,latitude,longitude,
        precision_metres,provenance,verification_status,accuracy_basis,verified_at,reviewed_by)
        SELECT $1,coalesce(max(revision),0)+1,'Synthetic reviewed locality',$2,$3,12,'operator-verified-nepal-reference',
          'verified','operator_field_verification',clock_timestamp(),$4 FROM geographic_place WHERE place_key=$1 RETURNING revision`,
      [key,originPoint.latitude,originPoint.longitude,reviewer.id]);
      return entry!.revision;
    }
    const anchorRevision = await reference("kathmandu");
    const branchKey = `l511-${randomUUID()}`;
    const branchReference = await reference(branchKey);

    async function organization(supplier: typeof recipient, label: string) {
      const profiles: Parameters<typeof approveFixtureSupplier>[3] = [
        { category: "tours-experiences", destinations: ["kathmandu","pokhara"] },
        { category: "transport", destinations: ["kathmandu","pokhara"] },
      ];
      const organizationId = await approveFixtureSupplier(admin,supplier.id,label,profiles,{ reviewerId: reviewer.id });
      await admin.query(`INSERT INTO consumer_package_provider(organization_id,application_id,application_revision,categories,approved_by)
        SELECT a.organization_id,a.id,1,ARRAY['tours-experiences','transport'],$2 FROM supplier_application a WHERE a.organization_id=$1`, [organizationId,reviewer.id]);
      const { rows: [location] } = await admin.query<{ id: string; branch_id: string }>(`INSERT INTO supplier_operating_location(
        organization_id,place_key,place_revision,revision,branch_name,business_address,latitude,longitude,coordinate_precision_metres,coordinate_source,
        location_provenance,status,submitted_by,submitted_at,created_by)
        VALUES($1,$2,$3,1,'Synthetic eligible branch','Synthetic business address',$4,$5,12,'map_selection','supplier-submitted-reviewed',
          'submitted',$6,statement_timestamp(),$6) RETURNING id,branch_id`,
      [organizationId,branchKey,branchReference,originPoint.latitude,originPoint.longitude,supplier.id]);
      await admin.query(`INSERT INTO supplier_operating_scope(location_id,category_id,locality_keys,unit_capacity,party_capacity,approved_at)
        SELECT $1,category,ARRAY['kathmandu','pokhara'],10,12,statement_timestamp() FROM unnest(ARRAY['tours-experiences','transport']) category`, [location!.id]);
      await admin.query(`UPDATE supplier_operating_location SET status='approved',reviewed_by=$2,reviewed_at=clock_timestamp(),approved_at=clock_timestamp()
        WHERE id=$1`, [location!.id,reviewer.id]);
      await admin.query(`INSERT INTO supplier_operating_location_event(location_id,branch_id,revision,action,actor_id,actor_role,notes)
        VALUES($1,$2,1,'approved',$3,'operator','Synthetic independent review')`, [location!.id,location!.branch_id,reviewer.id]);
      return { organizationId, locationId: location!.id };
    }
    const first = await organization(recipient,"Synthetic qualified provider A");
    const second = await organization(other,"Synthetic qualified provider B");
    const { rows: [next] } = await admin.query<{ generation: number }>("SELECT coalesce(max(generation),0)+1 AS generation FROM hosted_tours_pilot_authority");
    env.GHUMIOO_HOSTED_TOURS_PILOT_PROFILE = JSON.stringify(syntheticPilotProfile([traveller.id],Date.now(),anchorRevision,next!.generation));
    const pilot = readHostedToursPilot(env,readFoundationConfig(env))!;
    await admin.query("SELECT public.provision_hosted_tours_pilot_authority($1,$2,$3)", [pilot.id,pilot.generation,pilot.fingerprint]);
    for (const capability of ["package_scope","matching"]) {
      await admin.query(`SELECT public.provision_hosted_tours_${capability}_grant($1,$2)`, [pilot.generation,operator.id]);
    }
    await admin.query("SELECT public.provision_hosted_tours_matching_grant($1,$2)", [pilot.generation,secondOperator.id]);
    const grant = (actor = operator) => admin.query("SELECT public.provision_hosted_tours_issuance_grant($1,$2)", [pilot.generation,actor.id]);
    async function submitted(requestDraft = draft) {
      await admin.query(`UPDATE account_operation_limit SET window_start=clock_timestamp()-interval '1 minute'
        WHERE user_id=$1 AND operation IN ('travel_request_create','travel_request_submit')`, [traveller.id]);
      const requestId = await createTravelRequest(traveller.headers,randomUUID(),{});
      const { revision } = await saveTravelRequest(traveller.headers,requestId,requestDraft,1);
      await transitionTravelRequest(traveller.headers,requestId,"submit",revision,hostedToursSharingConsent);
      await materializeHostedToursPackageScope(operator.headers,{requestId,revision});
      return {requestId,revision};
    }
    async function prepare(matcher = operator, requestDraft = draft) {
      const target = await submitted(requestDraft);
      const {jobId} = await admitHostedToursMatch(matcher.headers,target);
      if (!await runGeographicMatch("hosted-tours-candidates")) throw Error("The worker did not claim the synthetic request.");
      const {rows:[job]} = await admin.query("SELECT status FROM geographic_match_job WHERE id=$1",[jobId]);
      if (job?.status !== "shadow_complete") throw Error("The synthetic candidate job did not complete.");
      return {...target,jobId};
    }
    return {admin,runtime,traveller,operator,secondOperator,recipient,other,outsider,pilot,first,second,grant,assurance,submitted,prepare,env,close};
  } catch (error) {
    await close();
    throw error;
  }
}
