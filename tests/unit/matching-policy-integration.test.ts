import { describe, expect, test } from "vitest";
import {
  evaluateFixtureMatchingGate,
  evaluateRealWorldMatchingGate,
  fixturePackageMatchingPolicy,
  fixtureServiceMatchingPolicy,
  isFixtureMatchingPolicy,
  isPackageMatchingPolicy,
  isRealWorldMatchingPolicy,
  isRetryableMatchingPolicy,
  isServiceMatchingPolicy,
  legacyFixtureMatchingPolicy,
  realWorldPackageMatchingPolicy,
  realWorldServiceMatchingPolicy,
  type MatchingEnvironmentConfig,
} from "@/features/geographic-matching/policy";
import { resolveCustomerMatchingAnchor, type VerifiedAnchorRecord } from "@/features/geographic-matching/service-location";
import type { ConsumerQuotationCategory } from "@/config/category-capabilities";

const localTestConfig: MatchingEnvironmentConfig = {
  local: true,
  demo: false,
  vercel: false,
  isolatedTest: true,
  database: { hostname: "127.0.0.1", pathname: "/ghumioo_phase63b2b_test" },
  smtp: { hostname: "127.0.0.1", protocol: "smtp:", username: "", password: "" },
};

const localTestEnv = {
  AUTH_LOCAL_TEST_MODE: "true",
  OPPORTUNITY_ISOLATED_TEST_ENABLED: "true",
  GHUMIOO_REAL_WORLD_MATCHING_TEST: "automatic",
};

describe("versioned matching policy classification", () => {
  test("distinguishes real-world and fixture matching policies cleanly", () => {
    expect(isRealWorldMatchingPolicy(realWorldServiceMatchingPolicy)).toBe(true);
    expect(isRealWorldMatchingPolicy(realWorldPackageMatchingPolicy)).toBe(true);
    expect(isRealWorldMatchingPolicy(fixtureServiceMatchingPolicy)).toBe(false);
    expect(isRealWorldMatchingPolicy(fixturePackageMatchingPolicy)).toBe(false);
    expect(isRealWorldMatchingPolicy(legacyFixtureMatchingPolicy)).toBe(false);

    expect(isFixtureMatchingPolicy(fixtureServiceMatchingPolicy)).toBe(true);
    expect(isFixtureMatchingPolicy(fixturePackageMatchingPolicy)).toBe(true);
    expect(isFixtureMatchingPolicy(legacyFixtureMatchingPolicy)).toBe(true);
    expect(isFixtureMatchingPolicy(realWorldServiceMatchingPolicy)).toBe(false);

    expect(isServiceMatchingPolicy(realWorldServiceMatchingPolicy)).toBe(true);
    expect(isServiceMatchingPolicy(fixtureServiceMatchingPolicy)).toBe(true);
    expect(isPackageMatchingPolicy(realWorldPackageMatchingPolicy)).toBe(true);
    expect(isPackageMatchingPolicy(fixturePackageMatchingPolicy)).toBe(true);

    expect(isRetryableMatchingPolicy(realWorldServiceMatchingPolicy)).toBe(true);
    expect(isRetryableMatchingPolicy(realWorldPackageMatchingPolicy)).toBe(true);
    expect(isRetryableMatchingPolicy(fixtureServiceMatchingPolicy)).toBe(true);
    expect(isRetryableMatchingPolicy(fixturePackageMatchingPolicy)).toBe(true);
    expect(isRetryableMatchingPolicy(legacyFixtureMatchingPolicy)).toBe(false);
  });
});

