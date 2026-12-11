import "server-only";
import {
  evaluateFixtureMatchingGate,
  evaluateRealWorldMatchingGate,
  fixturePackageMatchingPolicy,
  fixtureServiceMatchingPolicy,
  legacyFixtureMatchingPolicy,
  realWorldPackageMatchingPolicy,
  realWorldServiceMatchingPolicy,
  type GeographicMatchingMode,
  type GeographicMatchingPolicy,
} from "@/features/geographic-matching/policy";
import { foundationConfig } from "@/server/database/environment";
import { testOpportunityAccessEnabled } from "@/server/opportunities/policy";

export type ActiveMatchingRuntime = {
  mode: GeographicMatchingMode;
  kind: "real_world" | "fixture";
  packageEnabled: boolean;
  servicePolicy: typeof realWorldServiceMatchingPolicy | typeof fixtureServiceMatchingPolicy;
  packagePolicy: typeof realWorldPackageMatchingPolicy | typeof fixturePackageMatchingPolicy;
  leasablePolicies: readonly GeographicMatchingPolicy[];
};

export function geographicMode(): GeographicMatchingMode | undefined {
  return evaluateFixtureMatchingGate(process.env, foundationConfig(), testOpportunityAccessEnabled());
}

export function realWorldMatchingMode(): GeographicMatchingMode | undefined {
  return evaluateRealWorldMatchingGate(process.env, foundationConfig(), testOpportunityAccessEnabled());
}

export function activeMatchingRuntime(): ActiveMatchingRuntime | undefined {
  const realWorld = realWorldMatchingMode();
  if (realWorld) {
    return {
      mode: realWorld,
      kind: "real_world",
      packageEnabled: true,
      servicePolicy: realWorldServiceMatchingPolicy,
      packagePolicy: realWorldPackageMatchingPolicy,
      leasablePolicies: [realWorldServiceMatchingPolicy, realWorldPackageMatchingPolicy],
    };
  }
  const fixture = geographicMode();
  if (fixture) {
    const packageEnabled = process.env.GHUMIOO_PACKAGE_FIXTURES === "true";
    return {
      mode: fixture,
      kind: "fixture",
      packageEnabled,
      servicePolicy: fixtureServiceMatchingPolicy,
      packagePolicy: fixturePackageMatchingPolicy,
      leasablePolicies: [
        legacyFixtureMatchingPolicy,
        fixtureServiceMatchingPolicy,
        ...(packageEnabled ? [fixturePackageMatchingPolicy] : []),
      ],
    };
  }
  return undefined;
}

export function fixtureBatchSize() {
  const size = Number(process.env.GHUMIOO_GEO_BATCH_SIZE ?? 12);
  return Number.isInteger(size) && size >= 1 && size <= 50 ? size : 12;
}

export function packageMatchingEnabled() {
  return Boolean(activeMatchingRuntime()?.packageEnabled);
}

/**
 * Local-only gate for geographic reference lookup, supplier operating location
 * drafts/submissions, and operator location verification. Never enables hosted
 * permissions, production submission, or live supplier matching.
 */
export function geographicVerificationEnabled() {
  if (process.env.VERCEL === "1" || process.env.GHUMIOO_HOSTED_GEO_VERIFY === "true") return false;
  const config = foundationConfig();
  if (!config?.local) return false;
  const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);
  return loopback.has(config.database.hostname);
}
