"use client";

import { useState, useTransition } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock3,
  Mail,
  MessageSquare,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { PrivateLink } from "@/components/authenticated/private-link";
import { Button } from "@/components/ui/button";
import type {
  SupplierNotificationManagementView,
  SupplierSmsMemberSummary,
} from "@/server/notifications/management";
import {
  authorizePersonalSmsConsentAction,
  designatePrimarySmsRecipientAction,
  removePrimarySmsRecipientAction,
  setOrganizationSmsEnabledAction,
  updateSupplierPersonalPreferenceAction,
  withdrawPersonalSmsConsentAction,
} from "@/server/notifications/actions";

function readableCode(code: string | null): string {
  if (!code) return "";
  return code.replaceAll("_", " ");
}

function memberEligibilityExplanation(member: SupplierSmsMemberSummary): string {
  if (member.isPrimaryRecipient && member.canBeDesignated) {
    return "Active primary SMS recipient (verified mobile & current organization consent).";
  }
  if (member.canBeDesignated) {
    return "Eligible and consenting — ready to be designated as primary SMS recipient.";
  }
  switch (member.blockingReason) {
    case "supplier_suspended":
      return "Organization is suspended; outbound SMS notifications are paused.";
    case "unverified_destination":
      return "Personal mobile number is not yet verified.";
    case "recipient_sms_consent_missing":
      if (member.consentStatus === "revoked" && member.consentRevocationReason === "personal_phone_changed") {
        return "Personal mobile number changed — member must re-authorize SMS alerts.";
      }
      if (member.consentStatus === "revoked" && member.consentRevocationReason === "personal_phone_revoked") {
        return "Personal mobile verification was revoked — member must re-verify and re-authorize.";
      }
      if (member.consentStatus === "withdrawn") {
        return "Member withdrew SMS authorization for this organization.";
      }
      return "Verified mobile on file, but member has not authorized organization SMS alerts.";
    case "recipient_phone_generation_stale":
      return "Personal mobile ownership changed — member must re-authorize SMS alerts.";
    case "recipient_preference_disabled":
      return "Member turned off personal SMS alerts (administrators cannot override opt-out).";
    case "recipient_unauthorized_role":
      return "Only active owners and administrators are eligible for opportunity SMS.";
    default:
      return "Not currently eligible for primary SMS designation.";
  }
}

function statusPillClass(tone: "neutral" | "info" | "success" | "warning" | "danger"): string {
  switch (tone) {
    case "success":
      return "bg-emerald-50 text-emerald-800 border border-emerald-200";
    case "warning":
      return "bg-amber-50 text-amber-900 border border-amber-200";
    case "danger":
      return "bg-red-50 text-red-800 border border-red-200";
    case "info":
      return "bg-blue-50 text-blue-900 border border-blue-200";
    default:
      return "bg-muted text-foreground border border-border";
  }
}

