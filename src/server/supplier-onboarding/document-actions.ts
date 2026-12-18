"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { applicationPath, reviewPath } from "@/features/supplier-onboarding/application";
import { FoundationError } from "@/server/auth/authorization";
import { operatorSecurityLink } from "@/server/auth/return-path";
import { purgeSupplierDocuments, reviewSupplierDocument, scanSupplierDocument, submitSupplierDocument } from "./documents";

async function mutateDocument(id: string, run: (request: Headers) => Promise<string>): Promise<AccountFormState> {
  try {
    const message = await run(await headers());
    revalidatePath(applicationPath(id));
    revalidatePath(`${reviewPath}/${id}`);
    return { message };
  } catch (error) {
    if (error instanceof FoundationError) return {
      message: error.message, error: true,
      ...(error.code === "operator_mfa" && { reverifyHref: operatorSecurityLink(`${reviewPath}/${id}`, "recent") }),
    };
    console.error("Supplier document operation failed.");
    return { message: "This document action could not be saved. Try again.", error: true };
  }
}

export async function addDocumentFixture(id: string, revision: number, _state: AccountFormState, form: FormData) {
  return mutateDocument(id, async request => {
    await submitSupplierDocument(request, id, {
      revision, kind: form.get("kind"), category: form.get("category"), variant: form.get("variant"),
    });
    return "Sample saved in quarantine.";
  });
}

export async function scanDocumentFixture(id: string, documentId: string) {
  return mutateDocument(id, async request => {
    await scanSupplierDocument(request, id, documentId);
    return "Simulated scan recorded.";
  });
}

export async function decideDocumentFixture(id: string, documentId: string, decision: "approved" | "corrections_requested",
  _state: AccountFormState, form: FormData) {
  return mutateDocument(id, async request => {
    await reviewSupplierDocument(request, id, documentId,
      decision === "approved" ? { decision } : { decision, reason: form.get("reason") });
    return decision === "approved" ? "Document approved." : "Document correction requested.";
  });
}

export async function clearRetainedFixtures(id: string) {
  return mutateDocument(id, async request => {
    const count = await purgeSupplierDocuments(request, id);
    return count === 1 ? "One expired sample file was removed." : `${count} expired sample files were removed.`;
  });
}
