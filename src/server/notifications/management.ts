import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { maskPhoneE164 } from "@/features/accounts/phone";
import {
  evaluatePrimarySmsRecipientEligibility,
  presentNotificationJobStatus,
  type NotificationChannel,
  type NotificationState,
  type SmsConsentRevocationReason,
  type SmsConsentStatus,
} from "@/features/notifications/contract";
import {
  approvedRoutineSmsDeliveryWindowLabel,
  evaluateNotificationWorkerGate,
} from "@/features/notifications/policy";
import { FoundationError, withActor, type Actor } from "@/server/auth/authorization";
import { readContactVerificationState } from "@/server/auth/contact-authorization";
import { audit } from "@/server/database/audit";
import { foundationConfig } from "@/server/database/environment";
import { requireOpportunityOrigin } from "@/server/opportunities/policy";
import {
  lockOrganization,
  organizationId,
  parse,
  type OperationalStatus,
  type OrganizationRole,
} from "@/server/organizations/policy";

export type SupplierSmsMemberSummary = {
  userId: string;
  name: string;
  role: OrganizationRole;
  isCurrentUser: boolean;
  userActive: boolean;
  emailVerified: boolean;
  phoneVerified: boolean;
  maskedPhone: string | null;
  consentStatus: SmsConsentStatus;
  consentRevocationReason: SmsConsentRevocationReason | null;
  consentGenerationCurrent: boolean;
  personalSmsPreferenceEnabled: boolean;
  canBeDesignated: boolean;
  blockingReason: string | null;
  isPrimaryRecipient: boolean;
};

export type SupplierNotificationActivityItem = {
  id: string;
  opportunityId: string;
  channel: NotificationChannel;
  state: NotificationState;
  statusLabel: string;
  statusDetail: string;
  statusTone: "neutral" | "info" | "success" | "warning" | "danger";
  suppressionReason: string | null;
  lastFailureCode: string | null;
  deliveryMode: string;
  createdAt: Date;
  updatedAt: Date;
  acceptedAt: Date | null;
  nextAttemptAt: Date;
};

export type SupplierNotificationManagementView = {
  organizationId: string;
  organizationName: string;
  organizationStatus: OperationalStatus;
  actorRole: OrganizationRole;
  canManageOrgSms: boolean;
  localSimulationActive: boolean;
  realDeliveryAvailable: false;
  approvedSmsWindow: string;
  actor: {
    userId: string;
    email: string;
    emailVerified: boolean;
    phoneStatus: "missing" | "unverified" | "verified" | "pending_replacement";
    maskedPhone: string | null;
    personalEmailEnabled: boolean;
    personalSmsEnabled: boolean;
    consentStatus: SmsConsentStatus;
    consentRevocationReason: SmsConsentRevocationReason | null;
    consentGenerationCurrent: boolean;
    isPrimaryRecipient: boolean;
    canAuthorizeOwnSms: boolean;
  };
  organizationSms: {
    enabled: boolean;
    primaryRecipientId: string | null;
    designationGeneration: number;
    designatedAt: Date | null;
    primaryRecipient: SupplierSmsMemberSummary | null;
    effectiveState:
      | "organization_suspended"
      | "sms_disabled"
      | "no_primary_designated"
      | "primary_ineligible"
      | "active";
  };
  eligibleMembers: SupplierSmsMemberSummary[];
  recentActivity: SupplierNotificationActivityItem[];
};

const targetUserSchema = z.strictObject({
  targetUserId: z.string().trim().min(1).max(128),
  enableOrgSms: z.boolean().optional(),
});

const toggleOrgSmsSchema = z.strictObject({
  enabled: z.boolean(),
});

const personalPrefSchema = z.strictObject({
  channel: z.enum(["email", "sms"]),
  enabled: z.boolean(),
});

/**
 * Loads organization and verifies the actor is an active owner/admin of a supplier org.
 * Optionally allows suspended organizations for read-only inspection or protective consent withdrawal.
 */
