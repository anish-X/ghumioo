"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { applicationPath, applicationsPath, reviewPath, type ReviewAction } from "@/features/supplier-onboarding/application";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { FoundationError } from "@/server/auth/authorization";
import { operatorSecurityLink } from "@/server/auth/return-path";
import { changeApplicantApplication, createApplication, listReviewApplications, reviewApplication, saveApplication } from "./applications";

function errorMessage(error: unknown) {
  if (error instanceof FoundationError) return error.message;
  console.error("Supplier application operation failed.");
  return "This change couldn’t be saved. Try again.";
}

export async function startSupplierApplication(): Promise<AccountFormState> {
  let id: string;
  try {
    id = await createApplication(await headers());
  } catch (error) {
    return { message: errorMessage(error), error: true };
  }
  revalidatePath(applicationsPath);
  redirect(applicationPath(id));
}

export async function saveSupplierApplication(id: string, version: number, draft: unknown) {
  try {
    const application = await saveApplication(await headers(), id, version, draft);
    revalidatePath(applicationPath(id));
    revalidatePath(applicationsPath);
    return { application };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

export async function applicantDecision(id: string, version: number, action: "submit" | "withdraw"): Promise<AccountFormState> {
  try {
    await changeApplicantApplication(await headers(), id, action, version);
    revalidatePath(applicationPath(id));
    revalidatePath(applicationsPath);
    revalidatePath(reviewPath);
    return { message: action === "submit" ? "Application submitted for review." : "Application withdrawn." };
  } catch (error) {
    return { message: errorMessage(error), error: true };
  }
}

export async function reviewerDecision(id: string, version: number, action: ReviewAction, _previous: AccountFormState, form: FormData): Promise<AccountFormState> {
  try {
    await reviewApplication(await headers(), id, { version, action, feedback: form.get("feedback") ?? "" });
    revalidatePath(`${reviewPath}/${id}`);
    revalidatePath(reviewPath);
    revalidatePath(applicationPath(id));
    revalidatePath(applicationsPath);
    return { message: "Review decision saved." };
  } catch (error) {
    return {
      message: errorMessage(error),
      error: true,
      ...(error instanceof FoundationError && error.code === "operator_mfa"
        ? { reverifyHref: operatorSecurityLink(`${reviewPath}/${id}`, error.reason ?? "recent") }
        : {}),
    };
  }
}

export async function searchSupplierApplications(input: unknown) {
  try {
    const result = await listReviewApplications(await headers(), input);
    // The queue only needs headings, statuses, timestamps and canonical review links.
    return { rows: result.rows.map(({ id, businessName, status, updatedAt }) => ({ id, businessName, status, updatedAt })), hasNext: result.hasNext };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}
