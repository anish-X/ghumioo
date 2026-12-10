"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { matchingPath } from "@/features/opportunities/contract";
import { requestsPath } from "@/features/travel-requests/planning";
import { FoundationError } from "@/server/auth/authorization";
import { operatorSecurityLink } from "@/server/auth/return-path";
import { changeOpportunityConsent } from "./consent";
import { createOpportunityGrant, revokeOpportunityGrant } from "./operations";

function failed(error: unknown, returnTo?: string): AccountFormState {
  if (error instanceof FoundationError) {
    return {
      error: true,
      message: error.message,
      ...(error.code === "operator_mfa" && returnTo
        ? { reverifyHref: operatorSecurityLink(returnTo, error.reason ?? "recent") }
        : {}),
    };
  }
  console.error("Opportunity operation failed.");
  return { error: true, message: "This change couldn’t be saved. Try again." };
}

export async function saveOpportunityConsent(id: string, revision: number, decision: "agree" | "withdraw", policy: string,
  _state: AccountFormState, form: FormData): Promise<AccountFormState> {
  if (decision === "agree" && form.get("consent") !== policy) {
    return { error: true, message: "Confirm the sharing terms to continue." };
  }
  try {
    await changeOpportunityConsent(await headers(), { id, revision, decision, policy });
    revalidatePath(`${requestsPath}/${id}`);
    return { message: decision === "agree" ? "Consent recorded." : "Consent withdrawn." };
  } catch (error) {
    return failed(error);
  }
}

export async function grantTestOpportunity(requestId: string, revision: number, category: string, organizationId: string): Promise<AccountFormState> {
  try {
    await createOpportunityGrant(await headers(), { requestId, revision, category, organizationId });
    revalidatePath(`${matchingPath}/${requestId}`);
    return { message: "Test opportunity created." };
  } catch (error) {
    return failed(error, `${matchingPath}/${requestId}`);
  }
}

export async function revokeTestOpportunity(requestId: string, id: string): Promise<AccountFormState> {
  try {
    await revokeOpportunityGrant(await headers(), requestId, id);
    revalidatePath(`${matchingPath}/${requestId}`);
    return { message: "Opportunity revoked." };
  } catch (error) {
    return failed(error, `${matchingPath}/${requestId}`);
  }
}
