import "server-only";
import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { getDestination } from "@/config/destinations";
import { FoundationError } from "@/server/auth/authorization";
import { foundationConfig } from "@/server/database/environment";
import { productionCanaryOrigin } from "@/server/email/staging-canary-config";

const pilotProfile = z.strictObject({
  version: z.literal(1),
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
  state: z.literal("approved"),
  generation: z.number().int().positive().max(2_147_483_647),
  validFrom: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  travellerIds: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)).min(1).max(100),
  tripStarts: z.array(z.strictObject({
    key: z.string().refine(key => getDestination(key)?.id === key),
    revision: z.number().int().positive().max(2_147_483_647),
  })).min(1).max(100),
}).refine(({ travellerIds, tripStarts }) =>
  new Set(travellerIds).size === travellerIds.length &&
  new Set(tripStarts.map(({ key }) => key)).size === tripStarts.length,
);

const incompatibleFlags = [
  "GHUMIOO_LOCAL_DEMO", "GHUMIOO_DEMO_PRODUCTION_PREVIEW", "AUTH_LOCAL_TEST_MODE",
  "OPPORTUNITY_ISOLATED_TEST_ENABLED", "GHUMIOO_TEST_PLATFORM_FIXTURES", "GHUMIOO_GEO_FIXTURES",
  "GHUMIOO_REAL_WORLD_MATCHING_TEST", "GHUMIOO_ANONYMOUS_OFFER_FIXTURES", "GHUMIOO_PACKAGE_FIXTURES",
  "GHUMIOO_AUTO_QUOTATION_FIXTURES", "GHUMIOO_HOTEL_QUOTATION_FIXTURES", "GHUMIOO_CHECKOUT_FIXTURES",
  "GHUMIOO_OTP_LOCAL_SIMULATION", "GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION", "GHUMIOO_HOSTED_GEO_VERIFY",
] as const;

export function readHostedToursPilot(
  env: NodeJS.ProcessEnv,
  config: ReturnType<typeof foundationConfig>,
  now = Date.now(),
) {
  if (env.GHUMIOO_HOSTED_TOURS_PILOT_ENABLED !== "true" || env.NODE_ENV !== "production" ||
      env.VERCEL !== "1" || env.VERCEL_TARGET_ENV !== "production" || !config?.vercel || config.staging ||
      config.local || config.demo || config.preview || config.isolatedTest ||
      config.origin.origin !== productionCanaryOrigin ||
      incompatibleFlags.some(key => env[key] !== undefined && env[key] !== "" && env[key] !== "false")) return;

  const raw = env.GHUMIOO_HOSTED_TOURS_PILOT_PROFILE;
  if (!raw || raw.length > 32_768) return;
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return;
  }
  const result = pilotProfile.safeParse(input);
  if (!result.success) return;
  const validFrom = Date.parse(result.data.validFrom);
  const expiresAt = Date.parse(result.data.expiresAt);
  if (!(validFrom <= now && now < expiresAt)) return;
  const { version, id, generation, state, travellerIds, tripStarts } = result.data;
  const orderedStarts = [...tripStarts].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  const canonical = JSON.stringify([
    "ghumioo-hosted-tours-pilot", productionCanaryOrigin, version, id, generation, state, validFrom, expiresAt,
    [...travellerIds].sort(), orderedStarts.map(({ key, revision }) => [key, revision]),
  ]);
  const fingerprint = createHash("sha256").update(canonical).digest("hex");
  return { ...result.data, validFrom, expiresAt, fingerprint };
}

export function hostedToursPilotFor(travellerId: string) {
  const profile = readHostedToursPilot(process.env, foundationConfig());
  return profile?.travellerIds.includes(travellerId) ? profile : undefined;
}

export async function requireHostedToursAuthority(
  client: PoolClient,
  pilot: NonNullable<ReturnType<typeof hostedToursPilotFor>>,
) {
  const { rows: [decision] } = await client.query<{ active: boolean }>(
    "SELECT public.lock_hosted_tours_pilot_authority($1, $2, $3) AS active",
    [pilot.id, pilot.generation, pilot.fingerprint],
  );
  if (decision?.active !== true) {
    throw new FoundationError("forbidden", "Request submission is currently closed.");
  }
}
