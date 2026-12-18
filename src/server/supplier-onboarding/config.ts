import "server-only";
import { z } from "zod";
import { operatorEnvironment } from "@/server/auth/operator-environment";
import { foundationConfig } from "@/server/database/environment";

export const supplierVoiceReviewPath = "/operations/foundation/supplier-phone";

export function supplierVoicePilotApplication() {
  const id = z.uuid().safeParse(process.env.GHUMIOO_SUPPLIER_VOICE_PILOT_APPLICATION_ID);
  if (!id.success) return null;
  const settings = foundationConfig();
  if (!settings || settings.demo) return null;
  const operator = operatorEnvironment(settings);
  if (operator?.mode === "webauthn" || (settings.isolatedTest && operator?.mode === "fixture")) return id.data.toLowerCase();
  return null;
}

export function supplierSubmissionEnabled(applicationId?: string) {
  if (process.env.GHUMIOO_SUPPLIER_VOICE_PILOT_APPLICATION_ID !== undefined) {
    return process.env.SUPPLIER_APPLICATION_SUBMISSION_ENABLED === "true" && Boolean(applicationId) &&
      supplierVoicePilotApplication() === applicationId;
  }
  return process.env.SUPPLIER_APPLICATION_SUBMISSION_ENABLED === "true" ||
    (process.env.GHUMIOO_LOCAL_DEMO === "true" && foundationConfig()?.demo === true);
}
