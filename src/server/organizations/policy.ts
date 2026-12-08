import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { FoundationError, type Actor } from "@/server/auth/authorization";

export type OrganizationRole = "owner" | "admin" | "member";
export type OperationalStatus = "active" | "suspended";
export type VerificationStatus = "pending" | "verified" | "rejected";
export type EligibilityStatus = "eligible" | "ineligible";
export type OrganizationType = "supplier" | "agency";

export function parse<T>(schema: z.ZodType<T>, input: unknown, message = "Check the submitted fields.") {
  const fields = schema.safeParse(input);
  if (!fields.success) throw new FoundationError("invalid", message);
  return fields.data;
}

export function organizationId(value: unknown) {
  return parse(z.uuid(), value, "This organization is unavailable.");
}

export function requireMembershipPermission(actorRole: OrganizationRole, targetRole: OrganizationRole) {
  if (targetRole === "owner" || actorRole === "member" || (actorRole === "admin" && targetRole !== "member")) {
    throw new FoundationError("forbidden", "Your organization role does not permit this action.");
  }
}

export interface Organization {
  id: string;
  display_name: string;
  type: OrganizationType;
  status: OperationalStatus;
}

export async function lockOrganization(client: PoolClient, id: string, mode: "read" | "write") {
  const { rows: [record] } = await client.query<Organization>(
    `SELECT id, display_name, type, status FROM organization WHERE id = $1
     ${mode === "write" ? "FOR UPDATE" : "FOR SHARE"}`, [id],
  );
  if (!record) throw new FoundationError("missing", "This organization is unavailable.");
  return record;
}

export async function organizationContext(client: PoolClient, actor: Actor, id: string, mode: "read" | "write") {
  const org = await lockOrganization(client, id, mode);
  const { rows: [membership] } = await client.query<{ role: OrganizationRole }>(
    "SELECT role FROM organization_membership WHERE organization_id = $1 AND user_id = $2 AND status = 'active'",
    [id, actor.id],
  );
  if (!membership || org.status !== "active") throw new FoundationError("missing", "This organization is unavailable.");
  return { org, role: membership.role };
}