async function lockSupplierNotificationScope(
  client: PoolClient,
  actor: Actor,
  orgId: string,
  options: { orgLock: "read" | "write"; allowSuspended?: boolean },
) {
  const org = await lockOrganization(client, orgId, options.orgLock);
  if (org.type !== "supplier") {
    throw new FoundationError("missing", "This organization is unavailable.");
  }
  const { rows: [membership] } = await client.query<{
    role: OrganizationRole;
    status: string;
    decision_auth_generation: number;
  }>(
    `SELECT role, status, decision_auth_generation
       FROM organization_membership
      WHERE organization_id = $1 AND user_id = $2
      FOR SHARE`,
    [orgId, actor.id],
  );
  if (!membership || membership.status !== "active" || membership.role === "member") {
    throw new FoundationError("missing", "This organization is unavailable.");
  }
  if (!options.allowSuspended && org.status !== "active") {
    throw new FoundationError(
      "conflict",
      "This supplier organization is suspended. Notification settings cannot be enabled while suspended.",
    );
  }
  return { org, membership };
}

export async function readSupplierNotificationManagement(
  headers: Headers,
  rawOrgId: unknown,
): Promise<SupplierNotificationManagementView> {
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const orgId = organizationId(rawOrgId);
    const { org, membership } = await lockSupplierNotificationScope(client, actor, orgId, {
      orgLock: "read",
      allowSuspended: true,
    });

    const actorContact = await readContactVerificationState(client, actor.id, "none");

    const { rows: [orgSettings] } = await client.query<{
      sms_enabled: boolean;
      primary_sms_recipient_id: string | null;
      designation_generation: number;
      designated_at: Date | null;
    }>(
      `SELECT sms_enabled, primary_sms_recipient_id, designation_generation, designated_at
         FROM supplier_notification_org_settings
        WHERE organization_id = $1`,
      [orgId],
    );

    const smsEnabled = orgSettings?.sms_enabled ?? false;
    const primaryRecipientId = orgSettings?.primary_sms_recipient_id ?? null;

    const { rows: memberRows } = await client.query<{
      user_id: string;
      name: string;
      role: OrganizationRole;
      membership_status: string;
      membership_gen: number;
      user_status: string;
      email_verified: boolean;
      user_gen: number;
      phone_e164: string | null;
      phone_verified_at: Date | null;
      phone_gen: number | null;
      consent_status: "authorized" | "withdrawn" | "revoked" | null;
      consent_revocation_reason: SmsConsentRevocationReason | null;
      consent_phone_gen: number | null;
      consent_auth_gen: number | null;
      consent_membership_gen: number | null;
      pref_email: boolean | null;
      pref_sms: boolean | null;
    }>(
      `SELECT u.id AS user_id,
              coalesce(p.display_name, u.name) AS name,
              m.role,
              m.status AS membership_status,
              m.decision_auth_generation AS membership_gen,
              u.status AS user_status,
              u."emailVerified" AS email_verified,
              u.decision_auth_generation AS user_gen,
              uc.phone_e164,
              uc.phone_verified_at,
              uc.phone_verification_generation AS phone_gen,
              c.status AS consent_status,
              c.revocation_reason AS consent_revocation_reason,
              c.phone_verification_generation AS consent_phone_gen,
              c.auth_generation AS consent_auth_gen,
              c.membership_generation AS consent_membership_gen,
              pref.email_enabled AS pref_email,
              pref.sms_enabled AS pref_sms
         FROM organization_membership m
         JOIN "user" u ON u.id = m.user_id
         LEFT JOIN customer_profile p ON p.user_id = u.id
         LEFT JOIN user_contact uc ON uc.user_id = u.id
         LEFT JOIN supplier_sms_recipient_consent c
           ON c.organization_id = m.organization_id AND c.user_id = m.user_id
         LEFT JOIN marketplace_notice_preference pref
           ON pref.organization_id = m.organization_id AND pref.recipient_id = m.user_id
        WHERE m.organization_id = $1
          AND m.status = 'active'
          AND m.role IN ('owner', 'admin')
        ORDER BY CASE m.role WHEN 'owner' THEN 0 ELSE 1 END, name, u.id`,
      [orgId],
    );

    const members: SupplierSmsMemberSummary[] = memberRows.map((row) => {
      const isCurrentUser = row.user_id === actor.id;
      const phoneVerified = Boolean(row.phone_e164 && row.phone_verified_at);
      const consentStatus: SmsConsentStatus = row.consent_status ?? "not_authorized";
      const phoneGenMatches =
        row.phone_gen !== null && row.consent_phone_gen !== null && row.consent_phone_gen === row.phone_gen;
      const authGenMatches = row.consent_auth_gen !== null && row.consent_auth_gen === row.user_gen;
      const membershipGenMatches =
        row.consent_membership_gen !== null && row.consent_membership_gen === row.membership_gen;
      const personalSmsEnabled = row.pref_sms ?? true;

      const evalResult = evaluatePrimarySmsRecipientEligibility({
        organizationActive: org.status === "active",
        organizationType: org.type,
        membershipActive: row.membership_status === "active",
        membershipRole: row.role,
        userActive: row.user_status === "active",
        emailVerified: row.email_verified,
        phoneVerified,
        consentStatus,
        consentPhoneGenerationMatches: phoneGenMatches,
        consentAuthGenerationMatches: authGenMatches,
        consentMembershipGenerationMatches: membershipGenMatches,
        personalSmsPreferenceEnabled: personalSmsEnabled,
        organizationSmsEnabled: smsEnabled,
      });

      // Privacy protection: never expose complete numbers; only expose masked numbers
      // to the owner of the number or when the member has authorized SMS for this org.
      const maskedPhone =
        row.phone_e164 && (isCurrentUser || consentStatus === "authorized")
          ? maskPhoneE164(row.phone_e164)
          : null;

      return {
        userId: row.user_id,
        name: row.name,
        role: row.role,
        isCurrentUser,
        userActive: row.user_status === "active",
        emailVerified: row.email_verified,
        phoneVerified,
        maskedPhone,
        consentStatus,
        consentRevocationReason: row.consent_revocation_reason,
        consentGenerationCurrent: consentStatus === "authorized" && phoneGenMatches && authGenMatches && membershipGenMatches,
        personalSmsPreferenceEnabled: personalSmsEnabled,
        canBeDesignated: evalResult.canBeDesignated,
        blockingReason: evalResult.blockingReason,
        isPrimaryRecipient: primaryRecipientId === row.user_id,
      };
    });

    const actorRow = memberRows.find((r) => r.user_id === actor.id);
    const actorMember = members.find((m) => m.isCurrentUser);
    const primaryRecipient = primaryRecipientId
      ? members.find((m) => m.userId === primaryRecipientId) ?? null
      : null;

    const effectiveState: SupplierNotificationManagementView["organizationSms"]["effectiveState"] =
      org.status !== "active"
        ? "organization_suspended"
        : !primaryRecipientId
          ? smsEnabled
            ? "no_primary_designated"
            : "sms_disabled"
          : !primaryRecipient || !primaryRecipient.canBeDesignated
            ? "primary_ineligible"
            : !smsEnabled
              ? "sms_disabled"
              : "active";

    const { rows: activityRows } = await client.query<{
      id: string;
      opportunity_id: string;
      channel: NotificationChannel;
      state: NotificationState;
      suppression_reason: string | null;
      last_failure_code: string | null;
      delivery_mode: string;
      created_at: Date;
      updated_at: Date;
      accepted_at: Date | null;
      next_attempt_at: Date;
    }>(
      `SELECT id, opportunity_id, channel, state, suppression_reason, last_failure_code,
              delivery_mode, created_at, updated_at, accepted_at, next_attempt_at
         FROM supplier_notification_job
        WHERE organization_id = $1
        ORDER BY created_at DESC, id DESC
        LIMIT 15`,
      [orgId],
    );

    const recentActivity: SupplierNotificationActivityItem[] = activityRows.map((row) => {
      const presentation = presentNotificationJobStatus(row.state, row.delivery_mode);
      return {
        id: row.id,
        opportunityId: row.opportunity_id,
        channel: row.channel,
        state: row.state,
        statusLabel: presentation.label,
        statusDetail: presentation.detail,
        statusTone: presentation.tone,
        suppressionReason: row.suppression_reason,
        lastFailureCode: row.last_failure_code,
        deliveryMode: row.delivery_mode,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        acceptedAt: row.accepted_at,
        nextAttemptAt: row.next_attempt_at,
      };
    });

    const workerGate = evaluateNotificationWorkerGate(process.env, foundationConfig());

    await assertSessionCurrent();

    return {
      organizationId: org.id,
      organizationName: org.display_name,
      organizationStatus: org.status,
      actorRole: membership.role,
      canManageOrgSms: org.status === "active" && (membership.role === "owner" || membership.role === "admin"),
      localSimulationActive: workerGate.allowed,
      realDeliveryAvailable: false,
      approvedSmsWindow: approvedRoutineSmsDeliveryWindowLabel,
      actor: {
        userId: actor.id,
        email: actor.email,
        emailVerified: actorContact.emailVerified,
        phoneStatus: actorContact.phoneStatus,
        maskedPhone: actorContact.phoneMasked,
        personalEmailEnabled: actorRow?.pref_email ?? true,
        personalSmsEnabled: actorRow?.pref_sms ?? true,
        consentStatus: actorMember?.consentStatus ?? "not_authorized",
        consentRevocationReason: actorMember?.consentRevocationReason ?? null,
        consentGenerationCurrent: actorMember?.consentGenerationCurrent ?? false,
        isPrimaryRecipient: primaryRecipientId === actor.id,
        canAuthorizeOwnSms: org.status === "active" && actorContact.phoneVerified && actorContact.emailVerified,
      },
      organizationSms: {
        enabled: smsEnabled,
        primaryRecipientId,
        designationGeneration: orgSettings?.designation_generation ?? 0,
        designatedAt: orgSettings?.designated_at ?? null,
        primaryRecipient,
        effectiveState,
      },
      eligibleMembers: members,
      recentActivity,
    };
  });
}

