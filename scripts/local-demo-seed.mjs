import { randomBytes, randomUUID } from "node:crypto";
import { Client } from "pg";
import { hashPassword } from "../src/server/auth/password-crypto.ts";

const hotel = { category: "hotels-stays", destinations: ["pokhara"], coverage: "", attributes: { rooms: 24, capacity: 60 } };
const transfer = { category: "transport", destinations: ["pokhara", "kathmandu"], coverage: "", attributes: { fleet: 8, capacity: 6 } };
const bus = { category: "bus-rentals", destinations: ["pokhara", "kathmandu"], coverage: "", attributes: { fleet: 4, capacity: 28 } };
const tour = { category: "tours-experiences", destinations: ["pokhara"], coverage: "", attributes: {} };
const ticket = { category: "attraction-tickets", destinations: ["pokhara"], coverage: "", attributes: {} };

const identities = [
  { key: "traveller", name: "Demo Traveller" },
  { key: "other-traveller", name: "Demo Second Traveller" },
  { key: "operator", name: "Demo Platform Operator", platform: true },
  { key: "hotel-lakeside", name: "Demo Lakeside Hotel", profiles: [hotel] },
  { key: "hotel-foothills", name: "Demo Foothills Hotel", profiles: [hotel] },
  { key: "hotel-sarangkot", name: "Demo Sarangkot Lodge", profiles: [hotel] },
  { key: "transport", name: "Demo Valley Transfers", profiles: [transfer, bus] },
  { key: "experiences", name: "Demo Pokhara Guides", profiles: [tour, ticket] },
  { key: "pending", name: "Demo Pending Guesthouse", profiles: [hotel], pending: true },
  { key: "suspended", name: "Demo Suspended Lodge", profiles: [hotel], suspended: true },
];

export function createDemoAccounts() {
  return identities.map(({ key, name, profiles }) => ({
    key, name, id: randomUUID(),
    email: `${key}@ghumioo.example.test`, password: randomBytes(24).toString("base64url"),
    ...(profiles && { application: randomUUID(), organization: randomUUID() }),
  }));
}

async function seedSupplier(client, account, { profiles, pending, suspended }, operator) {
  const { id, name, email, application, organization } = account;
  const categories = profiles.map(({ category }) => category);
  const destinations = [...new Set(profiles.flatMap((profile) => profile.destinations))];
  const content = {
    legalName: name, tradingName: name, businessType: "Company", registration: "DEMO RECORD",
    description: "Disposable local demonstration business.", relationship: "Owner", contactName: name,
    contactEmail: email, phone: "", website: "", address: "", categories, destinations,
    coverage: "", capability: "", capacity: null, profiles, evidenceAcknowledged: true, step: 4,
  };
  if (!pending) {
    await client.query("INSERT INTO organization (id, type, display_name, status) VALUES ($1, 'supplier', $2, $3)",
      [organization, name, suspended ? "suspended" : "active"]);
    await client.query(`INSERT INTO supplier_profile (organization_id, business_name, verification_status, eligibility_status)
      VALUES ($1, $2, 'verified', $3)`, [organization, name, suspended ? "ineligible" : "eligible"]);
    await client.query("INSERT INTO organization_membership (organization_id, user_id, role) VALUES ($1, $2, 'owner')", [organization, id]);
  }
  await client.query(`INSERT INTO supplier_application (id, applicant_id, status, organization_id, version)
    VALUES ($1, $2, $3, $4, $5)`, [application, id, pending ? "submitted" : "approved", pending ? null : organization, pending ? 2 : 4]);
  await client.query("INSERT INTO supplier_application_revision (application_id, revision, business_name, content) VALUES ($1, 1, $2, $3)",
    [application, name, content]);
  await client.query(`INSERT INTO supplier_application_scope (application_id, revision, kind, value)
    SELECT $1::uuid, 1, 'category', unnest($2::text[]) UNION ALL SELECT $1::uuid, 1, 'destination', unnest($3::text[])`,
    [application, categories, destinations]);
  await client.query(`INSERT INTO supplier_application_event (application_id, version, revision, actor_id, action, from_status, to_status)
    VALUES ($1, 2, 1, $2, 'submit', 'draft', 'submitted')`, [application, id]);
  if (!pending) {
    await client.query(`INSERT INTO supplier_application_event (application_id, version, revision, actor_id, action, from_status, to_status, feedback)
      VALUES ($1, 3, 1, $2, 'begin_review', 'submitted', 'under_review', ''),
        ($1, 4, 1, $2, 'approve', 'under_review', 'approved', 'Approved demo fixture')`, [application, operator]);
  }
}

export async function seedDemo(connectionString, accounts) {
  const client = new Client({ connectionString, connectionTimeoutMillis: 5_000, statement_timeout: 10_000 });
  const operator = accounts.find(({ key }) => key === "operator").id;
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(51053105)");
    for (const account of accounts) {
      const identity = identities.find(({ key }) => key === account.key);
      const result = await client.query(`INSERT INTO "user" (id, email, name, "emailVerified")
        VALUES ($1, $2, $3, true) ON CONFLICT (id) DO NOTHING`, [account.id, account.email, account.name]);
      if (!result.rowCount) continue;
      await client.query(`INSERT INTO account (id, "accountId", "providerId", "userId", password, "updatedAt")
        VALUES ($1, $2, 'credential', $2, $3, now())`, [randomUUID(), account.id, await hashPassword(account.password)]);
      if (identity.platform) {
        await client.query("INSERT INTO platform_administrator (user_id) VALUES ($1)", [account.id]);
        await client.query("INSERT INTO audit_event (action, resource_type, resource_id) VALUES ('platform.administrator_bootstrapped', 'user', $1)", [account.id]);
      }
      if (identity.profiles) await seedSupplier(client, account, identity, operator);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}
