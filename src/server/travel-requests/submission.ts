import "server-only";
import { foundationConfig } from "@/server/database/environment";

export function submissionEnabled() {
  return process.env.TRAVEL_REQUEST_SUBMISSION_ENABLED === "true" ||
    (process.env.GHUMIOO_LOCAL_DEMO === "true" && foundationConfig()?.demo === true);
}
