import { readFileSync } from "node:fs";
import { Client } from "pg";
import { z } from "zod";
import { consumerQuotationCategories } from "@/config/category-capabilities";
import { operatorAssurance, requireUnconflictedOperator } from "@/server/auth/authorization";
import { operatorEnvironment } from "@/server/auth/operator-environment";
import { authentication } from "@/server/auth/provider";
import { database } from "@/server/database/connection";

// Package qualification is a separate owner-maintained capability. The app's
// runtime role retains read-only access to consumer_package_provider.
const [scope, action, reviewerEmail, organizationValue, applicationValue, revisionValue, categoryValue, confirmation, ...extra] = process.argv.slice(2);
const organization = z.uuid().safeParse(organizationValue);
const application = z.uuid().safeParse(applicationValue);
const revision = Number(revisionValue);
const requested = categoryValue?.split(",") ?? [];
const categories = consumerQuotationCategories.filter(category => requested.includes(category));

if ((scope !== "--local" && scope !== "--test") || (action !== "approve" && action !== "revoke") ||
    !z.email().safeParse(reviewerEmail).success || !organization.success || !application.success ||
    !/^[1-9][0-9]*$/.test(revisionValue ?? "") || !Number.isSafeInteger(revision) || revision > 2_147_483_647 ||
    categories.length !== requested.length || !categories.includes("tours-experiences") || extra.length ||
    confirmation !== `--confirm-${action}=${application.data}:${revision}`) {
  throw new Error("Usage: node --import ./scripts/register-ts-alias.mjs scripts/package-provider-review.mjs <--local|--test> <approve|revoke> <reviewer-email> <organization-id> <application-id> <revision> <comma-separated-categories> --confirm-<action>=<application-id>:<revision>. Supply the authenticated synthetic reviewer's local session cookie through stdin.");
}

if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1" ||
    process.env.GHUMIOO_LOCAL_DEMO === "true" || process.env.GHUMIOO_DEPLOYMENT_STAGE) {
  throw new Error("Package provider review is restricted to local development and disposable test databases.");
}
const connectionString = process.env.MIGRATION_DATABASE_URL;
const target = URL.canParse(connectionString ?? "") ? new URL(connectionString) : null;
const runtime = URL.canParse(process.env.DATABASE_URL ?? "") ? new URL(process.env.DATABASE_URL) : null;
if (!target || !runtime || !["postgres:", "postgresql:"].includes(target.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) || !target.username ||
    target.search || target.hash || runtime.search || runtime.hash ||
    runtime.host !== target.host || runtime.pathname !== target.pathname || runtime.username === target.username) {
  throw new Error("Use separate migration owner and runtime roles on the same bare loopback database.");
}
if (scope === "--local" ? (target.host !== "127.0.0.1:55432" || target.pathname !== "/ghumioo_dev" ||
    target.username !== "ghumioo_migrator" || runtime.username !== "ghumioo_app") :
    (process.env.AUTH_LOCAL_TEST_MODE !== "true" || !/^\/[a-z0-9_]+_test$/i.test(target.pathname) || /demo|prod/i.test(target.pathname))) {
  throw new Error("Use the project-owned development database or an isolated test database.");
}
const environment = operatorEnvironment();
if (environment?.mode !== "totp" || !environment.totp || environment.origin.hostname !== "localhost") {
  throw new Error("Enable the existing local TOTP operator profile before recording a package review.");
}

// Authenticate the actual reviewer, rather than treating the existence of a
// recent session belonging to a named account as proof of their decision.
// The local synthetic cookie is never passed as a command argument or logged.
if (process.stdin.isTTY) throw new Error("Provide the synthetic reviewer's authenticated local session through stdin.");
const cookie = readFileSync(0, "utf8").trim();
if (!cookie || cookie.length > 4096 || /[\r\n]/.test(cookie)) throw new Error("A valid local reviewer session is required.");
let signedIn;
try {
  signedIn = await authentication()?.api.getSession({ headers: new Headers({ cookie, host: environment.origin.host }),
    query: { disableCookieCache: true, disableRefresh: true } });
} finally {
  await database().end();
}
if (!signedIn || signedIn.user.email !== reviewerEmail.trim().toLowerCase()) {
  throw new Error("The authenticated local reviewer must match the named reviewer.");
}

