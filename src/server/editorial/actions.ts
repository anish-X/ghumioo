"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { editablePage, websiteContentPath, type EditorialTarget } from "@/features/editorial/contract";
import { editorialFieldsFromForm } from "@/features/editorial/fields";
import { FoundationError } from "@/server/auth/authorization";
import { operatorSecurityLink } from "@/server/auth/return-path";
import { releaseEditorialRevision, saveEditorialDraft } from "./content";

function failure(error: unknown, path: string): AccountFormState {
  if (error instanceof FoundationError) {
    if (error.code === "operator_mfa") redirect(operatorSecurityLink(path, error.reason));
    return { error: true, message: error.message };
  }
  console.error("Website content action failed.");
  return { error: true, message: "The change could not be confirmed. Reload to check the latest revision." };
}

export async function saveWebsiteDraft(target: EditorialTarget, expected: number, _state: AccountFormState, form: FormData) {
  const path = `${websiteContentPath}/${target}`;
  try {
    if (!editablePage(target)) return { error: true, message: "This website content is unavailable." };
    await saveEditorialDraft(await headers(), target, expected, editorialFieldsFromForm(target, form));
  } catch (error) {
    return failure(error, path);
  }
  revalidatePath(path);
  revalidatePath(websiteContentPath);
  return { message: "Draft saved. Open the preview to review it." };
}

export async function releaseWebsiteRevision(target: EditorialTarget, expected: number, version: number,
  action: "published" | "restored") {
  const path = `${websiteContentPath}/${target}`;
  let publicPath: string;
  try {
    publicPath = (await releaseEditorialRevision(await headers(), target, { expected, version, action })).path;
  } catch (error) {
    return failure(error, path);
  }
  revalidatePath(publicPath);
  revalidatePath(path);
  revalidatePath(websiteContentPath);
  return { message: action === "published" ? "Revision published." : "Earlier revision restored." };
}
