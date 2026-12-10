"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { FoundationError } from "@/server/auth/authorization";
import { operatorSecurityLink } from "@/server/auth/return-path";
import { createSupplierOrganization, reviewSupplier, setAccountStatus, setOrganizationStatus } from "@/server/organizations/administration";
import { acceptInvitation, issueInvitation, revokeInvitation, updateMembership } from "@/server/organizations/memberships";
import { updateProfile } from "./profile";

const organizations = "/account/organizations";
const platform = "/operations/foundation";
const supplierDirectory = `${platform}/supplier-organizations`;

async function mutation(work: (requestHeaders: Headers) => Promise<AccountFormState>, returnTo = platform) {
  try {
    return await work(await headers());
  } catch (error) {
    if (error instanceof FoundationError) {
      return {
        message: error.message,
        error: true,
        ...(error.code === "operator_mfa" ? { reverifyHref: operatorSecurityLink(returnTo, error.reason ?? "recent") } : {}),
      };
    }
    console.error("Marketplace account operation failed.");
    return { message: "This change couldn’t be saved. Try again.", error: true };
  }
}

export async function saveProfile(_state: AccountFormState, form: FormData) {
  return mutation(async (request) => {
    await updateProfile(request, { displayName: form.get("displayName") });
    revalidatePath("/account");
    return { message: "Profile saved." };
  });
}

export async function redeemInvitation(_state: AccountFormState, form: FormData) {
  let id = "";
  const result = await mutation(async (request) => {
    id = await acceptInvitation(request, form.get("code"));
    revalidatePath(organizations);
    return { message: "Invitation accepted." };
  });
  if (id) redirect(`${organizations}/${id}`);
  return result;
}

export async function createInvitation(id: string, _state: AccountFormState, form: FormData) {
  return mutation(async (request) => {
    const code = await issueInvitation(request, id, { email: form.get("email"), role: form.get("role") });
    revalidatePath(`${organizations}/${id}`);
    revalidatePath(`/supplier/${id}/team`);
    return { message: "Share this one-time code privately. It expires in 48 hours.", code };
  });
}

export async function removeInvitation(id: string, invitationId: string) {
  return mutation(async (request) => {
    await revokeInvitation(request, id, invitationId);
    revalidatePath(`${organizations}/${id}`);
    revalidatePath(`/supplier/${id}/team`);
    return { message: "Invitation revoked." };
  });
}

export async function changeMembership(id: string, userId: string, change: string) {
  return mutation(async (request) => {
    await updateMembership(request, id, { userId, change });
    revalidatePath(`${organizations}/${id}`);
    revalidatePath(`/supplier/${id}/team`);
    return { message: "Membership updated." };
  });
}

export async function createSupplier(_state: AccountFormState, form: FormData) {
  let id: string | undefined;
  const result = await mutation(async (request) => {
    id = await createSupplierOrganization(request, { displayName: form.get("displayName"), businessName: form.get("businessName"), ownerEmail: form.get("ownerEmail") });
    revalidatePath(platform);
    revalidatePath(supplierDirectory);
    return { message: "Supplier organization created." };
  }, supplierDirectory);
  if (id) redirect(`${supplierDirectory}/${id}`);
  return result;
}

export async function manageSupplier(id: string, _state: AccountFormState, form: FormData) {
  return mutation(async (request) => {
    await reviewSupplier(request, id, { verification: form.get("verification"), eligibility: form.get("eligibility") });
    revalidatePath(platform);
    revalidatePath(supplierDirectory);
    revalidatePath(`${supplierDirectory}/${id}`);
    return { message: "Supplier review saved." };
  }, `${supplierDirectory}/${id}`);
}

export async function changeOrganizationStatus(id: string, status: string) {
  return mutation(async (request) => {
    await setOrganizationStatus(request, { id, status });
    revalidatePath(platform);
    revalidatePath(supplierDirectory);
    revalidatePath(`${supplierDirectory}/${id}`);
    return { message: "Organization status updated." };
  }, `${supplierDirectory}/${id}`);
}

export async function changeAccountStatus(_state: AccountFormState, form: FormData) {
  return mutation(async (request) => {
    await setAccountStatus(request, { email: form.get("email"), status: form.get("status") });
    return { message: "Account status updated." };
  }, `${platform}/users`);
}
