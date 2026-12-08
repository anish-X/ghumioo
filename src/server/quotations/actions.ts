"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { quotationPath, type QuotationErrors } from "@/features/quotations/contract";
import { FoundationError } from "@/server/auth/authorization";
import { writeQuotation } from "./quotations";

type DraftFormState = AccountFormState & { errors?: QuotationErrors };

function failure(error: unknown): AccountFormState {
  if (error instanceof FoundationError) return { error: true, message: error.message };
  console.error("Quotation operation failed.");
  return { error: true, message: "The quotation change couldn’t be saved. Try again." };
}

export async function saveQuotationDraft(organizationId: string, opportunityId: string, editVersion: number, _state: DraftFormState, fields: FormData): Promise<DraftFormState> {
  const intent = fields.get("intent");
  const payload = fields.get("draft");
  if ((intent !== "save" && intent !== "review") || typeof payload !== "string" || payload.length > 12_000) {
    return { error: true, message: "Check the quotation fields." };
  }
  let draft: unknown;
  try {
    draft = JSON.parse(payload);
  } catch {
    return { error: true, message: "Check the quotation fields." };
  }
  try {
    const result = await writeQuotation(await headers(), { organizationId, opportunityId, intent, editVersion, draft });
    if (result.errors) return { error: true, message: "Check the highlighted fields before reviewing.", errors: result.errors };
  } catch (error) {
    return failure(error);
  }
  redirect(quotationPath(organizationId, opportunityId) + (intent === "review" ? "?view=review" : ""));
}

export async function quotationCommand(organizationId: string, opportunityId: string, command: unknown): Promise<AccountFormState> {
  try {
    const input = typeof command === "object" && command !== null ? { ...command, organizationId, opportunityId } : null;
    await writeQuotation(await headers(), input);
  } catch (error) {
    return failure(error);
  }
  redirect(quotationPath(organizationId, opportunityId));
}
