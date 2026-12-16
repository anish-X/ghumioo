import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { displayNameSchema } from "@/server/accounts/profile";
import { FoundationError, requirePlatformAccess, requireUnconflictedOperator, withActor, type Actor } from "@/server/auth/authorization";
import { revokeAccountChallenges } from "@/server/auth/lifecycle";
import { audit } from "@/server/database/audit";
import { foundationConfig } from "@/server/database/environment";
import { lockOrganization, organizationId, parse, type Organization, type OperationalStatus, type VerificationStatus, type EligibilityStatus } from "./policy";

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const operationalStatus = z.enum(["active", "suspended"]);

const organizationDirectorySelection = z.strictObject({
  search: z.string().trim().max(100),
  verification: z.enum(["", "pending", "verified", "rejected"]),
  eligibility: z.enum(["", "eligible", "ineligible"]),
  offset: z.number().int().min(0).max(10_000),
});

type SupplierRecord = Organization & { business_name: string; verification_status: VerificationStatus; eligibility_status: EligibilityStatus };
const directoryColumns = "o.id, o.display_name, o.type, o.status, s.business_name, s.verification_status, s.eligibility_status";

export function platformDirectory(headers: Headers, selection: unknown = { search: "", verification: "", eligibility: "", offset: 0 }) {
  return withActor(headers, async (client, actor) => {
    await requirePlatformAccess(client, actor);
    await requireUnconflictedOperator(client, actor);
    const { search, verification, eligibility, offset } = parse(organizationDirectorySelection, selection);
    const { rows } = await client.query<SupplierRecord>(
      `SELECT ${directoryColumns}
         FROM organization o JOIN supplier_profile s ON s.organization_id = o.id
        WHERE o.type = 'supplier' AND ($1 = '' OR strpos(lower(o.display_name), lower($1)) > 0 OR strpos(lower(s.business_name), lower($1)) > 0)
          AND ($2 = '' OR s.verification_status = $2) AND ($3 = '' OR s.eligibility_status = $3)
        ORDER BY o.display_name, o.id LIMIT 21 OFFSET $4`, [search, verification, eligibility, offset],
    );
    await audit(client, actor, { type: "platform", action: "directory_read", id: "foundation" });
    return { rows: rows.slice(0, 20), hasNext: rows.length > 20 };
  });
}

export function readPlatformSupplier(headers: Headers, value: unknown) {
  return withActor(headers, async (client, actor) => {
    await requirePlatformAccess(client, actor);
    const id = organizationId(value);
    await requireUnconflictedOperator(client, actor, id);
    const { rows: [supplier] } = await client.query<SupplierRecord & { applicationId: string | null; profiles: unknown }>(
      `SELECT ${directoryColumns}, r.application_id AS "applicationId", r.content->'profiles' AS profiles
       FROM organization o JOIN supplier_profile s ON s.organization_id = o.id
       LEFT JOIN supplier_application a ON a.organization_id = o.id AND a.status = 'approved' AND a.applicant_id <> $2
       LEFT JOIN supplier_application_event e ON e.application_id = a.id AND e.action = 'approve' AND e.version = a.version
       LEFT JOIN supplier_application_revision r ON (r.application_id, r.revision) = (e.application_id, e.revision)
       WHERE o.type = 'supplier' AND o.id = $1`, [id, actor.id],
    );
    if (!supplier) throw new FoundationError("missing", "This supplier is unavailable.");
    return supplier;
  });
}

export function createSupplierOrganization(headers: Headers, input: unknown) {
  return withActor(headers, async (client, actor) => {
    await requirePlatformAccess(client, actor, { assurance: "recent" });
    await requireUnconflictedOperator(client, actor);
    if (!foundationConfig()?.local) {
      throw new FoundationError("forbidden", "The supplier must submit an application from their own verified account.");
    }
    const fields = parse(z.strictObject({ displayName: displayNameSchema, businessName: displayNameSchema, ownerEmail: email }), input);
    const { rows: [owner] } = await client.query<{ id: string }>(
      'SELECT id FROM "user" WHERE email = $1 AND status = \'active\' AND "emailVerified" FOR SHARE',
      [fields.ownerEmail],
    );
    if (!owner) throw new FoundationError("invalid", "Choose an active, verified account for the organization owner.");
    if (owner.id === actor.id) throw new FoundationError("forbidden", "Platform operators cannot provision a supplier organization for their own account.");
    return insertSupplierOrganization(client, actor, owner.id, fields);
  });
}