/**
 * Updates the signed-in recipient's OWN personal email or SMS notification preference
 * for the specified supplier organization. Admins cannot modify another member's opt-out.
 */
export function updateSupplierPersonalPreference(
  headers: Headers,
  rawOrgId: unknown,
  rawCommand: unknown,
) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const orgId = organizationId(rawOrgId);
    const input = parse(personalPrefSchema, rawCommand);
    await lockSupplierNotificationScope(client, actor, orgId, {
      orgLock: "read",
      allowSuspended: !input.enabled,
    });
    await assertSessionCurrent();

    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 5632))", [actor.id]);
    const field = input.channel === "email" ? "email_enabled" : "sms_enabled";
    await client.query(
      `INSERT INTO marketplace_notice_preference (organization_id, recipient_id, ${field})
       VALUES ($1, $2, $3)
       ON CONFLICT (organization_id, recipient_id)
       DO UPDATE SET ${field} = EXCLUDED.${field}`,
      [orgId, actor.id, input.enabled],
    );

    await audit(client, actor, {
      type: "supplier_notification",
      action: "preferences_updated",
      id: `${orgId}:${actor.id}`,
      organizationId: orgId,
      metadata: {
        channel: input.channel,
        enabled: input.enabled ? 1 : 0,
      },
    });

    return { channel: input.channel, enabled: input.enabled };
  });
}

