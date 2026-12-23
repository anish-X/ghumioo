import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { DestinationId } from "@/config/destinations";
import type { OpportunityCategory } from "@/features/opportunities/contract";
import type { ServiceAttributes } from "@/features/service-scope/contract";

type Profile = { category: OpportunityCategory; destinations: DestinationId[]; attributes?: ServiceAttributes };

export async function fixtureUserId(db: Pool, email: string) {
  const { rows } = await db.query<{ id: string }>('SELECT id FROM "user" WHERE email = $1', [email]);
  if (!rows[0]) throw new Error("Provision the fixture identity first.");
  return rows[0].id;
}

export async function approveFixtureSupplier(db: Pool, owner: string, name: string, profiles: Profile[], options?: {
  legacy?: boolean; eligible?: boolean; organizationId?: string; reviewerId?: string;
}) {
  const client = await db.connect();
  const organization = options?.organizationId ?? randomUUID();
  const application = randomUUID();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO organization (id, type, display_name) VALUES ($1, 'supplier', $2)", [organization, name]);
    await client.query(
      `INSERT INTO supplier_profile (organization_id, business_name, verification_status, eligibility_status)
       VALUES ($1, $2, $3, $4)`,
      [organization, name, options?.eligible === false ? "pending" : "verified", options?.eligible === false ? "ineligible" : "eligible"],
    );
    await client.query("INSERT INTO organization_membership (organization_id, user_id, role) VALUES ($1, $2, 'owner')", [organization, owner]);
    // This is a fixture for the approved snapshot shape. The existing onboarding suites drive real approvals.
    await client.query(
      `INSERT INTO supplier_application (id, applicant_id, status, organization_id, version)
       VALUES ($1, $2, 'approved', $3, 4)`, [application, owner, organization],
    );
    await client.query("INSERT INTO supplier_application_revision (application_id, revision, business_name, content) VALUES ($1, 1, $2, $3)",
      [application, name, options?.legacy ? { coverage: "Nepal", capacity: 1000 } : {
        profiles: profiles.map(({ attributes = {}, ...profile }) => ({ ...profile, coverage: "", attributes })),
      }]);
    for (const { category, destinations } of profiles) {
      await client.query("INSERT INTO supplier_application_scope (application_id, revision, kind, value) VALUES ($1, 1, 'category', $2)", [application, category]);
      if (options?.legacy) {
        await client.query(
          "INSERT INTO supplier_application_scope (application_id, revision, kind, value) SELECT $1, 1, 'destination', unnest($2::text[]) ON CONFLICT DO NOTHING",
          [application, destinations],
        );
      }
    }
    await client.query(
      `INSERT INTO supplier_application_event (application_id, version, revision, actor_id, action, from_status, to_status, feedback)
       VALUES ($1, 4, 1, $2, 'approve', 'under_review', 'approved', 'Approved test fixture')`, [application, options?.reviewerId ?? owner],
    );
    await client.query("COMMIT");
    return organization;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function submittedFixture(db: Pool, owner: string, services: Array<{
  category: OpportunityCategory; destination?: string; quantity: number;
}>, options?: { old?: boolean; exact?: boolean }) {
  const client = await db.connect();
  const request = randomUUID();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO travel_request (id, customer_id, creation_key, status, source, updated_at)
       VALUES ($1, $2, $1, 'submitted', 'planner', ${options?.old ? "now() - interval '40 days'" : "now()"})`, [request, owner],
    );
    await client.query(
      `INSERT INTO travel_request_revision (request_id, revision, destination, destination_id, starting_location, starting_location_id,
         date_mode, departure_date, departure_time, return_date, duration, adults, children, budget_minor, budget_mode, preferences, editor_step)
       VALUES ($1, 1, '', 'pokhara', '', 'kathmandu', $2, $3, $4, $5, 3, 5, 1, 450000, 'maximum', $6, 4)`,
      [request, options?.exact ? "exact" : "flexible", options?.exact ? "2099-08-10" : null, options?.exact ? "09:25" : null,
        options?.exact ? "2099-08-12" : null, {
          pickup: "Private pickup 123456", dropoff: "Private dropoff 123456", notes: "Private customer note 123456",
          transport: "", accommodation: "", requirements: "", luggage: null, vehicle: "", routeType: "",
        }],
    );
    for (const [index, { category, quantity, destination }] of services.entries()) {
      await client.query(
        `INSERT INTO travel_request_service (request_id, revision, position, category_id, quantity, required, budget_minor, preference, details, attributes, locations)
         VALUES ($1, 1, $2, $3, $4, true, 150000, 'Private preference 123456', 'Private service note 123456', '{}', $5)`,
        [request, index + 1, category, quantity, destination ? JSON.stringify([{ known: destination, custom: "" }]) : null],
      );
    }
    await client.query("COMMIT");
    return request;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
