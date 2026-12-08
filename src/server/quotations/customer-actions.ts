"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import type { OpportunityCategory } from "@/features/opportunities/contract";
import { requestsPath } from "@/features/travel-requests/planning";
import { FoundationError } from "@/server/auth/authorization";
import { changeCustomerSelection } from "./customer-comparison";

export async function saveCustomerSelection(command: {
  requestId: string; revision: number; category: OpportunityCategory; change: number; offer: { id: string; version: number } | null;
}): Promise<AccountFormState> {
  try {
    await changeCustomerSelection(await headers(), command);
  } catch (error) {
    if (error instanceof FoundationError) return { message: error.message, error: true };
    console.error("Customer quotation selection failed.");
    return { message: "We couldn’t save your selection. Try again.", error: true };
  }
  revalidatePath(`${requestsPath}/${command.requestId}`, "layout");
  return { message: command.offer ? "Selection saved." : "Selection removed." };
}
