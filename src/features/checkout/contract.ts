import { requestsPath } from "@/features/travel-requests/planning";

export const checkoutPath = (request: string) => `${requestsPath}/${request}/checkout`;
export const orderPath = (request: string, order: string) => `${checkoutPath(request)}/${order}`;
export const checkoutOperationsPath = "/operations/foundation/payment-orders";

export type CheckoutAmounts = { total: string; required: string; balance: string };
export const orderStatus = (order: {closed:boolean;expired:boolean}) => order.closed ? "Closed" : order.expired ? "Expired" : "Saved";
export type CheckoutOption = {
  id: string;
  version: number;
  mode: "full" | "percentage" | "fixed";
  basisPoints: number | null;
  required: string;
  balance: string;
};

export function checkoutMoney(amount: string | bigint) {
  const paisa = BigInt(amount);
  const minorPerRupee = BigInt(100);
  return `NPR ${(paisa / minorPerRupee).toLocaleString("en-NP")}.${String(paisa % minorPerRupee).padStart(2, "0")}`;
}

export function paymentOptionName(option: Pick<CheckoutOption, "mode" | "basisPoints">) {
  if (option.mode === "full") return "Full payment";
  if (option.mode === "fixed") return "Fixed advance";
  const points = option.basisPoints ?? 0;
  const fraction = String(points % 100).padStart(2, "0").replace(/0+$/, "");
  return `${Math.floor(points / 100)}${fraction ? `.${fraction}` : ""}% advance`;
}
