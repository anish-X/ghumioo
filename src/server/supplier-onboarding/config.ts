import "server-only";
import { z } from "zod";
import { operatorEnvironment } from "@/server/auth/operator-environment";
import { foundationConfig } from "@/server/database/environment";

export const supplierVoiceReviewPath = "/operations/foundation/supplier-phone";

function localAdmission(settings: NonNullable<ReturnType<typeof foundationConfig>>) {
  return settings.local && !settings.vercel && ["localhost", "127.0.0.1", "[::1]"].includes(settings.database.hostname);
}

function voicePilotApplication(settings: ReturnType<typeof foundationConfig>) {
  const id = z.uuid().safeParse(process.env.GHUMIOO_SUPPLIER_VOICE_PILOT_APPLICATION_ID);
  if (!id.success || !settings || settings.demo) return null;
  const operator = operatorEnvironment(settings);
  const local = localAdmission(settings);
  if (!local && process.env.GHUMIOO_SUPPLIER_ADMISSION_POLICY !== "nominated-pilot") return null;
  if ((operator?.mode === "totp" && operator.totp) || (local && settings.isolatedTest && operator?.mode === "fixture")) return id.data.toLowerCase();
  return null;
}

export function supplierVoicePilotApplication() {
  return voicePilotApplication(foundationConfig());
}

export function supplierSubmissionEnabled(applicationId?: string) {
  const settings = foundationConfig();
  if (!settings || settings.staging) return false;
  const local = localAdmission(settings);
  const enabled = process.env.SUPPLIER_APPLICATION_SUBMISSION_ENABLED === "true";
  const nominationConfigured = process.env.GHUMIOO_SUPPLIER_VOICE_PILOT_APPLICATION_ID !== undefined;

  const isNominated = () => {
    const nominated = voicePilotApplication(settings);
    return nominated !== null && nominated === applicationId;
  };
  if (local) {
    if (nominationConfigured) return enabled && isNominated();
    return enabled || settings.demo;
  }

  if (!enabled || !settings.vercel || process.env.VERCEL_TARGET_ENV !== "production") return false;
  switch (process.env.GHUMIOO_SUPPLIER_ADMISSION_POLICY) {
    case "nominated-pilot":
      return isNominated();
    case "general-intake":
      return !nominationConfigured;
    default:
      return false;
  }
}
