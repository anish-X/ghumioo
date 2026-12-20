import "server-only";
import { notFound, redirect } from "next/navigation";
import { FoundationError } from "./authorization";
import { authLink, operatorSecurityLink, safeReturnPath } from "./return-path";

export async function protectedPage<T>(result: Promise<T>, next: string) {
  try {
    return await result;
  } catch (error) {
    if (error instanceof FoundationError) {
      if (error.code === "unauthenticated") redirect(authLink("/login", next));
      if (error.code === "operator_mfa") {
        if (safeReturnPath(next) === "/account/security") notFound();
        redirect(operatorSecurityLink(next, error.reason ?? "required", error.factor));
      }
      if (["missing", "invalid", "forbidden"].includes(error.code)) notFound();
    }
    throw error;
  }
}
