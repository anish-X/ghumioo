"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { FoundationError } from "@/server/auth/authorization";
import { operatorSecurityLink } from "@/server/auth/return-path";
import { changeMarketplaceInbox, geographicOperationsPath, retryGeographicMatch, revokeFixtureLocation } from "./workspaces";
import {
  closeSupplierBranch,
  reviewReferencePlace,
  reviewSupplierBranch,
  saveSupplierBranchDraft,
  searchSupplierReferencePlaces,
  submitSupplierBranch,
  type ReferencePlaceOption,
} from "./locations";

export async function retryFixtureJob(id: string): Promise<AccountFormState> {
  try {
    await retryGeographicMatch(await headers(), id);
    revalidatePath(geographicOperationsPath);
    return { message: "Retry queued." };
  } catch (error) {
    return {
      error: true,
      message: error instanceof FoundationError ? error.message : "Retry could not be queued.",
      ...(error instanceof FoundationError && error.code === "operator_mfa"
        ? { reverifyHref: operatorSecurityLink(geographicOperationsPath, error.reason ?? "required") }
        : {}),
    };
  }
}

export async function updateFixtureInbox(orgId: string, input: unknown): Promise<AccountFormState> {
  try {
    await changeMarketplaceInbox(await headers(), orgId, input);
    revalidatePath(`/supplier/${orgId}/notifications`);
    return { message: "Saved." };
  } catch (error) {
    return { error: true, message: error instanceof FoundationError ? error.message : "This change could not be saved." };
  }
}

export async function revokeGeographicLocation(id: string): Promise<AccountFormState> {
  try {
    await revokeFixtureLocation(await headers(), id);
    revalidatePath(geographicOperationsPath);
    return { message: "Location revoked." };
  } catch (error) {
    return {
      error: true,
      message: error instanceof FoundationError ? error.message : "This location could not be revoked.",
      ...(error instanceof FoundationError && error.code === "operator_mfa"
        ? { reverifyHref: operatorSecurityLink(geographicOperationsPath, error.reason ?? "recent") }
        : {}),
    };
  }
}

export async function searchSupplierReferencePlacesAction(
  orgId: string,
  query: string,
): Promise<{ places: ReferencePlaceOption[]; error?: string }> {
  try {
    const places = await searchSupplierReferencePlaces(await headers(), orgId, query);
    return { places };
  } catch (error) {
    return {
      places: [],
      error: error instanceof FoundationError ? error.message : "Reference localities could not be searched.",
    };
  }
}

export async function saveSupplierBranchDraftAction(
  orgId: string,
  input: unknown,
): Promise<AccountFormState & { locationId?: string; branchId?: string; revision?: number }> {
  try {
    const result = await saveSupplierBranchDraft(await headers(), orgId, input);
    revalidatePath(`/supplier/${orgId}/operating-locations`);
    return {
      message: `Saved operating branch draft (revision ${result.revision}).`,
      locationId: result.locationId,
      branchId: result.branchId,
      revision: result.revision,
    };
  } catch (error) {
    return {
      error: true,
      message: error instanceof FoundationError ? error.message : "Operating branch draft could not be saved.",
    };
  }
}

export async function submitSupplierBranchAction(orgId: string, locationId: string): Promise<AccountFormState> {
  try {
    const result = await submitSupplierBranch(await headers(), orgId, locationId);
    revalidatePath(`/supplier/${orgId}/operating-locations`);
    revalidatePath(geographicOperationsPath);
    return {
      message: result.relocatedFromId
        ? "Material relocation submitted. Previous branch eligibility has ended immediately while the new location awaits Ghumioo review."
        : "Submitted operating branch for Ghumioo verification.",
    };
  } catch (error) {
    return {
      error: true,
      message: error instanceof FoundationError ? error.message : "Operating branch could not be submitted.",
    };
  }
}

export async function closeSupplierBranchAction(orgId: string, locationId: string, reason: string): Promise<AccountFormState> {
  try {
    await closeSupplierBranch(await headers(), orgId, { locationId, reason });
    revalidatePath(`/supplier/${orgId}/operating-locations`);
    revalidatePath(geographicOperationsPath);
    return { message: "Operating branch closed. Matching eligibility has been removed while historical records remain preserved." };
  } catch (error) {
    return {
      error: true,
      message: error instanceof FoundationError ? error.message : "Operating branch could not be closed.",
    };
  }
}

export async function reviewSupplierBranchAction(input: unknown): Promise<AccountFormState> {
  try {
    const result = await reviewSupplierBranch(await headers(), input);
    revalidatePath(geographicOperationsPath);
    return { message: `Updated operating branch status to ${result.status.replaceAll("_", " ")}.` };
  } catch (error) {
    return {
      error: true,
      message: error instanceof FoundationError ? error.message : "Operating branch review could not be saved.",
      ...(error instanceof FoundationError && error.code === "operator_mfa"
        ? { reverifyHref: operatorSecurityLink(geographicOperationsPath, error.reason ?? "recent") }
        : {}),
    };
  }
}

export async function reviewReferencePlaceAction(input: unknown): Promise<AccountFormState> {
  try {
    const result = await reviewReferencePlace(await headers(), input);
    revalidatePath(geographicOperationsPath);
    return { message: `Reference locality ${result.placeKey} marked ${result.status}.` };
  } catch (error) {
    return {
      error: true,
      message: error instanceof FoundationError ? error.message : "Reference locality review could not be saved.",
      ...(error instanceof FoundationError && error.code === "operator_mfa"
        ? { reverifyHref: operatorSecurityLink(geographicOperationsPath, error.reason ?? "recent") }
        : {}),
    };
  }
}
