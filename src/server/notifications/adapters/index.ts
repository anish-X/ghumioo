import "server-only";
import { evaluateNotificationWorkerGate, toursPilotExternalDeliveryClosed } from "@/features/notifications/policy";
import { foundationConfig } from "@/server/database/environment";
import type { NotificationProviderAdapter } from "./contract";
import { SimulatedResendEmailAdapter, type SimulatedResendOptions } from "./simulated-resend";
import { SimulatedSparrowSmsAdapter, type SimulatedSparrowOptions } from "./simulated-sparrow-sms";

export type NotificationAdapterRegistry = {
  email: NotificationProviderAdapter;
  sms: NotificationProviderAdapter;
};

/**
 * Fail-closed Stage 1 adapter factory.
 * Even if live credentials (e.g. RESEND_API_KEY, SPARROW_SMS_TOKEN) exist in the
 * local environment, Stage 1 ONLY constructs deterministic simulated adapters and
 * rejects any attempt to enable live delivery or non-simulated providers.
 */
export function createStage1SimulatedAdapters(options?: {
  email?: SimulatedResendOptions;
  sms?: SimulatedSparrowOptions;
  env?: Readonly<Record<string, string | undefined>>;
}): { email: SimulatedResendEmailAdapter; sms: SimulatedSparrowSmsAdapter } {
  const env = options?.env ?? process.env;
  if (toursPilotExternalDeliveryClosed(process.env)) {
    throw new Error("Stage 1 simulated notification adapters are disabled (tours_pilot_in_app_only).");
  }
  const gate = evaluateNotificationWorkerGate(env, foundationConfig());
  if (!gate.allowed) {
    throw new Error(`Stage 1 simulated notification adapters are disabled (${gate.reason}).`);
  }
  return {
    email: new SimulatedResendEmailAdapter(options?.email),
    sms: new SimulatedSparrowSmsAdapter(options?.sms),
  };
}