describe("environment and activation isolation gates", () => {
  test("real-world policy activates only in authorized disposable local _test environments", () => {
    expect(evaluateRealWorldMatchingGate(localTestEnv, localTestConfig, true)).toBe("automatic");
    expect(
      evaluateRealWorldMatchingGate(
        { ...localTestEnv, GHUMIOO_REAL_WORLD_MATCHING_TEST: "shadow" },
        localTestConfig,
        true,
      ),
    ).toBe("shadow");
  });

  test("rejects hosted, Vercel, demo, non-_test, unauthenticated, and invalid configurations", () => {
    // Unknown or invalid mode fails closed
    expect(
      evaluateRealWorldMatchingGate(
        { ...localTestEnv, GHUMIOO_REAL_WORLD_MATCHING_TEST: "production" },
        localTestConfig,
        true,
      ),
    ).toBeUndefined();
    expect(
      evaluateRealWorldMatchingGate({ ...localTestEnv, GHUMIOO_REAL_WORLD_MATCHING_TEST: "" }, localTestConfig, true),
    ).toBeUndefined();

    // Vercel / hosted fails closed
    expect(
      evaluateRealWorldMatchingGate({ ...localTestEnv, VERCEL: "1" }, localTestConfig, true),
    ).toBeUndefined();
    expect(
      evaluateRealWorldMatchingGate(localTestEnv, { ...localTestConfig, vercel: true }, true),
    ).toBeUndefined();
    expect(
      evaluateRealWorldMatchingGate(localTestEnv, { ...localTestConfig, local: false, isolatedTest: false }, true),
    ).toBeUndefined();

    // Demo environment fails closed
    expect(
      evaluateRealWorldMatchingGate({ ...localTestEnv, GHUMIOO_LOCAL_DEMO: "true" }, localTestConfig, true),
    ).toBeUndefined();
    expect(
      evaluateRealWorldMatchingGate(
        localTestEnv,
        { ...localTestConfig, demo: true, database: { hostname: "127.0.0.1", pathname: "/ghumioo_demo" } },
        true,
      ),
    ).toBeUndefined();

    // Non-_test database fails closed
    expect(
      evaluateRealWorldMatchingGate(
        localTestEnv,
        { ...localTestConfig, database: { hostname: "127.0.0.1", pathname: "/ghumioo_prod" } },
        true,
      ),
    ).toBeUndefined();
    expect(
      evaluateRealWorldMatchingGate(
        localTestEnv,
        { ...localTestConfig, database: { hostname: "db.neon.tech", pathname: "/ghumioo_test" } },
        true,
      ),
    ).toBeUndefined();

    // Authenticated or remote SMTP fails closed
    expect(
      evaluateRealWorldMatchingGate(
        localTestEnv,
        { ...localTestConfig, smtp: { hostname: "smtp.resend.com", protocol: "smtps:", username: "u", password: "p" } },
        true,
      ),
    ).toBeUndefined();

    // Missing required isolated test flags fail closed
    expect(
      evaluateRealWorldMatchingGate({ ...localTestEnv, AUTH_LOCAL_TEST_MODE: "false" }, localTestConfig, true),
    ).toBeUndefined();
    expect(
      evaluateRealWorldMatchingGate(
        { ...localTestEnv, OPPORTUNITY_ISOLATED_TEST_ENABLED: "false" },
        localTestConfig,
        true,
      ),
    ).toBeUndefined();
    expect(evaluateRealWorldMatchingGate(localTestEnv, localTestConfig, false)).toBeUndefined();
    expect(evaluateRealWorldMatchingGate(localTestEnv, null, true)).toBeUndefined();
  });

  test("fixture and real-world policies are mutually exclusive and fail closed when mixed", () => {
    const mixedEnv = {
      ...localTestEnv,
      GHUMIOO_GEO_FIXTURES: "automatic",
    };
    expect(evaluateRealWorldMatchingGate(mixedEnv, localTestConfig, true)).toBeUndefined();
    expect(evaluateFixtureMatchingGate(mixedEnv, localTestConfig, true)).toBeUndefined();

    // Pure fixture config still works when real-world flag is absent
    expect(
      evaluateFixtureMatchingGate({ GHUMIOO_GEO_FIXTURES: "automatic" }, localTestConfig, true),
    ).toBe("automatic");
  });
});

