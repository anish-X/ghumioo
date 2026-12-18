"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { applicationPath } from "@/features/supplier-onboarding/application";
import { FoundationError } from "@/server/auth/authorization";
import { parseRequiredMobileOrThrow, updateUnverifiedPhone } from "@/server/auth/phone-verification";
import { operatorSecurityLink } from "@/server/auth/return-path";
import { readApplicantApplication } from "./applications";
import { supplierVoicePilotApplication, supplierVoiceReviewPath } from "./config";
import { confirmSupplierVoiceCall, requestSupplierVoiceCode } from "./voice-verification";

function errorState(error: unknown): AccountFormState {
  if (!(error instanceof FoundationError)) {
    console.error("Supplier voice verification operation failed.");
    return { error: true, message: "The request couldn’t be completed. Try again." };
  }
  return {
    error: true,
    message: error.message,
    ...(error.code === "operator_mfa" ? { reverifyHref: operatorSecurityLink(supplierVoiceReviewPath, "recent") } : {}),
  };
}

export async function issueSupplierVoiceCode(applicationId: string): Promise<AccountFormState> {
  try {
    const code = await requestSupplierVoiceCode(await headers(), applicationId);
    return { code, message: "This code expires in five minutes." };
  } catch (error) {
    return errorState(error);
  }
}

export async function saveSupplierVoicePhone(applicationId: string, _state: AccountFormState, form: FormData): Promise<AccountFormState> {
  try {
    if (supplierVoicePilotApplication() !== applicationId) throw new FoundationError("missing", "Supplier voice verification is unavailable.");
    const request = await headers();
    await readApplicantApplication(request, applicationId);
    await updateUnverifiedPhone(request, parseRequiredMobileOrThrow(form.get("phone")));
    revalidatePath(applicationPath(applicationId));
    return { message: "Mobile number saved." };
  } catch (error) {
    return errorState(error);
  }
}

export async function recordSupplierVoiceProof(challenge: string, _state: AccountFormState, form: FormData): Promise<AccountFormState> {
  try {
    const issue = await confirmSupplierVoiceCall(await headers(), { challenge, code: form.get("code"), called: form.get("called") });
    if (issue) return { message: issue, error: true };
    const applicationId = supplierVoicePilotApplication();
    if (applicationId) revalidatePath(applicationPath(applicationId));
    revalidatePath(supplierVoiceReviewPath);
    return { message: "Supplier mobile number verified." };
  } catch (error) {
    return errorState(error);
  }
}
