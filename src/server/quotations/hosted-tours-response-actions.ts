"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { consumerQuotationCategories } from "@/config/category-capabilities";
import { quotationPath } from "@/features/quotations/contract";
import { customerOfferPath } from "@/features/quotations/customer-comparison";
import { FoundationError } from "@/server/auth/authorization";
import { UnknownCommitOutcomeError } from "@/server/database/connection";
import { handleHostedToursResponse, requestHostedToursResponse } from "./hosted-tours-traveller-response";

function failure(error: unknown): AccountFormState {
  if (error instanceof UnknownCommitOutcomeError) {
    return { error:true,message:"Reload the page to check whether the response was saved." };
  }
  if (error instanceof FoundationError && error.code === "invalid") return { error:true,message:error.message };
  if (error && typeof error === "object" && "code" in error) {
    if (error.code === "22023") return { error:true,message:"Use future service dates matching the requested duration and itinerary." };
    if (error.code === "23505") return { error:true,message:"This response has already been handled. Reload to see its current status." };
  }
  return { error:true,message:"The response could not be saved. Reload to check whether this offer is still available." };
}

export async function sendHostedToursResponse(input: {
  requestId:string; revision:number; reference:string; version:number; kind:"follow_up" | "reconfirmation";
}): Promise<AccountFormState> {
  try {
    await requestHostedToursResponse(await headers(),input);
  } catch (error) {
    return failure(error);
  }
  revalidatePath(customerOfferPath(input.requestId,input.reference,input.version));
  return { message:"Your nonbinding request is saved." };
}

export async function answerHostedToursResponse(input: {
  organizationId:string; opportunityId:string; version:number; outcome:"acknowledged" | "confirmed" | "declined";
}, _state: AccountFormState, form: FormData): Promise<AccountFormState> {
  const schedules = Object.fromEntries(consumerQuotationCategories.flatMap(category => {
    const start = form.get(`${category}-start`);
    const end = form.get(`${category}-end`);
    return start !== null || end !== null ? [[category,{ start,end }]] : [];
  }));
  try {
    await handleHostedToursResponse(await headers(),{ ...input,schedules });
  } catch (error) {
    return failure(error);
  }
  revalidatePath(quotationPath(input.organizationId,input.opportunityId));
  return { message:"Your response is saved." };
}