/**
 * Explicit recipient self-consent authorizing reuse of their already-verified personal
 * mobile number (`user_contact`) for supplier opportunity SMS notifications in this org.
 * Does NOT require redundant OTP when personal mobile ownership is current.
 */
export function authorizePersonalSmsConsent(headers: Headers, rawOrgId: unknown) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const orgId = organizationId(rawOrgId);
    const { membership } = await lockSupplierNotificationScope(client, actor, orgId, {
      orgLock: "read",
      allowSuspended: false,
    });

    const { rows: [userRow] } = await client.query<{
      status: string;
      email_verified: boolean;
      auth_gen: number;
    }>(
      `SELECT status, "emailVerified" AS email_verified, decision_auth_generation AS auth_gen
         FROM "user"
        WHERE id = $1
        FOR SHARE`,
      [actor.id],
    );
    if (!userRow || userRow.status !== "active" || !userRow.email_verified) {
      throw new FoundationError("forbidden", "Verify your account email before authorizing SMS notifications.");
    }

    const { rows: [contact] } = await client.query<{
      phone_e164: string | null;
      phone_verified_at: Date | null;
      phone_verification_generation: number;
    }>(
      `SELECT phone_e164, phone_verified_at, phone_verification_generation
         FROM user_contact
        WHERE user_id = $1
        FOR SHARE`,
      [actor.id],
    );
    if (!contact?.phone_e164 || !contact.phone_verified_at) {
      throw new FoundationError(
        "contact_verification_required",
        "Verify your personal mobile number in Account security before authorizing supplier SMS notifications.",
      );
    }

    // Reuse verified personal mobile ownership safely via SECURITY DEFINER sync function
    // (cannot accept caller-supplied phone numbers; copies strictly from verified user_contact).
    const { rows: [synced] } = await client.query<{ ok: boolean }>(
      `SELECT sync_supplier_contact_from_verified_personal($1, $2) AS ok`,
      [actor.id, contact.phone_verification_generation],
    );
    if (!synced?.ok) {
      throw new FoundationError(
        "conflict",
        "Your personal mobile verification state changed. Refresh and try again.",
      );
    }

    await assertSessionCurrent();

    const { rows: [consentRow] } = await client.query<{ consent_generation: number }>(
      `INSERT INTO supplier_sms_recipient_consent (
         organization_id, user_id, status, authorized_at, revoked_at, revocation_reason,
         phone_verification_generation, auth_generation, membership_generation, consent_generation
       )
       VALUES ($1, $2, 'authorized', clock_timestamp(), NULL, NULL, $3, $4, $5, 1)
       ON CONFLICT (organization_id, user_id) DO UPDATE
         SET status = 'authorized',
             authorized_at = clock_timestamp(),
             revoked_at = NULL,
             revocation_reason = NULL,
             phone_verification_generation = EXCLUDED.phone_verification_generation,
             auth_generation = EXCLUDED.auth_generation,
             membership_generation = EXCLUDED.membership_generation,
             consent_generation = supplier_sms_recipient_consent.consent_generation + 1
       RETURNING consent_generation`,
      [
        orgId,
        actor.id,
        contact.phone_verification_generation,
        userRow.auth_gen,
        membership.decision_auth_generation,
      ],
    );

    const maskedPhone = maskPhoneE164(contact.phone_e164);
    await audit(client, actor, {
      type: "supplier_notification",
      action: "sms_consent_authorized",
      id: `${orgId}:${actor.id}`,
      organizationId: orgId,
      metadata: {
        maskedPhone,
        phoneGeneration: contact.phone_verification_generation,
        consentGeneration: consentRow!.consent_generation,
      },
    });

    return {
      maskedPhone,
      consentGeneration: consentRow!.consent_generation,
    };
  });
}

