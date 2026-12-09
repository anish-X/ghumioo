"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { quotationPath } from "@/features/quotations/contract";
import { FoundationError } from "@/server/auth/authorization";
import { writePackageQuotation } from "./package-quotations";

function failure(error: unknown): AccountFormState {
  if (error instanceof FoundationError) return { error:true, message:error.message };
  console.error("Package quotation operation failed.");
  return { error:true, message:"The quotation change couldn’t be saved. Reload and try again." };
}

export async function editPackageDraft(organizationId: string, opportunityId: string, editVersion: number, _state: AccountFormState, form: FormData): Promise<AccountFormState> {
  const intent = form.get("intent");
  const payload = form.get("draft");
  if ((intent !== "save" && intent !== "review") || typeof payload !== "string" || payload.length > 4096) {
    return { error:true, message:"Check the package quotation fields." };
  }
  let draft: unknown;
  try {
    draft = JSON.parse(payload);
  } catch {
    return { error:true, message:"Check the package quotation fields." };
  }
  try {
    await writePackageQuotation(await headers(),{ organizationId,opportunityId,editVersion,intent,draft });
  } catch (error) {
    return failure(error);
  }
  redirect(quotationPath(organizationId,opportunityId) + (intent === "review" ? "?view=review" : ""));
}

type Command = { intent: "start" } | { intent: "submit"; editVersion: number } |
  { intent: "revise" | "withdraw"; editVersion: number; version: number };

export async function packageQuotationCommand(organizationId: string, opportunityId: string, command: Command, _state: AccountFormState, form: FormData): Promise<AccountFormState> {
  try {
    await writePackageQuotation(await headers(),{
      ...command, organizationId, opportunityId, ...(command?.intent === "submit" ? { complete:form.get("complete") === "on" } : {}),
    });
  } catch (error) {
    return failure(error);
  }
  redirect(quotationPath(organizationId,opportunityId));
}
