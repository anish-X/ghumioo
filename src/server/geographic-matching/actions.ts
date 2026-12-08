"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { FoundationError } from "@/server/auth/authorization";
import { changeMarketplaceInbox, geographicOperationsPath, retryGeographicMatch, revokeFixtureLocation } from "./workspaces";

export async function retryFixtureJob(id: string): Promise<AccountFormState> {
  try {
    await retryGeographicMatch(await headers(), id);
    revalidatePath(geographicOperationsPath);
    return { message: "Retry queued." };
  } catch (error) {
    return { error: true, message: error instanceof FoundationError ? error.message : "Retry could not be queued." };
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
    return { error: true, message: error instanceof FoundationError ? error.message : "This location could not be revoked." };
  }
}
