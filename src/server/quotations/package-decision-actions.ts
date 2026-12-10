"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { consumerQuotationCategories } from "@/config/category-capabilities";
import { quotationPath } from "@/features/quotations/contract";
import { packageComparisonPath } from "@/features/quotations/package";
import { requestsPath } from "@/features/travel-requests/planning";
import { FoundationError } from "@/server/auth/authorization";
import { UnknownCommitOutcomeError } from "@/server/database/connection";
import { respondToPackageAvailability, writeCustomerPackageDecision } from "./package-acceptance";

function failure(error: unknown): AccountFormState {
  if (error instanceof FoundationError) return { error:true,message:error.message };
  if (error instanceof UnknownCommitOutcomeError) return { error:true,message:"Reload this page to check whether the package change was saved." };
  console.error("Package decision failed.");
  return { error:true,message:"The package change couldn’t be saved. Reload and try again." };
}

type CustomerCommand = { requestId: string; revision: number; reference: string; version: number; intent: "select" | "request_availability" | "accept" };

export async function customerPackageDecision(command: CustomerCommand, _state: AccountFormState, form: FormData): Promise<AccountFormState> {
  try {
    await writeCustomerPackageDecision(await headers(),{
      ...command,...(command.intent === "accept" ? { complete:form.get("complete") === "on" } : {}),
    });
  } catch (error) {
    return failure(error);
  }
  const path = packageComparisonPath(command.requestId);
  revalidatePath(path);
  if (command.intent === "accept") revalidatePath(`${requestsPath}/${command.requestId}`);
  redirect(path + (command.intent === "accept" ? "#accepted-package" : "#package-selection"));
}

export async function supplierPackageDecision(organizationId: string, opportunityId: string, version: number,
  outcome: "confirmed" | "declined", _state: AccountFormState, form: FormData): Promise<AccountFormState> {
  try {
    const schedules = Object.fromEntries(consumerQuotationCategories.flatMap(category => {
      const start = form.get(`${category}-start`);
      const end = form.get(`${category}-end`);
      return start !== null || end !== null ? [[category,{ start,end }]] : [];
    }));
    await respondToPackageAvailability(await headers(),{ organizationId,opportunityId,version,outcome,schedules });
  } catch (error) {
    return failure(error);
  }
  const path = quotationPath(organizationId,opportunityId);
  revalidatePath(path);
  redirect(path + "#package-availability");
}
