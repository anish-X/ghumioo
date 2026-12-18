"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import type { CategoryId } from "@/config/categories";
import { supplierListingTemplates, tourCategory } from "@/features/listings/supplier-listing";
import { supplierPath } from "@/features/supplier-onboarding/application";
import { FoundationError } from "@/server/auth/authorization";
import { operatorSecurityLink } from "@/server/auth/return-path";
import { saveSupplierListingDraft } from "./supplier-drafts";
import { reviewSupplierListing, submitSupplierListing, listingReviewPath } from "./supplier-listing-review";

export async function saveListingDraft(
  organization: string, listing: string, version: number, category: CategoryId, _previous: AccountFormState, form: FormData,
): Promise<AccountFormState> {
  let id: string;
  try {
    const dates = form.get("dates");
    const photos = [1, 2, 3].flatMap((index) => {
      const src = form.get(`photo-${index}`);
      const alt = form.get(`photo-alt-${index}`);
      return src || alt ? [{ src, alt }] : [];
    });
    const specifics = category === tourCategory ? {
      durationMinutes: form.get("durationMinutes"), maxGuests: form.get("maxGuests"),
      meetingPoint: form.get("meetingPoint"), itinerary: form.get("itinerary"), inclusions: form.get("inclusions"),
      exclusions: form.get("exclusions") || undefined, activity: form.get("activity") || undefined,
    } : {
      details: Object.fromEntries(supplierListingTemplates[category].fields.flatMap(({ key }) => {
        const value = form.get(key);
        return value ? [[key, value]] : [];
      })),
    };
    id = await saveSupplierListingDraft(await headers(), organization, listing, version, category, {
      title: form.get("title"), destination: form.get("destination"),
      description: form.get("description") || undefined, priceNpr: form.get("priceNpr") || undefined,
      dates: typeof dates === "string" && dates.trim() ? dates.trim().split(/\s+/) : undefined,
      photos: photos.length ? photos : undefined,
      ...specifics,
    });
  } catch (error) {
    if (error instanceof FoundationError) return { error: true, message: error.message };
    console.error("Supplier listing draft save failed.");
    return { error: true, message: "The draft could not be saved. Try again." };
  }
  redirect(`${supplierPath(organization)}/listings?edit=${id}&saved=1`);
}

export async function submitListingDraft(organization: string, listing: string, version: number): Promise<AccountFormState> {
  try {
    await submitSupplierListing(await headers(), organization, listing, version);
  } catch (error) {
    if (error instanceof FoundationError) return { error: true, message: error.message };
    console.error("Supplier listing submission failed.");
    return { error: true, message: "The listing could not be submitted. Try again." };
  }
  redirect(`${supplierPath(organization)}/listings?edit=${listing}`);
}

export async function decideListingRevision(
  listing: string, version: number, decision: string, _previous: AccountFormState, form: FormData,
): Promise<AccountFormState> {
  try {
    await reviewSupplierListing(await headers(), listing, version, decision, form.get("feedback"));
  } catch (error) {
    if (error instanceof FoundationError) return { error: true, message: error.message,
      ...(error.code === "operator_mfa" && { reverifyHref: operatorSecurityLink(`${listingReviewPath}?listing=${listing}`, error.reason ?? "recent") }) };
    console.error("Supplier listing review failed.");
    return { error: true, message: "The review decision could not be saved. Try again." };
  }
  redirect(decision === "published" ? `${listingReviewPath}?listing=${listing}` : listingReviewPath);
}
