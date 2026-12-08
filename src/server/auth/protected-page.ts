import "server-only";
import { notFound, redirect } from "next/navigation";
import { FoundationError } from "./authorization";
import { authLink } from "./return-path";

export async function protectedPage<T>(result: Promise<T>, next: string) {
  try {
    return await result;
  } catch (error) {
    if (error instanceof FoundationError) {
      if (error.code === "unauthenticated") redirect(authLink("/login", next));
      if (["missing", "invalid", "forbidden"].includes(error.code)) notFound();
    }
    throw error;
  }
}