/**
 * Allows a member to withdraw their own organization SMS authorization at any time.
 * Atomically clears any active primary SMS designation for that member in this organization
 * via database trigger `sync_org_primary_on_consent_change`.
 */
export function withdrawPersonalSmsConsent(headers: Headers, rawOrgId: unknown) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const orgId = organizationId(rawOrgId);
    await lockSupplierNotificationScope(client, actor, orgId, {
      orgLock: "read",
      allowSuspended: true,
    });

    await assertSessionCurrent();

    const { rows: [updated] } = await client.query<{ consent_generation: number }>(
      `UPDATE supplier_sms_recipient_consent
          SET status = 'withdrawn',
              revoked_at = clock_timestamp(),
              revocation_reason = 'recipient_withdrew',
              consent_generation = consent_generation + 1
        WHERE organization_id = $1 AND user_id = $2 AND status = 'authorized'
        RETURNING consent_generation`,
      [orgId, actor.id],
    );

    if (updated) {
      await audit(client, actor, {
        type: "supplier_notification",
        action: "sms_consent_withdrawn",
        id: `${orgId}:${actor.id}`,
        organizationId: orgId,
        metadata: { consentGeneration: updated.consent_generation },
      });
    }

    return { withdrawn: Boolean(updated) };
  });
}

/**
 * Designates (or replaces) the single eligible, consenting primary SMS recipient for
 * a supplier organization. Serialized via `organization FOR UPDATE` so concurrent
 * designations leave exactly one authoritative primary recipient.
 */