const client = new Client({ connectionString, connectionTimeoutMillis: 5000 });
await client.connect();
try {
  await client.query(`BEGIN; SET LOCAL statement_timeout = '10s'; SET LOCAL lock_timeout = '5s'; SET LOCAL idle_in_transaction_session_timeout = '15s';`);
  const { rows: [authority] } = await client.query(`SELECT current_database() AS database, current_user AS role,
    pg_get_userbyid(c.relowner) AS owner FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname='consumer_package_provider'`);
  if (authority?.database !== target.pathname.slice(1) || authority.role !== decodeURIComponent(target.username) ||
      authority.owner !== authority.role) throw new Error("Package provider review requires the local migration owner.");

  const { rows: [reviewer] } = await client.query(`SELECT u.id,u.name,u.email,u.decision_auth_generation AS generation,p.grant_id AS "grantId"
    FROM "user" u JOIN platform_administrator p ON p.user_id=u.id
    WHERE u.id=$1 AND u.email=$2 AND u.status='active' AND u."emailVerified" FOR SHARE OF u,p`, [signedIn.user.id, reviewerEmail.trim().toLowerCase()]);
  if (!reviewer || (await client.query("SELECT lock_geographic_location_operator($1) AS generation", [reviewer.id])).rows[0]?.generation !== reviewer.generation) {
    throw new Error("An active platform administrator with geographic location verification authority is required.");
  }
  const { rows: sessions } = await client.query(`SELECT s.id FROM "session" s JOIN operator_assurance a ON a.session_id=s.id
    WHERE s."userId"=$1 AND s.id=$2 AND s."expiresAt">clock_timestamp() AND a.expires_at>clock_timestamp()
      AND a.verified_at>clock_timestamp()-interval '5 minutes' AND NOT a.recovery FOR SHARE OF s,a`, [reviewer.id, signedIn.session.id]);
  // The exact authenticated session must have recent credential-linked TOTP assurance.
  if (sessions.length !== 1 || !await operatorAssurance(client, {
    ...environment, sessionId: sessions[0].id, grantId: reviewer.grantId, generation: reviewer.generation,
  }, "recent")) throw new Error("The reviewer must have one recently TOTP-verified session.");

  const { rows: [supplier] } = await client.query(`SELECT o.status,s.verification_status,s.eligibility_status
    FROM organization o JOIN supplier_profile s ON s.organization_id=o.id
    WHERE o.id=$1 AND o.type='supplier' FOR UPDATE OF o FOR SHARE OF s`, [organization.data]);
  if (!supplier) throw new Error("Supplier organization is unavailable.");
  await requireUnconflictedOperator(client, reviewer, organization.data);

  const identity = [organization.data, application.data, revision];
  const { rows: [existing] } = await client.query(`SELECT categories,revoked_at FROM consumer_package_provider
    WHERE (organization_id,application_id,application_revision)=($1,$2,$3) FOR UPDATE`, identity);
  if (existing && (existing.categories.length !== categories.length || !categories.every(category => existing.categories.includes(category)))) {
    throw new Error("The stored qualification has a different category scope.");
  }
  let changed = false;
  if (action === "approve") {
    if (supplier.status !== "active" || supplier.verification_status !== "verified" || supplier.eligibility_status !== "eligible") {
      throw new Error("The supplier must be active, independently verified and eligible.");
    }
    const { rowCount } = await client.query(`SELECT 1 FROM supplier_application a JOIN supplier_application_event e
      ON (a.id,a.version)=(e.application_id,e.version) AND e.action='approve'
      WHERE (a.organization_id,a.id,e.revision)=($1,$2,$3) AND a.status='approved' AND a.applicant_id<>$4 AND e.actor_id<>a.applicant_id
        AND NOT EXISTS (SELECT 1 FROM unnest($5::text[]) cat WHERE NOT EXISTS
          (SELECT 1 FROM supplier_application_scope s WHERE (s.application_id,s.revision,s.kind,s.value)=(a.id,e.revision,'category',cat)))
      FOR SHARE OF a`, [...identity, reviewer.id, categories]);
    if (!rowCount) throw new Error("The exact independently approved application revision must cover every requested category.");
    if (existing?.revoked_at) throw new Error("A revoked qualification cannot be restored on the same application revision.");
    if (!existing) {
      await client.query(`INSERT INTO consumer_package_provider
        (organization_id,application_id,application_revision,categories,approved_by) VALUES ($1,$2,$3,$4,$5)`,
      [...identity, categories, reviewer.id]);
      changed = true;
    }
  } else {
    if (!existing) throw new Error("The exact qualification is unavailable.");
    if (!existing.revoked_at) {
      await client.query(`UPDATE consumer_package_provider SET revoked_at=clock_timestamp()
        WHERE (organization_id,application_id,application_revision)=($1,$2,$3)`, identity);
      changed = true;
    }
  }
  if (changed) await client.query(`INSERT INTO audit_event (actor_id,action,resource_type,resource_id,organization_id,metadata)
    VALUES ($1,$2,'consumer_package_provider',$3,$4,$5)`, [reviewer.id,
    action === "approve" ? "consumer_package_provider.approved" : "consumer_package_provider.revoked",
    application.data, organization.data, { applicationRevision: revision, categories, mode: "local_owner_review" }]);
  await client.query("COMMIT");
  console.log(changed ? `Local package provider qualification ${action === "approve" ? "approved" : "revoked"}.` : "Local package provider qualification already recorded.");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}
