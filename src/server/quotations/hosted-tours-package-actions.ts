"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { FoundationError } from "@/server/auth/authorization";
import { hostedToursPackageExceptions } from "./hosted-tours-package";

export async function decideHostedToursPackageException(
  reference: string,version: number,command: "release" | "reject",
): Promise<AccountFormState> {
  try {
    await hostedToursPackageExceptions(await headers(),{ reference,version,command });
  } catch (error) {
    return { error:true,message:error instanceof FoundationError ? error.message : "The decision could not be saved. Reload and try again." };
  }
  redirect("/operations/foundation/quotations/packages");
}
