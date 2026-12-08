"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import type { AvailabilityDecision } from "@/features/quotations/acceptance";
import { tripReviewPath } from "@/features/quotations/acceptance";
import { quotationPath } from "@/features/quotations/contract";
import { requestsPath } from "@/features/travel-requests/planning";
import { FoundationError } from "@/server/auth/authorization";
import { changeConsumerOffer, chooseConsumerOffer, respondToAvailability } from "./acceptance";

function failure(error: unknown): AccountFormState {
  if (error instanceof FoundationError) return { message:error.message,error:true };
  console.error("Marketplace offer selection operation failed.");
  return {message:"We couldn’t save this change. Try again.",error:true};
}

export async function chooseOffer(request: string, revision: number, offer: string, version: number) {
  try {
    await chooseConsumerOffer(await headers(),{request,revision,offer,version});
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`${requestsPath}/${request}`);
  return {message:"",destination:tripReviewPath(request)};
}

export async function changeOfferChoice(request: string, choice: string, intent: "cancel" | "accept" | "request_availability", _state?: AccountFormState, form?: FormData) {
  try {
    const dates = intent === "request_availability" && form ? {
      start:form.get("start"),end:form.get("end") || form.get("start"),
    } : undefined;
    await changeConsumerOffer(await headers(),{request,choice,intent,...dates});
  } catch (error) {
    return failure(error);
  }
  revalidatePath(tripReviewPath(request));
  revalidatePath(`${requestsPath}/${request}`);
  return intent === "request_availability" ? {message:"Saved."} : {message:"",destination:tripReviewPath(request)};
}

export async function respondAvailability(org: string, opportunity: string, choice: string, outcome: AvailabilityDecision) {
  try {
    await respondToAvailability(await headers(),{org,opportunity,choice,outcome});
  } catch (error) {
    return failure(error);
  }
  revalidatePath(quotationPath(org,opportunity));
  return {message:"Response saved."};
}
