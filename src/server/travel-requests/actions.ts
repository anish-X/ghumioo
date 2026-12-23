"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requestsPath } from "@/features/travel-requests/planning";
import { FoundationError } from "@/server/auth/authorization";
import { safeReturnPath } from "@/server/auth/return-path";
import { changeReplacementDraft, createTravelRequest, saveTravelRequest, transitionTravelRequest } from "./requests";

function errorMessage(error: unknown) {
  if (error instanceof FoundationError) return error.message;
  console.error("Marketplace travel request operation failed.");
  return "We couldn’t save this change. Try again.";
}

export async function startRequest(key: string, context: string) {
  let id: string;
  try {
    // Auth return paths apply the same allowlist again at the mutation boundary.
    const url = new URL(safeReturnPath(context), "https://ghumioo.invalid");
    id = await createTravelRequest(await headers(), key, Object.fromEntries(url.searchParams));
  } catch (error) {
    return { message: errorMessage(error), error: true };
  }
  return { message: "", destination: `${requestsPath}/${id}/edit` };
}

export async function saveRequest(id: string, revision: number, draft: unknown, base?: number) {
  try {
    const record = await saveTravelRequest(await headers(), id, draft, revision, base);
    return { record };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

export async function changeRequestStatus(id: string, revision: number, operation: "submit" | "cancel", form?: FormData) {
  let resolvedId;
  try {
    resolvedId = await transitionTravelRequest(await headers(), id, operation, revision, form?.get("sharingConsent"));
  } catch (error) {
    return { message: errorMessage(error), error: true };
  }
  revalidatePath(requestsPath);
  redirect(`${requestsPath}/${resolvedId}`);
}

export async function updateReplacement(id: string, command: { intent: "start"; base: number } | { intent: "discard"; base: number; draft: number }
    | { intent: "submit"; base: number; draft: number; baseSharingWithdrawn?: boolean }, form?: FormData) {
  try {
    await changeReplacementDraft(await headers(), id, command, form?.get("sharingConsent"), form?.get("replacementSharingConfirmation"));
  } catch (error) {
    return { message: errorMessage(error), error: true };
  }
  // The editor no longer exists after discard or submission. Start a fresh document
  // navigation so an action refresh cannot render the closed revision route first.
  return { message: "", destination: `${requestsPath}/${id}${command.intent === "start" ? "/revision" : ""}` };
}