export function designatePrimarySmsRecipient(
  headers: Headers,
  rawOrgId: unknown,
  rawCommand: unknown,
) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const orgId = organizationId(rawOrgId);
    const input = parse(targetUserSchema, rawCommand);

    // Lock order: organization (FOR UPDATE) -> organization_membership -> "user" -> user_contact ->
    // supplier_notification_contact -> supplier_sms_recipient_consent -> supplier_notification_org_settings.
    const { org } = await lockSupplierNotificationScope(client, actor, orgId, {
      orgLock: "write",
      allowSuspended: false,
    });

    const { rows: [targetMember] } = await client.query<{
      role: OrganizationRole;
      status: string;
      membership_gen: number;
    }>(
      `SELECT role, status, decision_auth_generation AS membership_gen
         FROM organization_membership
        WHERE organization_id = $1 AND user_id = $2
        FOR SHARE`,
      [orgId, input.targetUserId],
    );
    if (!targetMember || targetMember.status !== "active") {
      throw new FoundationError("conflict", "Only an active team member of this organization can be designated.");
    }
    if (targetMember.role !== "owner" && targetMember.role !== "admin") {
      throw new FoundationError("conflict", "Only an organization owner or administrator can be designated as the primary SMS recipient.");
    }

    const { rows: [targetUser] } = await client.query<{
      status: string;
      email_verified: boolean;
      auth_gen: number;
    }>(
      `SELECT status, "emailVerified" AS email_verified, decision_auth_generation AS auth_gen
         FROM "user"
        WHERE id = $1
        FOR SHARE`,
      [input.targetUserId],
    );
    if (!targetUser || targetUser.status !== "active" || !targetUser.email_verified) {
      throw new FoundationError("conflict", "The selected member must have an active account with a verified email address.");
    }

    const { rows: [targetContact] } = await client.query<{
      phone_e164: string | null;
      phone_verified_at: Date | null;
      phone_verification_generation: number;
    }>(
      `SELECT phone_e164, phone_verified_at, phone_verification_generation
         FROM user_contact
        WHERE user_id = $1
        FOR SHARE`,
      [input.targetUserId],
    );
    if (!targetContact?.phone_e164 || !targetContact.phone_verified_at) {
      throw new FoundationError("conflict", "The selected member must verify their personal mobile number before receiving SMS alerts.");
    }

    const { rows: [targetConsent] } = await client.query<{
      status: SmsConsentStatus;
      phone_verification_generation: number;
      auth_generation: number;
      membership_generation: number;
    }>(
      `SELECT status, phone_verification_generation, auth_generation, membership_generation
         FROM supplier_sms_recipient_consent
        WHERE organization_id = $1 AND user_id = $2
        FOR SHARE`,
      [orgId, input.targetUserId],
    );

    const { rows: [targetPref] } = await client.query<{ sms_enabled: boolean }>(
      `SELECT sms_enabled
         FROM marketplace_notice_preference
        WHERE organization_id = $1 AND recipient_id = $2`,
      [orgId, input.targetUserId],
    );

    const eligibility = evaluatePrimarySmsRecipientEligibility({
      organizationActive: org.status === "active",
      organizationType: org.type,
      membershipActive: targetMember.status === "active",
      membershipRole: targetMember.role,
      userActive: targetUser.status === "active",
      emailVerified: targetUser.email_verified,
      phoneVerified: Boolean(targetContact.phone_e164 && targetContact.phone_verified_at),
      consentStatus: targetConsent?.status ?? "not_authorized",
      consentPhoneGenerationMatches:
        targetConsent?.phone_verification_generation === targetContact.phone_verification_generation,
      consentAuthGenerationMatches: targetConsent?.auth_generation === targetUser.auth_gen,
      consentMembershipGenerationMatches: targetConsent?.membership_generation === targetMember.membership_gen,
      personalSmsPreferenceEnabled: targetPref?.sms_enabled ?? true,
      organizationSmsEnabled: true,
    });

    if (!eligibility.canBeDesignated) {
      const messages: Record<string, string> = {
        recipient_sms_consent_missing:
          "The selected member must explicitly authorize use of their verified personal mobile number for this organization first.",
        recipient_phone_generation_stale:
          "The selected member replaced their personal mobile number and must re-authorize organization SMS alerts.",
        recipient_preference_disabled:
          "The selected member has turned off personal SMS notifications. Administrators cannot override a member's SMS opt-out.",
      };
      throw new FoundationError(
        "conflict",
        (eligibility.blockingReason && messages[eligibility.blockingReason]) ||
          "The selected member is not currently eligible to be the primary SMS recipient.",
      );
    }

    // Ensure supplier_notification_contact mirrors the verified personal account contact.
    const { rows: [synced] } = await client.query<{ ok: boolean }>(
      `SELECT sync_supplier_contact_from_verified_personal($1, $2) AS ok`,
      [input.targetUserId, targetContact.phone_verification_generation],
    );
    if (!synced?.ok) {
      throw new FoundationError("conflict", "Could not verify the selected member's current personal mobile ownership.");
    }

    await assertSessionCurrent();

    const { rows: [existing] } = await client.query<{
      sms_enabled: boolean;
      primary_sms_recipient_id: string | null;
      designation_generation: number;
    }>(
      `SELECT sms_enabled, primary_sms_recipient_id, designation_generation
         FROM supplier_notification_org_settings
        WHERE organization_id = $1
        FOR UPDATE`,
      [orgId],
    );

    const nextSmsEnabled = input.enableOrgSms ?? existing?.sms_enabled ?? false;
    const isSameRecipient = existing?.primary_sms_recipient_id === input.targetUserId;
    const nextGen = existing
      ? isSameRecipient
        ? existing.designation_generation
        : existing.designation_generation + 1
      : 1;

    await client.query(
      `INSERT INTO supplier_notification_org_settings (
         organization_id, sms_enabled, primary_sms_recipient_id, designation_generation,
         designated_at, designated_by, updated_by
       )
       VALUES ($1, $2, $3, $4, clock_timestamp(), $5, $5)
       ON CONFLICT (organization_id) DO UPDATE
         SET sms_enabled = EXCLUDED.sms_enabled,
             primary_sms_recipient_id = EXCLUDED.primary_sms_recipient_id,
             designation_generation = $4,
             designated_at = CASE
               WHEN supplier_notification_org_settings.primary_sms_recipient_id IS DISTINCT FROM EXCLUDED.primary_sms_recipient_id
                 THEN clock_timestamp()
               ELSE supplier_notification_org_settings.designated_at
             END,
             designated_by = EXCLUDED.designated_by,
             updated_by = EXCLUDED.updated_by`,
      [orgId, nextSmsEnabled, input.targetUserId, nextGen, actor.id],
    );

    const maskedPhone = maskPhoneE164(targetContact.phone_e164);
    await audit(client, actor, {
      type: "supplier_notification",
      action: "primary_sms_designated",
      id: orgId,
      organizationId: orgId,
      metadata: {
        recipientId: input.targetUserId,
        previousRecipientId: existing?.primary_sms_recipient_id ?? "none",
        designationGeneration: nextGen,
        smsEnabled: nextSmsEnabled ? 1 : 0,
        maskedPhone,
      },
    });

    return {
      primaryRecipientId: input.targetUserId,
      maskedPhone,
      designationGeneration: nextGen,
      smsEnabled: nextSmsEnabled,
    };
  });
}

