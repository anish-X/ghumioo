"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { FoundationError } from "@/server/auth/authorization";
import { operatorSecurityLink } from "@/server/auth/return-path";
import { requestsPath } from "@/features/travel-requests/planning";
import { publicationPath, reviewAnonymousOffer } from "./publication";
import { changeQuotationOversight } from "./oversight";

export async function submitQuotationDecision(command: {id: string; version: number; sequence: number;
  action: "hold" | "reject" | "release" | "suspend"}, _state: AccountFormState, form: FormData): Promise<AccountFormState> {
  try {
    await changeQuotationOversight(await headers(), { ...command, reason: form.get("reason") });
  } catch (error) {
    if (error instanceof FoundationError) {
      return {
        message: error.message,
        error: true,
        ...(error.code === "operator_mfa"
          ? { reverifyHref: operatorSecurityLink(`${publicationPath}/${command.id}`, error.reason ?? "recent") }
          : {}),
      };
    }
    console.error("Quotation oversight decision failed.");
    return { message: "The decision could not be saved. Try again.", error: true };
  }
  revalidatePath(publicationPath, "layout");
  revalidatePath(requestsPath, "layout");
  return { message: "Decision saved." };
}

export async function submitOfferReview(command: {
  sourceId: string; version: number; decision: "publish" | "hold" | "reject" | "unpublish";
}): Promise<AccountFormState> {
  try {
    await reviewAnonymousOffer(await headers(), command);
  } catch (error) {
    if (error instanceof FoundationError) {
      return {
        message: error.message,
        error: true,
        ...(error.code === "operator_mfa"
          ? { reverifyHref: operatorSecurityLink(`${publicationPath}/${command.sourceId}`, error.reason ?? "recent") }
          : {}),
      };
    }
    console.error("Anonymous offer review failed.");
    return { message: "The review could not be saved. Reload and try again.", error: true };
  }
  revalidatePath(publicationPath, "layout");
  revalidatePath(requestsPath, "layout");
  return { message: "Review decision saved." };
}
