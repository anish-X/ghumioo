export const legacyFixtureMatchingPolicy = "origin-50000-wgs84-fixture-v1" as const;
export const fixtureServiceMatchingPolicy = "service-50000-wgs84-fixture-v2" as const;
export const fixturePackageMatchingPolicy = "package-50000-wgs84-fixture-v1" as const;

export const realWorldServiceMatchingPolicy = "service-50000-wgs84-real-v1" as const;
export const realWorldPackageMatchingPolicy = "package-50000-wgs84-real-v1" as const;

export const realWorldMatchingPolicies = [
  realWorldServiceMatchingPolicy,
  realWorldPackageMatchingPolicy,
] as const;

export const fixtureMatchingPolicies = [
  legacyFixtureMatchingPolicy,
  fixtureServiceMatchingPolicy,
  fixturePackageMatchingPolicy,
] as const;

export type RealWorldMatchingPolicy = (typeof realWorldMatchingPolicies)[number];
export type FixtureMatchingPolicy = (typeof fixtureMatchingPolicies)[number];
export type GeographicMatchingPolicy = RealWorldMatchingPolicy | FixtureMatchingPolicy;
export type GeographicMatchingMode = "automatic" | "shadow";

export function isRealWorldMatchingPolicy(policy: string): policy is RealWorldMatchingPolicy {
  return policy === realWorldServiceMatchingPolicy || policy === realWorldPackageMatchingPolicy;
}

export function isFixtureMatchingPolicy(policy: string): policy is FixtureMatchingPolicy {
  return (
    policy === legacyFixtureMatchingPolicy ||
    policy === fixtureServiceMatchingPolicy ||
    policy === fixturePackageMatchingPolicy
  );
}

export function isServiceMatchingPolicy(policy: string): boolean {
  return policy === fixtureServiceMatchingPolicy || policy === realWorldServiceMatchingPolicy;
}

export function isPackageMatchingPolicy(policy: string): boolean {
  return policy === fixturePackageMatchingPolicy || policy === realWorldPackageMatchingPolicy;
}

export function isRetryableMatchingPolicy(policy: string): boolean {
  return (
    policy === fixtureServiceMatchingPolicy ||
    policy === fixturePackageMatchingPolicy ||
    policy === realWorldServiceMatchingPolicy ||
    policy === realWorldPackageMatchingPolicy
  );
}

export type MatchingEnvironmentConfig = {
  local: boolean;
  demo: boolean;
  vercel: boolean;
  isolatedTest: boolean;
  database: { hostname: string; pathname: string };
  smtp?: { hostname: string; protocol: string; username: string; password: string };
};

const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
const isolatedTestDbPattern = /^\/[a-z0-9_]+_test$/i;

function isLoopbackUnauthenticatedSmtp(smtp: MatchingEnvironmentConfig["smtp"]): boolean {
  return Boolean(smtp && loopbackHosts.has(smtp.hostname) && smtp.protocol === "smtp:" && !smtp.username && !smtp.password);
}

/**
 * Pure, fail-closed gate for legacy synthetic fixture matching.
 * Returns undefined if real-world matching is also configured (prevents policy mixing)
 * or if any loopback/isolated/demo boundary is violated.
 */
export function evaluateFixtureMatchingGate(
  env: Readonly<Record<string, string | undefined>>,
  config: MatchingEnvironmentConfig | null,
  testOpportunityAccess: boolean,
): GeographicMatchingMode | undefined {
  if (env.GHUMIOO_REAL_WORLD_MATCHING_TEST?.trim()) return undefined;
  const mode = env.GHUMIOO_GEO_FIXTURES;
  if (mode !== "automatic" && mode !== "shadow") return undefined;
  if (!config?.local || !testOpportunityAccess) return undefined;
  if (!loopbackHosts.has(config.database.hostname) || !isLoopbackUnauthenticatedSmtp(config.smtp)) return undefined;
  return mode;
}

/**
 * Pure, fail-closed gate for the production-intended real-world matching policy
 * during Phase 6.3B.2B. Strictly restricted to authorized disposable loopback
 * `*_test` PostgreSQL environments; hosted, Vercel, demo, mixed fixture/real-world,
 * or invalid configurations always fail closed.
 */
export function evaluateRealWorldMatchingGate(
  env: Readonly<Record<string, string | undefined>>,
  config: MatchingEnvironmentConfig | null,
  testOpportunityAccess: boolean,
): GeographicMatchingMode | undefined {
  if (env.GHUMIOO_GEO_FIXTURES?.trim()) return undefined;
  const mode = env.GHUMIOO_REAL_WORLD_MATCHING_TEST;
  if (mode !== "automatic" && mode !== "shadow") return undefined;
  if (env.VERCEL === "1" || env.GHUMIOO_LOCAL_DEMO === "true") return undefined;
  if (env.AUTH_LOCAL_TEST_MODE !== "true" || env.OPPORTUNITY_ISOLATED_TEST_ENABLED !== "true") return undefined;
  if (!config || !config.local || config.demo || config.vercel || !config.isolatedTest) return undefined;
  if (!testOpportunityAccess) return undefined;
  if (!loopbackHosts.has(config.database.hostname) || !isolatedTestDbPattern.test(config.database.pathname)) {
    return undefined;
  }
  if (!isLoopbackUnauthenticatedSmtp(config.smtp)) return undefined;
  return mode;
}
