"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { supplierPath } from "@/features/supplier-onboarding/application";
import { FoundationError } from "@/server/auth/authorization";
import { saveSupplierTourDraft } from "./supplier-drafts";

export async function saveTourDraft(
  organization: string, listing: string, version: number, _previous: AccountFormState, form: FormData,
): Promise<AccountFormState> {
  let id: string;
  try {
    id = await saveSupplierTourDraft(await headers(), organization, listing, version, {
      title: form.get("title"), destination: form.get("destination"),
      durationMinutes: form.get("durationMinutes"), maxGuests: form.get("maxGuests"),
      meetingPoint: form.get("meetingPoint"), itinerary: form.get("itinerary"), inclusions: form.get("inclusions"),
    });
  } catch (error) {
    if (error instanceof FoundationError) return { error: true, message: error.message };
    console.error("Supplier listing draft save failed.");
    return { error: true, message: "The draft could not be saved. Try again." };
  }
  redirect(`${supplierPath(organization)}/listings?edit=${id}&saved=1`);
}
