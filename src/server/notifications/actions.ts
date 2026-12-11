"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { FoundationError } from "@/server/auth/authorization";
import { operatorSecurityLink } from "@/server/auth/return-path";
import { notificationOperationsPath } from "./diagnostics";
import {
  authorizePersonalSmsConsent,
  designatePrimarySmsRecipient,
  removePrimarySmsRecipient,
  setOrganizationSmsEnabled,
  updateSupplierPersonalPreference,
  withdrawPersonalSmsConsent,
} from "./management";
import { resolveAmbiguousNotification } from "./worker";

function supplierNotificationsPath(orgId: string) {
  return `/supplier/${orgId}/notifications`;
}

export async function updateSupplierPersonalPreferenceAction(
  orgId: string,
  channel: "email" | "sms",
  enabled: boolean,
): Promise<AccountFormState> {
  try {
    await updateSupplierPersonalPreference(await headers(), orgId, { channel, enabled });
    revalidatePath(supplierNotificationsPath(orgId));
    return {
      message: `${channel === "email" ? "Email" : "Personal SMS"} notifications turned ${enabled ? "on" : "off"}.`,
    };
  } catch (error) {
    return {
      error: true,
      message: error instanceof FoundationError ? error.message : "Could not update your notification preference.",
    };
  }
}

export async function authorizePersonalSmsConsentAction(orgId: string): Promise<AccountFormState> {
  try {
    const result = await authorizePersonalSmsConsent(await headers(), orgId);
    revalidatePath(supplierNotificationsPath(orgId));
    return {
      message: `Authorized ${result.maskedPhone} for organization SMS alerts. Your personal mobile is now eligible for primary designation.`,
    };
  } catch (error) {
    return {
      error: true,
      message: error instanceof FoundationError ? error.message : "Could not authorize your personal mobile number.",
    };
  }
}

export async function withdrawPersonalSmsConsentAction(orgId: string): Promise<AccountFormState> {
  try {
    await withdrawPersonalSmsConsent(await headers(), orgId);
    revalidatePath(supplierNotificationsPath(orgId));
    return {
      message: "Withdrew SMS authorization for this organization. Any active primary designation for your account has been removed.",
    };
  } catch (error) {
    return {
      error: true,
      message: error instanceof FoundationError ? error.message : "Could not withdraw your SMS authorization.",
    };
  }
}

export async function designatePrimarySmsRecipientAction(
  orgId: string,
  targetUserId: string,
  enableOrgSms?: boolean,
): Promise<AccountFormState> {
  try {
    const result = await designatePrimarySmsRecipient(await headers(), orgId, {
      targetUserId,
      ...(enableOrgSms !== undefined ? { enableOrgSms } : {}),
    });
    revalidatePath(supplierNotificationsPath(orgId));
    return {
      message: `Primary SMS recipient updated (${result.maskedPhone}). Existing queued SMS notifications retain their original recipient and fail closed if no longer authorized.`,
    };
  } catch (error) {
    return {
      error: true,
      message: error instanceof FoundationError ? error.message : "Could not update the primary SMS recipient.",
    };
  }
}

export async function removePrimarySmsRecipientAction(orgId: string): Promise<AccountFormState> {
  try {
    await removePrimarySmsRecipient(await headers(), orgId);
    revalidatePath(supplierNotificationsPath(orgId));
    return {
      message: "Primary SMS recipient designation removed. Future opportunity SMS alerts are paused until a new eligible recipient is designated.",
    };
  } catch (error) {
    return {
      error: true,
      message: error instanceof FoundationError ? error.message : "Could not remove the primary SMS recipient.",
    };
  }
}

export async function setOrganizationSmsEnabledAction(
  orgId: string,
  enabled: boolean,
): Promise<AccountFormState> {
  try {
    await setOrganizationSmsEnabled(await headers(), orgId, { enabled });
    revalidatePath(supplierNotificationsPath(orgId));
    return {
      message: enabled
        ? "Organization SMS opportunity notifications enabled (local simulation active; real delivery unavailable)."
        : "Organization SMS opportunity notifications disabled. Email and in-app notifications remain independent.",
    };
  } catch (error) {
    return {
      error: true,
      message: error instanceof FoundationError ? error.message : "Could not update organization SMS status.",
    };
  }
}

export async function resolveAmbiguousNotificationAction(input: {
  jobId: string;
  decision: "authorize_resend" | "mark_failed_terminal";
  note: string;
  expectedFencingToken: number;
}): Promise<AccountFormState> {
  const returnPath = `${notificationOperationsPath}?job=${encodeURIComponent(input.jobId)}`;
  try {
    await resolveAmbiguousNotification(await headers(), input);
    revalidatePath(notificationOperationsPath);
    return {
      message:
        input.decision === "mark_failed_terminal"
          ? "Quarantined notification job permanently abandoned and audited."
          : "Simulated email resend authorized and audited.",
    };
  } catch (error) {
    return {
      error: true,
      message: error instanceof FoundationError ? error.message : "Could not resolve the quarantined notification job.",
      ...(error instanceof FoundationError && error.code === "operator_mfa"
        ? { reverifyHref: operatorSecurityLink(returnPath, error.reason ?? "recent") }
        : {}),
    };
  }
}
