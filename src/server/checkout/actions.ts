"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { orderPath } from "@/features/checkout/contract";
import { FoundationError } from "@/server/auth/authorization";
import { closeCheckoutOrder, createCheckoutOrder } from "./orders";

export type CheckoutFormState = { message: string; existing?: string; error?: boolean };

export async function saveCheckout(request: string, command: string, _state: CheckoutFormState, form: FormData): Promise<CheckoutFormState> {
  let result;
  try {
    const selected = form.getAll("service");
    if (selected.length > 4) return {message:"Review the selected services."};
    result = await createCheckoutOrder(await headers(),{
      request,command,items:selected.map(choice => ({choice,policy:form.get(`payment-${choice}`)})),
    });
  } catch (error) {
    if (error instanceof FoundationError) return {message:error.message,error:true};
    console.error("Marketplace checkout order could not be saved.");
    return {message:"We couldn’t save this order. Try again."};
  }
  const destination = orderPath(request,result.id);
  if (result.overlap) return {message:"One or more selected services already have an open payment order.",existing:destination};
  redirect(destination);
}

export async function closeDemoOrder(request: string, id: string): Promise<CheckoutFormState> {
  try {
    await closeCheckoutOrder(await headers(),request,id);
  } catch (error) {
    if (error instanceof FoundationError) return {message:error.message,error:true};
    console.error("Marketplace checkout order could not be closed.");
    return {message:"We couldn’t close this order. Try again.",error:true};
  }
  redirect(orderPath(request,id));
}
