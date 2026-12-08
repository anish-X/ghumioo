import "server-only";
import { currentActor } from "./authorization";

export async function publicSessionState(headers: Headers) {
  try {
    return Boolean(await currentActor(headers));
  } catch {
    // Public browsing remains usable if the account service is unavailable.
    console.error("Marketplace session check failed.");
    return false;
  }
}