export async function insertSupplierOrganization(
  client: PoolClient,
  actor: Actor,
  ownerId: string,
  fields: { displayName: string; businessName: string },
  requireUniqueBusiness = false,
) {
  const businessIdentity = fields.businessName.trim().replace(/\s+/gu, " ").toLowerCase();
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`supplier-business:${businessIdentity}`]);
  if (requireUniqueBusiness) {
    const { rowCount } = await client.query(
      "SELECT 1 FROM supplier_profile WHERE lower(regexp_replace(btrim(business_name), '[[:space:]]+', ' ', 'g')) = $1 LIMIT 1",
      [businessIdentity],
    );
    if (rowCount) throw new FoundationError("conflict", "A supplier with this legal name already exists. Review its organization before making a decision.");
  }
  const { rows: [org] } = await client.query<{ id: string }>(
    "INSERT INTO organization (type, display_name) VALUES ('supplier', $1) RETURNING id", [fields.displayName],
  );
  if (!org) throw new Error("Organization insert returned no row.");
  await client.query("INSERT INTO supplier_profile (organization_id, business_name) VALUES ($1, $2)", [org.id, fields.businessName]);
  await client.query("INSERT INTO organization_membership (organization_id, user_id, role) VALUES ($1, $2, 'owner')", [org.id, ownerId]);
  await audit(client, actor, {
    type: "organization", action: "created", id: org.id, organizationId: org.id,
    metadata: { type: "supplier", ownerId },
  });
  return org.id;
}

export function setOrganizationStatus(headers: Headers, input: unknown) {
  return withActor(headers, async (client, actor) => {
    await requirePlatformAccess(client, actor, { assurance: "recent" });
    const fields = parse(z.strictObject({ id: z.uuid(), status: operationalStatus }), input);
    await requireUnconflictedOperator(client, actor, fields.id);
    const org = await lockOrganization(client, fields.id, "write");
    if (org.status === fields.status) return;
    await client.query("UPDATE organization SET status = $2, updated_at = now() WHERE id = $1", [org.id, fields.status]);
    // Reinstatement restores workspace access. Supplier eligibility needs fresh review.
    if (fields.status === "suspended") {
      await client.query("UPDATE supplier_profile SET eligibility_status = 'ineligible', updated_at = clock_timestamp() WHERE organization_id = $1", [org.id]);
    }
    await audit(client, actor, {
      type: "organization", action: "status_changed", id: org.id, organizationId: org.id,
      metadata: { from: org.status, to: fields.status },
    });
  });
}

export function reviewSupplier(headers: Headers, value: unknown, input: unknown) {
  return withActor(headers, async (client, actor) => {
    await requirePlatformAccess(client, actor, { assurance: "recent" });
    const id = organizationId(value);
    await requireUnconflictedOperator(client, actor, id);
    const fields = parse(z.strictObject({
      verification: z.enum(["pending", "verified", "rejected"]),
      eligibility: z.enum(["eligible", "ineligible"]),
    }), input);
    const org = await lockOrganization(client, id, "write");
    const { rows: [previous] } = await client.query<{ verification_status: VerificationStatus; eligibility_status: EligibilityStatus }>(
      "SELECT verification_status, eligibility_status FROM supplier_profile WHERE organization_id = $1", [id],
    );
    if (!previous) throw new FoundationError("missing", "This supplier is unavailable.");
    if (fields.eligibility === "eligible" && (fields.verification !== "verified" || org.status !== "active")) {
      throw new FoundationError("invalid", "Eligibility requires an active organization and verified supplier.");
    }
    if (previous.verification_status === fields.verification && previous.eligibility_status === fields.eligibility) return;
    await client.query(
      "UPDATE supplier_profile SET verification_status = $2, eligibility_status = $3, updated_at = clock_timestamp() WHERE organization_id = $1",
      [id, fields.verification, fields.eligibility],
    );
    await audit(client, actor, {
      type: "organization", action: "supplier_reviewed", id, organizationId: id,
      metadata: {
        fromVerification: previous.verification_status, toVerification: fields.verification,
        fromEligibility: previous.eligibility_status, toEligibility: fields.eligibility,
      },
    });
  });
}

export function setAccountStatus(headers: Headers, input: unknown) {
  return withActor(headers, async (client, actor) => {
    await requirePlatformAccess(client, actor, { assurance: "recent" });
    const fields = parse(z.strictObject({ email, status: operationalStatus }), input);
    const { rows: [target] } = await client.query<{ id: string; status: OperationalStatus }>(
      `SELECT u.id, u.status FROM "user" u
        WHERE u.email = $1 AND NOT EXISTS (SELECT 1 FROM platform_administrator p WHERE p.user_id = u.id)
        FOR UPDATE OF u`,
      [fields.email],
    );
    const granted = target && await client.query("SELECT 1 FROM platform_administrator WHERE user_id = $1", [target.id]);
    if (!target || granted?.rowCount) throw new FoundationError("missing", "This customer account is unavailable.");
    if (target.status === fields.status) return;
    await client.query('UPDATE "user" SET status = $2, "updatedAt" = now() WHERE id = $1', [target.id, fields.status]);
    if (fields.status === "suspended") {
      await client.query('DELETE FROM "session" WHERE "userId" = $1', [target.id]);
      await revokeAccountChallenges(client, target.id, fields.email);
    }
    await audit(client, actor, {
      type: "user", action: "status_changed", id: target.id, metadata: { from: target.status, to: fields.status },
    });
  });
}
