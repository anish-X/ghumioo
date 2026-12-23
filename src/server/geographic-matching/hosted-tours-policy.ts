import "server-only";
import { operatorEnvironment } from "@/server/auth/operator-environment";
import { foundationConfig } from "@/server/database/environment";
import { readHostedToursPilot } from "@/server/travel-requests/hosted-tours-pilot";

/** Independent, default-closed capability for read-only pilot qualification. */
export function readHostedToursGeography(
  env: NodeJS.ProcessEnv,
  config: ReturnType<typeof foundationConfig>,
  now = Date.now(),
) {
  if (env.GHUMIOO_HOSTED_TOURS_GEOGRAPHY_ENABLED !== "true") return;
  const operator = operatorEnvironment(config, env);
  if (operator?.mode !== "totp" || !operator.totp) return;
  return readHostedToursPilot(env, config, now);
}

export function hostedToursGeography() {
  return readHostedToursGeography(process.env, foundationConfig());
}