/**
 * Removes the organization's current primary SMS recipient designation.
 * Existing queued SMS jobs targeting the removed recipient will fail closed before dispatch.
 */
export function removePrimarySmsRecipient(headers: Headers, rawOrgId: unknown) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const orgId = organizationId(rawOrgId);
    await lockSupplierNotificationScope(client, actor, orgId, {
      orgLock: "write",
      allowSuspended: true,
    });

    await assertSessionCurrent();

    const { rows: [updated] } = await client.query<{
      designation_generation: number;
    }>(
      `UPDATE supplier_notification_org_settings
          SET primary_sms_recipient_id = NULL,
              designated_at = NULL,
              designated_by = NULL,
              designation_generation = designation_generation + 1,
              updated_by = $2
        WHERE organization_id = $1 AND primary_sms_recipient_id IS NOT NULL
        RETURNING designation_generation`,
      [orgId, actor.id],
    );

    if (updated) {
      await audit(client, actor, {
        type: "supplier_notification",
        action: "primary_sms_removed",
        id: orgId,
        organizationId: orgId,
        metadata: { designationGeneration: updated.designation_generation },
      });
    }

    return { removed: Boolean(updated) };
  });
}

/**
 * Enables or disables organization-level SMS opportunity alerts.
 * Enabling requires an active, eligible, consenting primary SMS recipient so
 * paid SMS is never silently turned on without a valid authorized destination.
 */