export function SupplierNotificationSettings({
  data,
}: {
  data: SupplierNotificationManagementView;
}) {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean } | null>(null);

  const runAction = (fn: () => Promise<{ message: string; error?: boolean }>) => {
    setFeedback(null);
    startTransition(async () => {
      const result = await fn();
      setFeedback(result);
    });
  };

  const { actor, organizationSms, eligibleMembers, recentActivity } = data;
  const orgSuspended = data.organizationStatus !== "active";

  return (
    <div className="space-y-6">
      {/* Stage 1 Local Simulation Disclosure */}
      <aside
        aria-label="Notification delivery environment"
        className="flex flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50/70 p-4 text-sm text-amber-950 sm:flex-row sm:items-start sm:justify-between"
      >
        <div className="space-y-1">
          <p className="font-semibold">
            {data.localSimulationActive
              ? "Local simulation active — real SMS and email delivery unavailable"
              : "Local simulation disabled — real SMS and email delivery unavailable"}
          </p>
          <p className="text-xs leading-relaxed text-amber-900">
            Stage 1 runs in isolated local simulation only. Simulated provider acceptances confirm queue processing
            and policy enforcement, not delivered handset SMS or external inbox emails.
          </p>
        </div>
        <span className="inline-flex shrink-0 self-start rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-950">
          Stage 1 · Local only
        </span>
      </aside>

      {orgSuspended && (
        <aside
          aria-label="Organization suspended"
          className="flex items-start gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900"
        >
          <AlertTriangle aria-hidden className="mt-0.5 size-5 shrink-0 text-red-700" />
          <div className="space-y-1">
            <p className="font-semibold">Supplier organization suspended</p>
            <p className="text-xs leading-relaxed">
              Outbound opportunity email and SMS notifications are paused while this supplier organization is suspended.
              You may still withdraw your personal SMS authorization or disable preferences below.
            </p>
          </div>
        </aside>
      )}

      {feedback && (
        <div
          role={feedback.error ? "alert" : "status"}
          className={`rounded-xl border p-3.5 text-sm font-medium ${
            feedback.error
              ? "border-red-300 bg-red-50 text-red-900"
              : "border-emerald-300 bg-emerald-50 text-emerald-900"
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Personal Notification Preferences */}
      <section aria-labelledby="personal-notification-preferences" className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
        <div className="space-y-1">
          <h2 id="personal-notification-preferences" className="text-card-title font-title">
            Your notification preferences
          </h2>
          <p className="text-label text-muted-foreground">
            Personal preferences apply only to your account for {data.organizationName}. Account security alerts and
            verification OTPs remain active 24 hours a day and are managed independently.
          </p>
        </div>

        <div className="divide-y">
          {/* In-app notifications */}
          <div className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="flex items-center gap-2 font-semibold text-foreground">
                <Bell aria-hidden className="size-4 text-link" />
                In-app notifications
              </p>
              <p className="text-label text-muted-foreground">
                Always available 24 hours a day inside your supplier portal inbox for authorized opportunities.
              </p>
            </div>
            <span className="inline-flex shrink-0 self-start rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 sm:self-center">
              Always on · 24h
            </span>
          </div>

          {/* Personal Email notifications */}
          <div className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="flex items-center gap-2 font-semibold text-foreground">
                <Mail aria-hidden className="size-4 text-link" />
                Personal email alerts
                <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-foreground">
                  {actor.personalEmailEnabled ? "On" : "Off"}
                </span>
              </p>
              <p className="text-label text-muted-foreground">
                Independent of SMS and quiet hours (24 hours). Sent to your verified account email ({actor.email}).
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={isPending || (orgSuspended && !actor.personalEmailEnabled)}
              className="h-auto min-h-11 whitespace-normal py-2.5 text-center"
              onClick={() =>
                runAction(() =>
                  updateSupplierPersonalPreferenceAction(data.organizationId, "email", !actor.personalEmailEnabled),
                )
              }
            >
              {actor.personalEmailEnabled ? "Turn off email alerts" : "Turn on email alerts"}
            </Button>
          </div>

          {/* Personal SMS preference */}
          <div className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="flex items-center gap-2 font-semibold text-foreground">
                <MessageSquare aria-hidden className="size-4 text-link" />
                Personal SMS preference
                <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-foreground">
                  {actor.personalSmsEnabled ? "Allowed" : "Opted out"}
                </span>
              </p>
              <p className="text-label text-muted-foreground">
                Controls whether you allow opportunity SMS alerts if designated as primary recipient. Administrators
                cannot override a personal opt-out.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={isPending || (orgSuspended && !actor.personalSmsEnabled)}
              className="h-auto min-h-11 whitespace-normal py-2.5 text-center"
              onClick={() =>
                runAction(() =>
                  updateSupplierPersonalPreferenceAction(data.organizationId, "sms", !actor.personalSmsEnabled),
                )
              }
            >
              {actor.personalSmsEnabled ? "Opt out of personal SMS" : "Allow personal SMS"}
            </Button>
          </div>
        </div>
      </section>

      {/* Organization SMS & Primary Recipient Management */}
      <section aria-labelledby="primary-sms-management" className="space-y-5 rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <h2 id="primary-sms-management" className="text-card-title font-title">
              SMS opportunity notifications &amp; primary recipient
            </h2>
            <p className="text-label text-muted-foreground">
              At most one SMS alert is sent per opportunity per supplier organization to one explicitly consenting,
              verified primary recipient. Secondary fallback SMS recipients are not used.
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 self-start rounded-md px-2.5 py-1 text-xs font-semibold ${
              organizationSms.effectiveState === "active"
                ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                : organizationSms.effectiveState === "organization_suspended"
                  ? "border border-red-200 bg-red-50 text-red-800"
                  : "border border-border bg-muted text-foreground"
            }`}
          >
            {organizationSms.effectiveState === "active"
              ? "Organization SMS active (simulated)"
              : organizationSms.effectiveState === "organization_suspended"
                ? "Paused (organization suspended)"
                : organizationSms.effectiveState === "no_primary_designated"
                  ? "Paused (no primary recipient)"
                  : organizationSms.effectiveState === "primary_ineligible"
                    ? "Paused (recipient ineligible)"
                    : "Organization SMS off"}
          </span>
        </div>

        {/* Approved Nepal Time Quiet Hours Policy */}
        <div className="flex items-start gap-3 rounded-lg border bg-muted/40 p-3.5 text-sm">
          <Clock3 aria-hidden className="mt-0.5 size-4 shrink-0 text-link" />
          <div className="space-y-0.5">
            <p className="font-semibold text-foreground">
              Routine SMS delivery window: {data.approvedSmsWindow}
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              SMS alerts generated between 22:00 and 07:00 Nepal Time are deferred until 07:00 NPT if the opportunity
              is still open, or suppressed if it expires first. In-app notices, email alerts, and account verification
              OTPs continue 24 hours a day.
            </p>
          </div>
        </div>

        {/* Organization-Level SMS Toggle */}
        <div className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="font-semibold text-foreground">
              Organization SMS delivery: {organizationSms.enabled ? "Enabled" : "Disabled"}
            </p>
            <p className="text-label text-muted-foreground">
              {organizationSms.enabled
                ? organizationSms.primaryRecipient
                  ? "New matched opportunities will queue one simulated SMS to the active primary recipient during permitted hours."
                  : "Enabled, but paused until an eligible, consenting primary SMS recipient is designated below."
                : organizationSms.primaryRecipient?.canBeDesignated
                  ? "A verified, consenting primary recipient is ready. Enable organization SMS to receive opportunity alerts."
                  : "Designate an eligible, consenting primary SMS recipient first before enabling organization SMS alerts."}
            </p>
          </div>
          {organizationSms.enabled ? (
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              className="h-auto min-h-11 whitespace-normal py-2.5 text-center"
              onClick={() =>
                runAction(() => setOrganizationSmsEnabledAction(data.organizationId, false))
              }
            >
              Disable organization SMS
            </Button>
          ) : (
            <Button
              type="button"
              variant="default"
              disabled={
                isPending ||
                orgSuspended ||
                !organizationSms.primaryRecipient?.canBeDesignated
              }
              className="h-auto min-h-11 whitespace-normal py-2.5 text-center"
              onClick={() =>
                runAction(() => setOrganizationSmsEnabledAction(data.organizationId, true))
              }
            >
              Enable organization SMS
            </Button>
          )}
        </div>

        {/* Current Primary SMS Recipient Card */}
        <div className="space-y-3 rounded-lg border p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <UserCheck aria-hidden className="size-4 text-link" />
              Designated primary SMS recipient
            </h3>
            {organizationSms.primaryRecipient && (
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                className="h-auto min-h-11 whitespace-normal py-2 text-center"
                onClick={() => runAction(() => removePrimarySmsRecipientAction(data.organizationId))}
              >
                Remove primary designation
              </Button>
            )}
          </div>

          {organizationSms.primaryRecipient ? (
            <div className="space-y-1.5 text-sm">
              <p className="font-semibold text-foreground">
                {organizationSms.primaryRecipient.name}{" "}
                <span className="font-normal capitalize text-muted-foreground">
                  ({organizationSms.primaryRecipient.role})
                </span>
              </p>
              <p className="text-label text-muted-foreground">
                Masked mobile:{" "}
                <span className="font-mono font-semibold text-foreground">
                  {organizationSms.primaryRecipient.maskedPhone ?? "Hidden / unverified"}
                </span>{" "}
                · Verification:{" "}
                {organizationSms.primaryRecipient.phoneVerified ? "Verified personal mobile" : "Not verified"}
              </p>
              <p className="text-xs text-muted-foreground">
                {memberEligibilityExplanation(organizationSms.primaryRecipient)}
              </p>
            </div>
          ) : (
            <p className="text-label text-muted-foreground">
              No primary SMS recipient is currently designated. Choose an eligible, consenting owner or administrator
              below, or authorize and designate yourself.
            </p>
          )}
        </div>

        {/* Your Personal Mobile Consent Card */}
        <div className="space-y-3 rounded-lg border border-dashed p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <ShieldCheck aria-hidden className="size-4 text-link" />
            Your personal mobile authorization for {data.organizationName}
          </h3>

          {actor.phoneStatus === "missing" || actor.phoneStatus === "unverified" ? (
            <div className="space-y-2 text-sm">
              <p className="text-label text-muted-foreground">
                Your personal account does not have a verified mobile number yet. Verify your personal mobile once in
                your account — you will not need a second OTP to authorize it here afterward.
              </p>
              <PrivateLink
                href="/verify-phone"
                className="focus-ring inline-flex min-h-11 items-center font-semibold text-link underline"
              >
                Verify your personal mobile number
              </PrivateLink>
            </div>
          ) : actor.consentStatus === "authorized" && actor.consentGenerationCurrent ? (
            <div className="space-y-3 text-sm">
              <div className="flex items-start gap-2 text-emerald-800">
                <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0" />
                <p>
                  You authorized <span className="font-mono font-semibold">{actor.maskedPhone}</span> for{" "}
                  {data.organizationName} SMS alerts
                  {actor.phoneStatus === "pending_replacement"
                    ? " (note: a personal mobile replacement is pending verification in Account security)."
                    : "."}
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                {!actor.isPrimaryRecipient && data.canManageOrgSms && actor.personalSmsEnabled && (
                  <Button
                    type="button"
                    variant="default"
                    disabled={isPending}
                    className="h-auto min-h-11 whitespace-normal py-2.5 text-center"
                    onClick={() =>
                      runAction(() =>
                        designatePrimarySmsRecipientAction(data.organizationId, actor.userId),
                      )
                    }
                  >
                    {organizationSms.primaryRecipient
                      ? "Replace primary with myself"
                      : "Designate myself as primary SMS recipient"}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={isPending}
                  className="h-auto min-h-11 whitespace-normal py-2.5 text-center"
                  onClick={() => runAction(() => withdrawPersonalSmsConsentAction(data.organizationId))}
                >
                  Withdraw my SMS authorization
                </Button>
                <PrivateLink
                  href="/account/security"
                  className="focus-ring inline-flex min-h-11 items-center px-2 text-label font-semibold text-link"
                >
                  Manage personal mobile in Account security
                </PrivateLink>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <p className="text-label text-muted-foreground">
                Verified personal mobile on file:{" "}
                <span className="font-mono font-semibold text-foreground">{actor.maskedPhone}</span>.{" "}
                {actor.consentStatus === "revoked" && actor.consentRevocationReason === "personal_phone_changed"
                  ? "Your previous SMS authorization was automatically revoked when your personal mobile number changed."
                  : actor.consentStatus === "revoked" && actor.consentRevocationReason === "personal_phone_revoked"
                    ? "Your previous SMS authorization was revoked because personal mobile verification changed."
                    : actor.consentStatus === "withdrawn"
                      ? "You previously withdrew SMS authorization for this organization."
                      : "Personal mobile verification does not automatically enroll you in supplier SMS alerts. Authorize below to make your verified mobile eligible without another OTP."}
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <Button
                  type="button"
                  variant="default"
                  disabled={isPending || !actor.canAuthorizeOwnSms}
                  className="h-auto min-h-11 whitespace-normal py-2.5 text-center"
                  onClick={() => runAction(() => authorizePersonalSmsConsentAction(data.organizationId))}
                >
                  Authorize my verified mobile for SMS alerts
                </Button>
                <PrivateLink
                  href="/account/security"
                  className="focus-ring inline-flex min-h-11 items-center px-2 text-label font-semibold text-link"
                >
                  Account security
                </PrivateLink>
              </div>
            </div>
          )}
        </div>

        {/* Team Member Eligibility & Designation List */}
        <div className="space-y-3">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-foreground">
              Authorized team members (owners &amp; administrators)
            </h3>
            <p className="text-xs text-muted-foreground">
              Only active owners and administrators who have verified their personal mobile and explicitly authorized
              organization SMS alerts can be designated. Complete phone numbers belonging to other members are never
              displayed.
            </p>
          </div>
          <ul className="divide-y rounded-lg border">
            {eligibleMembers.map((member) => (
              <li
                key={member.userId}
                className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-foreground">
                      {member.name}
                      {member.isCurrentUser ? " (You)" : ""}
                    </p>
                    <span className="rounded bg-muted px-2 py-0.5 text-xs capitalize text-muted-foreground">
                      {member.role}
                    </span>
                    {member.isPrimaryRecipient && (
                      <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                        Primary SMS recipient
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {member.maskedPhone ? (
                      <>
                        Masked mobile: <span className="font-mono text-foreground">{member.maskedPhone}</span> ·{" "}
                      </>
                    ) : null}
                    {memberEligibilityExplanation(member)}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {member.isPrimaryRecipient ? (
                    <span className="text-xs font-semibold text-emerald-800">Active primary</span>
                  ) : member.canBeDesignated && data.canManageOrgSms ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isPending}
                      className="h-auto min-h-11 whitespace-normal py-2 text-center"
                      onClick={() =>
                        runAction(() =>
                          designatePrimarySmsRecipientAction(data.organizationId, member.userId),
                        )
                      }
                    >
                      {organizationSms.primaryRecipient ? "Replace primary recipient" : "Designate as primary"}
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">Unavailable for designation</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Recent Sanitized Delivery Activity */}
      <section aria-labelledby="recent-delivery-activity" className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
        <div className="space-y-1">
          <h2 id="recent-delivery-activity" className="text-card-title font-title">
            Recent notification delivery activity
          </h2>
          <p className="text-label text-muted-foreground">
            Privacy-safe status of recent email and SMS notification jobs for {data.organizationName}. In Stage 1,
            accepted entries reflect isolated local simulation rather than real external delivery.
          </p>
        </div>

        {!recentActivity.length ? (
          <p className="text-label text-muted-foreground">
            No email or SMS notification jobs have been recorded for this organization yet.
          </p>
        ) : (
          <ul className="divide-y">
            {recentActivity.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-muted px-2 py-0.5 text-xs font-semibold uppercase text-foreground">
                      {item.channel}
                    </span>
                    <span className={`rounded px-2 py-0.5 text-xs font-semibold ${statusPillClass(item.statusTone)}`}>
                      {item.statusLabel}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Opportunity {item.opportunityId.slice(0, 8)}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {item.statusDetail}
                    {item.suppressionReason ? ` Reason: ${readableCode(item.suppressionReason)}.` : ""}
                    {item.lastFailureCode ? ` Detail: ${readableCode(item.lastFailureCode)}.` : ""}
                  </p>
                </div>
                <p className="shrink-0 text-xs text-muted-foreground">
                  {new Date(item.updatedAt).toLocaleString("en-US", {
                    timeZone: "Asia/Kathmandu",
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}{" "}
                  NPT
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
