import "server-only";
import { foundationConfig } from "@/server/database/environment";

export function supplierSubmissionEnabled() {
  return process.env.SUPPLIER_APPLICATION_SUBMISSION_ENABLED === "true" ||
    (process.env.GHUMIOO_LOCAL_DEMO === "true" && foundationConfig()?.demo === true);
}