describe("all 15 consumer combinations under real-world anchor resolution", () => {
  const referencePlaces = new Map<string, VerifiedAnchorRecord>([
    [
      "kathmandu",
      {
        revision: 2,
        verified: true,
        retired: false,
        isBroadCentroid: false,
        verificationStatus: "verified",
        provenance: "geonames-cc-by-4",
      },
    ],
    [
      "pokhara",
      {
        revision: 3,
        verified: true,
        retired: false,
        isBroadCentroid: false,
        verificationStatus: "verified",
        provenance: "geonames-cc-by-4",
      },
    ],
    [
      "chitwan",
      {
        revision: 1,
        verified: false,
        retired: false,
        isBroadCentroid: true,
        verificationStatus: "imported",
        provenance: "geonames-cc-by-4",
      },
    ],
    [
      "bandipur",
      {
        revision: 1,
        verified: true,
        retired: false,
        isBroadCentroid: false,
        verificationStatus: "verified",
        provenance: "reviewed-synthetic-fixture",
      },
    ],
  ]);

  const independentCombos: ConsumerQuotationCategory[][] = [
    ["hotels-stays"],
    ["transport"],
    ["bus-rentals"],
    ["hotels-stays", "transport"],
    ["hotels-stays", "bus-rentals"],
    ["transport", "bus-rentals"],
    ["hotels-stays", "transport", "bus-rentals"],
  ];

  const packageCombos: ConsumerQuotationCategory[][] = [
    ["tours-experiences"],
    ["tours-experiences", "hotels-stays"],
    ["tours-experiences", "transport"],
    ["tours-experiences", "bus-rentals"],
    ["tours-experiences", "hotels-stays", "transport"],
    ["tours-experiences", "hotels-stays", "bus-rentals"],
    ["tours-experiences", "transport", "bus-rentals"],
    ["tours-experiences", "hotels-stays", "transport", "bus-rentals"],
  ];

  test("all 7 independent combinations resolve service_location with exact revision", () => {
    for (const categories of independentCombos) {
      const result = resolveCustomerMatchingAnchor({
        selectedCategories: categories,
        tripStartingLocation: { known: "kathmandu", custom: "" },
        serviceMatchingLocation: { known: "pokhara", custom: "" },
        referencePlaces,
        requireRealWorldProvenance: true,
      });
      expect(result).toEqual({
        scope: "independent",
        anchorRole: "service_location",
        anchorKey: "pokhara",
        anchorRevision: 3,
        eligible: true,
      });
    }
  });

  test("all 8 package combinations resolve trip_start with exact revision (never tour meeting point)", () => {
    for (const categories of packageCombos) {
      const result = resolveCustomerMatchingAnchor({
        selectedCategories: categories,
        tripStartingLocation: { known: "kathmandu", custom: "" },
        serviceMatchingLocation: { known: "pokhara", custom: "" },
        referencePlaces,
        requireRealWorldProvenance: true,
      });
      expect(result).toEqual({
        scope: "package",
        anchorRole: "trip_start",
        anchorKey: "kathmandu",
        anchorRevision: 2,
        eligible: true,
      });
    }
  });

  test("rejects synthetic provenance and broad centroids for real-world matching", () => {
    expect(
      resolveCustomerMatchingAnchor({
        selectedCategories: ["hotels-stays"],
        tripStartingLocation: { known: "kathmandu", custom: "" },
        serviceMatchingLocation: { known: "bandipur", custom: "" },
        referencePlaces,
        requireRealWorldProvenance: true,
      }),
    ).toMatchObject({ eligible: false, reason: "synthetic_provenance_ineligible" });

    expect(
      resolveCustomerMatchingAnchor({
        selectedCategories: ["tours-experiences"],
        tripStartingLocation: { known: "chitwan", custom: "" },
        serviceMatchingLocation: { known: "pokhara", custom: "" },
        referencePlaces,
        requireRealWorldProvenance: true,
      }),
    ).toMatchObject({ eligible: false, reason: "broad_centroid_location" });
  });
});