export function setOrganizationSmsEnabled(
  headers: Headers,
  rawOrgId: unknown,
  rawCommand: unknown,
) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const orgId = organizationId(rawOrgId);
    const input = parse(toggleOrgSmsSchema, rawCommand);
    const { org } = await lockSupplierNotificationScope(client, actor, orgId, {
      orgLock: "write",
      allowSuspended: !input.enabled,
    });

    if (input.enabled) {
      const { rows: [current] } = await client.query<{
        primary_sms_recipient_id: string | null;
      }>(
        `SELECT primary_sms_recipient_id
           FROM supplier_notification_org_settings
          WHERE organization_id = $1`,
        [orgId],
      );
      const primaryId = current?.primary_sms_recipient_id;
      if (!primaryId) {
        throw new FoundationError(
          "conflict",
          "Designate an eligible, consenting primary SMS recipient before enabling organization SMS alerts.",
        );
      }
      const { rows: [check] } = await client.query<{
        m_status: string;
        m_role: string;
        m_gen: number;
        u_status: string;
        u_email_verified: boolean;
        u_gen: number;
        phone_e164: string | null;
        phone_verified_at: Date | null;
        phone_gen: number | null;
        c_status: SmsConsentStatus | null;
        c_phone_gen: number | null;
        c_auth_gen: number | null;
        c_m_gen: number | null;
        pref_sms: boolean | null;
      }>(
        `SELECT m.status AS m_status, m.role AS m_role, m.decision_auth_generation AS m_gen,
                u.status AS u_status, u."emailVerified" AS u_email_verified, u.decision_auth_generation AS u_gen,
                uc.phone_e164, uc.phone_verified_at, uc.phone_verification_generation AS phone_gen,
                c.status AS c_status, c.phone_verification_generation AS c_phone_gen,
                c.auth_generation AS c_auth_gen, c.membership_generation AS c_m_gen,
                pref.sms_enabled AS pref_sms
           FROM organization_membership m
           JOIN "user" u ON u.id = m.user_id
           LEFT JOIN user_contact uc ON uc.user_id = u.id
           LEFT JOIN supplier_sms_recipient_consent c
             ON c.organization_id = m.organization_id AND c.user_id = m.user_id
           LEFT JOIN marketplace_notice_preference pref
             ON pref.organization_id = m.organization_id AND pref.recipient_id = m.user_id
          WHERE m.organization_id = $1 AND m.user_id = $2
          FOR SHARE OF m, u`,
        [orgId, primaryId],
      );
      const eligibility = check
        ? evaluatePrimarySmsRecipientEligibility({
            organizationActive: org.status === "active",
            organizationType: org.type,
            membershipActive: check.m_status === "active",
            membershipRole: check.m_role,
            userActive: check.u_status === "active",
            emailVerified: check.u_email_verified,
            phoneVerified: Boolean(check.phone_e164 && check.phone_verified_at),
            consentStatus: check.c_status ?? "not_authorized",
            consentPhoneGenerationMatches: check.phone_gen !== null && check.c_phone_gen === check.phone_gen,
            consentAuthGenerationMatches: check.c_auth_gen === check.u_gen,
            consentMembershipGenerationMatches: check.c_m_gen === check.m_gen,
            personalSmsPreferenceEnabled: check.pref_sms ?? true,
            organizationSmsEnabled: true,
          })
        : { canBeDesignated: false, canReceiveDispatch: false, blockingReason: "recipient_ineligible" };

      if (!eligibility.canBeDesignated) {
        throw new FoundationError(
          "conflict",
          "The designated primary SMS recipient is no longer eligible. Re-authorize or designate another eligible member before enabling SMS.",
        );
      }
    }

    await assertSessionCurrent();

    await client.query(
      `INSERT INTO supplier_notification_org_settings (organization_id, sms_enabled, updated_by)
       VALUES ($1, $2, $3)
       ON CONFLICT (organization_id) DO UPDATE
         SET sms_enabled = EXCLUDED.sms_enabled,
             updated_by = EXCLUDED.updated_by`,
      [orgId, input.enabled, actor.id],
    );

    await audit(client, actor, {
      type: "supplier_notification",
      action: "org_sms_toggled",
      id: orgId,
      organizationId: orgId,
      metadata: { smsEnabled: input.enabled ? 1 : 0 },
    });

    return { smsEnabled: input.enabled };
  });
}
