"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { supplierPath } from "@/features/supplier-onboarding/application";
import { FoundationError } from "@/server/auth/authorization";
import { operatorSecurityLink } from "@/server/auth/return-path";
import { saveSupplierTourDraft } from "./supplier-drafts";
import { reviewSupplierTour, submitSupplierTour, tourReviewPath } from "./supplier-tour-review";

export async function saveTourDraft(
  organization: string, listing: string, version: number, _previous: AccountFormState, form: FormData,
): Promise<AccountFormState> {
  let id: string;
  try {
    const dates = form.get("dates");
    const photos = [1, 2, 3].flatMap((index) => {
      const src = form.get(`photo-${index}`);
      const alt = form.get(`photo-alt-${index}`);
      return src || alt ? [{ src, alt }] : [];
    });
    id = await saveSupplierTourDraft(await headers(), organization, listing, version, {
      title: form.get("title"), destination: form.get("destination"),
      durationMinutes: form.get("durationMinutes"), maxGuests: form.get("maxGuests"),
      meetingPoint: form.get("meetingPoint"), itinerary: form.get("itinerary"), inclusions: form.get("inclusions"),
      description: form.get("description") || undefined, exclusions: form.get("exclusions") || undefined,
      priceNpr: form.get("priceNpr") || undefined, activity: form.get("activity") || undefined,
      dates: typeof dates === "string" && dates.trim() ? dates.trim().split(/\s+/) : undefined,
      photos: photos.length ? photos : undefined,
    });
  } catch (error) {
    if (error instanceof FoundationError) return { error: true, message: error.message };
    console.error("Supplier listing draft save failed.");
    return { error: true, message: "The draft could not be saved. Try again." };
  }
  redirect(`${supplierPath(organization)}/listings?edit=${id}&saved=1`);
}

export async function submitTourDraft(organization: string, listing: string, version: number): Promise<AccountFormState> {
  try {
    await submitSupplierTour(await headers(), organization, listing, version);
  } catch (error) {
    if (error instanceof FoundationError) return { error: true, message: error.message };
    console.error("Supplier tour submission failed.");
    return { error: true, message: "The listing could not be submitted. Try again." };
  }
  redirect(`${supplierPath(organization)}/listings?edit=${listing}`);
}

export async function decideTourRevision(
  listing: string, version: number, decision: string, _previous: AccountFormState, form: FormData,
): Promise<AccountFormState> {
  try {
    await reviewSupplierTour(await headers(), listing, version, decision, form.get("feedback"));
  } catch (error) {
    if (error instanceof FoundationError) return { error: true, message: error.message,
      ...(error.code === "operator_mfa" && { reverifyHref: operatorSecurityLink(`${tourReviewPath}?listing=${listing}`, error.reason ?? "recent") }) };
    console.error("Supplier tour review failed.");
    return { error: true, message: "The review decision could not be saved. Try again." };
  }
  redirect(decision === "published" ? `${tourReviewPath}?listing=${listing}` : tourReviewPath);
}
