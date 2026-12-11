import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { FoundationError, withActor } from "@/server/auth/authorization";
import { requireVerifiedContacts } from "@/server/auth/contact-authorization";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import { foundationConfig } from "@/server/database/environment";
import { cancelMail, queueMail } from "@/server/email/outbox";
import { audit } from "@/server/database/audit";
import {
  lockOrganization, organizationContext, organizationId, parse, requireMembershipPermission,
  type Organization, type OrganizationRole, type VerificationStatus, type EligibilityStatus,
} from "./policy";

const memberRole = z.enum(["member", "admin"]);
const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const memberId = z.string().min(1).max(128);
const inviteDigest = (code: string) => createHash("sha256").update(code).digest();

export function listOrganizations(headers: Headers) {
  return withActor(headers, async (client, actor) => {
    const { rows } = await client.query<Organization & { role: OrganizationRole }>(
      `SELECT o.id, o.display_name, o.type, o.status, m.role
         FROM organization o JOIN organization_membership m ON m.organization_id = o.id
        WHERE m.user_id = $1 AND m.status = 'active' AND o.status = 'active'
        ORDER BY o.display_name, o.id`,
      [actor.id],
    );
    return rows;
  });
}

export function readOrganization(headers: Headers, value: unknown) {
  return withActor(headers, async (client, actor) => {
    const id = organizationId(value);
    const { org, role } = await organizationContext(client, actor, id, "read");
    const { rows: [supplier] } = await client.query<{
      business_name: string; verification_status: VerificationStatus; eligibility_status: EligibilityStatus;
    }>("SELECT business_name, verification_status, eligibility_status FROM supplier_profile WHERE organization_id = $1", [id]);

    const members = role === "member" ? [] : (await client.query<{
      id: string; name: string; role: OrganizationRole;
    }>(
      `SELECT u.id, coalesce(p.display_name, u.name) AS name, m.role
         FROM organization_membership m JOIN "user" u ON u.id = m.user_id
         LEFT JOIN customer_profile p ON p.user_id = u.id
        WHERE m.organization_id = $1 AND m.status = 'active' AND ($2 = 'owner' OR m.role = 'member')
        ORDER BY name, u.id`, [id, role],
    )).rows;

    const invitations = role === "member" ? [] : (await client.query<{
      id: string; recipient_email: string; role: "member" | "admin";
    }>(
      `SELECT id, recipient_email, role FROM organization_invitation
        WHERE organization_id = $1 AND status = 'pending' AND expires_at > clock_timestamp()
          AND ($2 = 'owner' OR role = 'member') ORDER BY created_at`, [id, role],
    )).rows;

    return { org, role, supplier, members, invitations };
  });
}

export async function issueInvitation(headers: Headers, value: unknown, input: unknown) {
  await withActor(headers, (client, actor) => limitAccountOperation(client, actor.id, "issue_invitation", 12, "Too many invitation attempts. Try again in a minute."));
  return withActor(headers, async (client, actor) => {
    const id = organizationId(value);
    const fields = parse(z.strictObject({ email, role: memberRole }), input);
    const { role } = await organizationContext(client, actor, id, "write");
    requireMembershipPermission(role, fields.role);
    await requireVerifiedContacts(client, actor);
    const check = await client.query(
      `SELECT 1 FROM organization_membership m JOIN "user" u ON u.id = m.user_id
        WHERE m.organization_id = $1 AND u.email = $2 AND m.status = 'active'`, [id, fields.email],
    );
    if (check.rowCount) throw new FoundationError("conflict", "This account is already a member.");

    const expired = await client.query<{ id: string }>(
      `UPDATE organization_invitation SET status = 'revoked', updated_at = now()
        WHERE organization_id = $1 AND recipient_email = $2 AND status = 'pending'
          AND expires_at <= clock_timestamp() AND ($3 = 'owner' OR role = 'member')
        RETURNING id`, [id, fields.email, role],
    );
    for (const invitation of expired.rows) {
      await cancelMail(client, invitation.id);
      await audit(client, actor, {
        type: "invitation", action: "revoked", id: invitation.id, organizationId: id, metadata: { reason: "expired" },
      });
    }

    const code = randomBytes(24).toString("base64url");
    const { rows: [invitation] } = await client.query<{ id: string; expires_at: Date }>(
      `INSERT INTO organization_invitation (organization_id, recipient_email, role, code_digest, issued_by, expires_at)
       VALUES ($1, $2, $3, $4, $5, now() + interval '48 hours')
       ON CONFLICT (organization_id, recipient_email) WHERE status = 'pending' DO NOTHING RETURNING id, expires_at`,
      [id, fields.email, fields.role, inviteDigest(code), actor.id],
    );
    if (!invitation) throw new FoundationError("conflict", "An invitation for this email is already pending.");
    await audit(client, actor, { type: "invitation", action: "issued", id: invitation.id, organizationId: id, metadata: { role: fields.role } });
    await queueMail(client, "invitation", {
      to: fields.email, code, link: new URL("/account/organizations", foundationConfig()!.origin).href,
    }, invitation.expires_at, invitation.id);
    return code;
  });
}

const unavailableInvitation = () => new FoundationError("invalid", "This invitation is unavailable for your account.");

export async function acceptInvitation(headers: Headers, input: unknown) {
  await withActor(headers, (client, actor) => limitAccountOperation(client, actor.id, "accept_invitation", 12, "Too many invitation attempts. Try again in a minute."));
  return withActor(headers, async (client, actor) => {
    const code = parse(z.string().trim().regex(/^[a-zA-Z0-9_-]{32}$/), input, unavailableInvitation().message);
    const digest = inviteDigest(code);
    const { rows: [target] } = await client.query<{ organization_id: string }>(
      "SELECT organization_id FROM organization_invitation WHERE code_digest = $1 AND recipient_email = $2",
      [digest, actor.email],
    );
    if (!target) throw unavailableInvitation();
    const id = target.organization_id;
    const org = await lockOrganization(client, id, "write");
    if (org.status !== "active") throw unavailableInvitation();

    const { rows: [invitation] } = await client.query<{ id: string; role: "admin" | "member" }>(
      `UPDATE organization_invitation SET status = 'accepted', accepted_by = $3, updated_at = now()
        WHERE organization_id = $1 AND code_digest = $2 AND recipient_email = $4
          AND status = 'pending' AND expires_at > clock_timestamp() RETURNING id, role`,
      [id, digest, actor.id, actor.email],
    );
    if (!invitation) throw unavailableInvitation();
    const membership = await client.query(
      `INSERT INTO organization_membership (organization_id, user_id, role) VALUES ($1, $2, $3)
       ON CONFLICT (organization_id, user_id) DO UPDATE SET
         role = EXCLUDED.role, status = 'active', updated_at = now()
       WHERE organization_membership.status = 'revoked' AND organization_membership.role <> 'owner'`,
      [id, actor.id, invitation.role],
    );
    if (!membership.rowCount) throw unavailableInvitation();
    await cancelMail(client, invitation.id);
    await audit(client, actor, { type: "invitation", action: "accepted", id: invitation.id, organizationId: id, metadata: { role: invitation.role } });
    return id;
  });
}

export function revokeInvitation(headers: Headers, value: unknown, input: unknown) {
  return withActor(headers, async (client, actor) => {
    const id = organizationId(value);
    const invitationId = parse(z.uuid(), input);
    const { role } = await organizationContext(client, actor, id, "write");
    requireMembershipPermission(role, "member");
    const { rowCount } = await client.query(
      `SELECT 1 FROM organization_invitation
        WHERE id = $1 AND organization_id = $2 AND status = 'pending' AND ($3 = 'owner' OR role = 'member')`,
      [invitationId, id, role],
    );
    if (!rowCount) throw new FoundationError("missing", "This invitation is unavailable.");
    await client.query("UPDATE organization_invitation SET status = 'revoked', updated_at = now() WHERE id = $1 AND organization_id = $2", [invitationId, id]);
    await cancelMail(client, invitationId);
    await audit(client, actor, { type: "invitation", action: "revoked", id: invitationId, organizationId: id });
  });
}

export function updateMembership(headers: Headers, value: unknown, input: unknown) {
  return withActor(headers, async (client, actor) => {
    const id = organizationId(value);
    const fields = parse(z.strictObject({ userId: memberId, change: z.enum(["admin", "member", "revoke"]) }), input);
    const { role } = await organizationContext(client, actor, id, "write");
    requireMembershipPermission(role, "member");
    const { rows: [member] } = await client.query<{ role: OrganizationRole }>(
      `SELECT role FROM organization_membership WHERE organization_id = $1 AND user_id = $2 AND status = 'active'
        AND ($3 = 'owner' OR role = 'member')`,
      [id, fields.userId, role],
    );
    if (!member) throw new FoundationError("missing", "This membership is unavailable.");
    requireMembershipPermission(role, member.role);
    if (fields.change === "revoke") {
      await client.query("UPDATE organization_membership SET status = 'revoked', updated_at = now() WHERE organization_id = $1 AND user_id = $2", [id, fields.userId]);
      await audit(client, actor, { type: "membership", action: "revoked", id: fields.userId, organizationId: id, metadata: { role: member.role } });
      return;
    }
    if (role !== "owner") throw new FoundationError("forbidden", "Only the owner can change membership roles.");
    await requireVerifiedContacts(client, actor);
    if (fields.change === member.role) return;
    await client.query("UPDATE organization_membership SET role = $3, updated_at = now() WHERE organization_id = $1 AND user_id = $2", [id, fields.userId, fields.change]);
    await audit(client, actor, {
      type: "membership", action: "role_changed", id: fields.userId, organizationId: id, metadata: { from: member.role, to: fields.change },
    });
  });
}
