import { describe, expect, test } from "vitest";
import { consumerQuotationCategories } from "@/config/category-capabilities";
import { rankNearestOrganizationBranches } from "@/features/geographic-matching/eligibility";
import { distanceWithinRadius, geodesicMetres } from "@/features/geographic-matching/geodesic";
import {
  operationalPriorityGeonamesIds,
  parseGeonamesNepalText,
  parseOknpDistrictGeoJson,
} from "@/features/geographic-matching/reference-import";
import { resolveCustomerMatchingAnchor, type VerifiedAnchorRecord } from "@/features/geographic-matching/service-location";
import {
  estimatePrecisionFromDecimalInput,
  evaluateBranchLocationConsistency,
  normalizeNepalDistrictName,
  pointInGeoJsonGeometry,
  validateCoordinatePair,
  type GeoJsonGeometry,
} from "@/features/geographic-matching/validation";
import type { OpportunityCategory } from "@/features/opportunities/contract";

const sampleGeonames = [
  "12095447\tKoshi\tKoshi\tKoshi Province\t27.23006\t87.18018\tA\tADM1\tNP\t\t1\t\t\t\t0\t\t0\tAsia/Kathmandu\t2024-01-01",
  "12095450\tGandaki Pradesh\tGandaki Pradesh\tGandaki,Province 4,गण्डकी प्रदेश\t28.38431\t84.03806\tA\tADM1\tNP\t\t4\t\t\t\t0\t\t0\tAsia/Kathmandu\t2024-01-01",
  "12095483\tKaski\tKaski\tKaski District,कास्की\t28.33333\t84.00000\tA\tADM2\tNP\t\t4\t12095483\t\t\t0\t\t0\tAsia/Kathmandu\t2024-01-01",
  "12095528\tTaplejung\tTaplejung\tताप्लेजुङ\t27.50000\t87.70000\tA\tADM2\tNP\t\t1\t12095528\t\t\t0\t\t0\tAsia/Kathmandu\t2024-01-01",
  "12095563\tMeringden\tMeringden\t\t26.99653\t87.71286\tA\tADM3\tNP\t\t1\t12095528\t12095563\t\t0\t\t0\tAsia/Kathmandu\t2019-10-16",
  "12095997\tMeringden\tMeringden\t\t27.48237\t87.54417\tA\tADM3\tNP\t\t1\t12095528\t12095997\t\t0\t\t0\tAsia/Kathmandu\t2019-10-16",
  "12096181\tPokhara Metropolitan City\tPokhara Metropolitan City\tPokhara Lekhnath\t28.23000\t83.99000\tA\tADM3\tNP\t\t4\t12095483\t12096181\t\t0\t\t0\tAsia/Kathmandu\t2024-01-01",
  "1282898\tPokhara\tPokhara\tPKR,Pokhra,पोखरा\t28.26689\t83.96851\tP\tPPLA\tNP\t\t4\t12095483\t12096181\t\t600051\t\t827\tAsia/Kathmandu\t2024-01-01",
  "7910868\tLakeside\tLakeside\tpokhara,पोखरा\t28.21111\t83.95898\tP\tPPL\tNP\t\t4\t12095483\t12096181\t\t0\t\t820\tAsia/Kathmandu\t2024-01-01",
  "7934056\tSauraha\tSauraha\t\t27.57983\t84.49709\tP\tPPLL\tNP\t\t3\t12095461\t12095727\t\t0\t\t180\tAsia/Kathmandu\t2024-01-01",
  "12095461\tChitwan\tChitwan\tChitawan,चितवन\t27.61796\t84.45318\tA\tADM2\tNP\t\t3\t12095461\t\t\t0\t\t0\tAsia/Kathmandu\t2024-01-01",
  "9999999\tOutside Nepal\tOutside Nepal\t\t35.00000\t95.00000\tP\tPPL\tNP\t\t1\t\t\t\t50000\t\t0\tAsia/Kathmandu\t2024-01-01",
].join("\n");

const sampleKaskiPolygon: GeoJsonGeometry = {
  type: "Polygon",
  coordinates: [[
    [83.7, 28.1],
    [84.2, 28.1],
    [84.2, 28.5],
    [83.7, 28.5],
    [83.7, 28.1],
  ]],
};

describe("Nepal geographic reference dataset parsing & discrepancy quarantine", () => {
  test("deterministically parses hierarchy, preserves canonical IDs, marks priorities, and quarantines duplicate ADM3 records without deleting them", () => {
    const first = parseGeonamesNepalText(sampleGeonames);
    const second = parseGeonamesNepalText(sampleGeonames);
    expect(first).toEqual(second);

    expect(first.find((p) => p.externalId === "9999999")).toBeUndefined();

    // Both duplicate Meringden records are preserved (never arbitrarily deleted) and quarantined as uncertain.
    const meringdens = first.filter((p) => p.locality === "Meringden");
    expect(meringdens).toHaveLength(2);
    for (const item of meringdens) {
      expect(item.verificationStatus).toBe("uncertain");
      expect(item.uncertaintyReason).toMatch(/Duplicate GeoNames ADM3 name/i);
    }

    const pokhara = first.find((p) => p.placeKey === "pokhara");
    expect(pokhara).toMatchObject({
      placeKey: "pokhara",
      locality: "Pokhara",
      province: "Gandaki Pradesh",
      district: "Kaski",
      municipality: "Pokhara Metropolitan City",
      nepaliName: "पोखरा",
      adminLevel: "locality",
      isBroadCentroid: false,
      isPriorityDestination: true,
      verificationStatus: "imported",
      provenance: "geonames-cc-by-4",
    });

    // Priority destination Sauraha (P.PPLL, pop 0) is imported as unverified operational priority.
    const sauraha = first.find((p) => p.externalId === "7934056");
    expect(sauraha).toMatchObject({
      locality: "Sauraha",
      isPriorityDestination: true,
      verificationStatus: "imported",
      isBroadCentroid: false,
    });
    expect(operationalPriorityGeonamesIds.size).toBe(11);

    const chitwan = first.find((p) => p.placeKey === "chitwan");
    expect(chitwan).toMatchObject({
      placeKey: "chitwan",
      adminLevel: "district",
      isBroadCentroid: true,
      nepaliName: "चितवन",
    });
  });

  test("parses Open Knowledge Nepal LocalBoundaries district GeoJSON deterministically", () => {
    const raw = JSON.stringify({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { DISTRICT: "KASKI", STATE_CODE: 4, PR_NAME: "Gandaki Province" },
          geometry: sampleKaskiPolygon,
        },
      ],
    });
    const parsed = parseOknpDistrictGeoJson(raw);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      districtKey: "np-boundary-kaski",
      districtName: "Kaski",
      provinceName: "Gandaki Province",
      stateCode: 4,
    });
  });
});

describe("Coordinate validation, Nepal district aliases, and boundary consistency", () => {
  test("rejects coarse decimal input and out-of-range coordinates without equating decimal places with accuracy", () => {
    expect(estimatePrecisionFromDecimalInput("28.2", "83.9")).toBe(11_100);
    expect(estimatePrecisionFromDecimalInput("28.21", "83.96")).toBe(1_110);
    expect(estimatePrecisionFromDecimalInput("28.211", "83.959")).toBe(111);
    expect(estimatePrecisionFromDecimalInput("28.21111", "83.95898")).toBe(1.1);

    expect(validateCoordinatePair(28.21, 83.96, 1110).ok).toBe(false);
    expect(validateCoordinatePair(10.0, 83.96, 10).ok).toBe(false);
    expect(validateCoordinatePair(Number.NaN, 83.96, 10).ok).toBe(false);
    expect(validateCoordinatePair(28.21111, 83.95898, 10).ok).toBe(true);
  });

  test("normalizes known GeoNames <-> Open Knowledge Nepal district romanization variants", () => {
    expect(normalizeNepalDistrictName("Chitwan")).toBe(normalizeNepalDistrictName("CHITAWAN"));
    expect(normalizeNepalDistrictName("Kavrepalanchok")).toBe(normalizeNepalDistrictName("KABHREPALANCHOK"));
    expect(normalizeNepalDistrictName("Sindhupalchowk")).toBe(normalizeNepalDistrictName("SINDHUPALCHOK"));
    expect(normalizeNepalDistrictName("Manag")).toBe(normalizeNepalDistrictName("MANANG"));
    expect(normalizeNepalDistrictName("Dhanusa")).toBe(normalizeNepalDistrictName("DHANUSHA"));
  });

  test("uses point-in-polygon rather than a bounding box alone and flags missing boundaries or mismatches", () => {
    expect(pointInGeoJsonGeometry({ latitude: 28.2111, longitude: 83.9589 }, sampleKaskiPolygon)).toBe(true);
    expect(pointInGeoJsonGeometry({ latitude: 27.7, longitude: 85.3 }, sampleKaskiPolygon)).toBe(false);

    const noBoundaries = evaluateBranchLocationConsistency({
      point: { latitude: 28.2111, longitude: 83.9589 },
      precisionMetres: 11.1,
      reference: {
        locality: "Pokhara",
        district: "Kaski",
        province: "Gandaki Pradesh",
        latitude: 28.26689,
        longitude: 83.96851,
        isBroadCentroid: false,
        verificationStatus: "imported",
      },
      boundariesAvailable: false,
      matchedBoundary: null,
    });
    expect(noBoundaries.withinNepalBoundary).toBe("unavailable");
    expect(noBoundaries.manualReviewRequired).toBe(true);
    expect(noBoundaries.flags).toContain("boundary_data_unavailable");
    expect(noBoundaries.flags).toContain("reference_locality_unverified");

    const chitwanAliasMatch = evaluateBranchLocationConsistency({
      point: { latitude: 27.57983, longitude: 84.49709 },
      precisionMetres: 1.1,
      reference: {
        locality: "Sauraha",
        district: "Chitwan",
        province: "Bagmati Province",
        latitude: 27.57983,
        longitude: 84.49709,
        isBroadCentroid: false,
        verificationStatus: "verified",
      },
      boundariesAvailable: true,
      matchedBoundary: { districtName: "Chitawan", provinceName: "Bagmati Province" },
    });
    expect(chitwanAliasMatch.districtConsistent).toBe("match");
    expect(chitwanAliasMatch.flags).not.toContain("district_mismatch");
  });
});

describe("WGS84 50,000 m boundary and nearest-branch organization ranking", () => {
  test("enforces inclusive 0 km, 49.99 km, exactly 50 km, and excludes 50.01 km", () => {
    const anchor = { latitude: 27.70169, longitude: 85.3206 };
    // Exact 0 m
    expect(distanceWithinRadius(geodesicMetres(anchor, anchor))).toBe(0);

    // Compute exact meridional offsets for 49,990 m, 50,000 m, and 50,010 m via binary search.
    const pointAtNorthMetres = (targetMetres: number) => {
      let lo = anchor.latitude;
      let hi = anchor.latitude + 0.6;
      for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2;
        const d = geodesicMetres(anchor, { latitude: mid, longitude: anchor.longitude })!;
        if (d < targetMetres) lo = mid;
        else hi = mid;
      }
      return { latitude: (lo + hi) / 2, longitude: anchor.longitude };
    };

    const at49990 = geodesicMetres(anchor, pointAtNorthMetres(49_990))!;
    const at50000 = geodesicMetres(anchor, pointAtNorthMetres(50_000))!;
    const at50010 = geodesicMetres(anchor, pointAtNorthMetres(50_010))!;

    expect(distanceWithinRadius(at49990)).toBeCloseTo(49_990, 0);
    expect(distanceWithinRadius(at50000)).toBe(50_000);
    expect(distanceWithinRadius(at50010)).toBeUndefined();
  });

  test("selects nearest eligible branch per organization and orders equal-distance organizations deterministically", () => {
    const ranked = rankNearestOrganizationBranches([
      { organizationId: "org-b", locationId: "loc-b-far", distance: 12_000 },
      { organizationId: "org-b", locationId: "loc-b-near", distance: 5_000 },
      { organizationId: "org-c", locationId: "loc-c-eq", distance: 5_000 },
      { organizationId: "org-a", locationId: "loc-a-eq", distance: 5_000 },
      { organizationId: "org-d", locationId: "loc-d-closest", distance: 1_200 },
    ]);
    expect(ranked.map((r) => [r.organizationId, r.locationId, r.distance])).toEqual([
      ["org-d", "loc-d-closest", 1_200],
      ["org-a", "loc-a-eq", 5_000],
      ["org-b", "loc-b-near", 5_000],
      ["org-c", "loc-c-eq", 5_000],
    ]);
  });
});

describe("Customer matching anchors across all 15 approved category combinations", () => {
  test("preserves independent vs package routing, exact revision identity, and rejects retired/unverified/uncertain/broad/synthetic anchors", () => {
    const refs = new Map<string, VerifiedAnchorRecord>([
      ["kathmandu", { revision: 2, verified: true, retired: false, isBroadCentroid: false, verificationStatus: "verified", provenance: "geonames-cc-by-4" }],
      ["pokhara", { revision: 3, verified: true, retired: false, isBroadCentroid: false, verificationStatus: "verified", provenance: "geonames-cc-by-4" }],
      ["bhaktapur", { revision: 1, verified: true, retired: true, isBroadCentroid: false, verificationStatus: "retired", provenance: "geonames-cc-by-4" }],
      ["chitwan", { revision: 1, verified: false, retired: false, isBroadCentroid: true, verificationStatus: "imported", provenance: "geonames-cc-by-4" }],
      ["bandipur", { revision: 1, verified: false, retired: false, isBroadCentroid: false, verificationStatus: "uncertain", provenance: "geonames-cc-by-4" }],
      ["thamel", { revision: 1, verified: true, retired: false, isBroadCentroid: false, verificationStatus: "verified", provenance: "reviewed-synthetic-fixture" }],
    ]);

    const allCats = [...consumerQuotationCategories] as OpportunityCategory[];
    const subsets: OpportunityCategory[][] = [];
    for (let mask = 1; mask < 1 << allCats.length; mask++) {
      subsets.push(allCats.filter((_, idx) => Boolean(mask & (1 << idx))));
    }
    expect(subsets).toHaveLength(15);

    for (const combo of subsets) {
      const includesTours = combo.includes("tours-experiences");
      const result = resolveCustomerMatchingAnchor({
        selectedCategories: combo,
        tripStartingLocation: { known: "kathmandu", custom: "" },
        serviceMatchingLocation: { known: "pokhara", custom: "" },
        referencePlaces: refs,
        requireRealWorldProvenance: true,
      });
      expect(result.scope).toBe(includesTours ? "package" : "independent");
      expect(result.anchorRole).toBe(includesTours ? "trip_start" : "service_location");
      expect(result.anchorKey).toBe(includesTours ? "kathmandu" : "pokhara");
      expect(result.anchorRevision).toBe(includesTours ? 2 : 3);
      expect(result.eligible).toBe(true);
    }

    // Package with Tours NEVER uses tour meeting point (pokhara) instead of overall trip start (kathmandu).
    const tourPkg = resolveCustomerMatchingAnchor({
      selectedCategories: ["hotels-stays", "tours-experiences"],
      tripStartingLocation: { known: "kathmandu", custom: "" },
      serviceMatchingLocation: { known: "pokhara", custom: "" },
      referencePlaces: refs,
      requireRealWorldProvenance: true,
    });
    expect(tourPkg).toMatchObject({ scope: "package", anchorRole: "trip_start", anchorKey: "kathmandu", anchorRevision: 2, eligible: true });

    // Independent Hotels + Bus keep independent service anchors.
    const hotelBus = resolveCustomerMatchingAnchor({
      selectedCategories: ["hotels-stays", "bus-rentals"],
      tripStartingLocation: { known: "kathmandu", custom: "" },
      serviceMatchingLocation: { known: "pokhara", custom: "" },
      referencePlaces: refs,
      requireRealWorldProvenance: true,
    });
    expect(hotelBus).toMatchObject({ scope: "independent", anchorRole: "service_location", anchorKey: "pokhara", anchorRevision: 3, eligible: true });

    // Retired, broad-centroid, uncertain, synthetic, and custom locations are all rejected.
    expect(resolveCustomerMatchingAnchor({
      selectedCategories: ["hotels-stays"],
      tripStartingLocation: { known: "kathmandu", custom: "" },
      serviceMatchingLocation: { known: "bhaktapur", custom: "" },
      referencePlaces: refs,
      requireRealWorldProvenance: true,
    })).toMatchObject({ eligible: false, reason: "retired_reference_location" });

    expect(resolveCustomerMatchingAnchor({
      selectedCategories: ["hotels-stays"],
      tripStartingLocation: { known: "kathmandu", custom: "" },
      serviceMatchingLocation: { known: "chitwan", custom: "" },
      referencePlaces: refs,
      requireRealWorldProvenance: true,
    })).toMatchObject({ eligible: false, reason: "broad_centroid_location" });

    expect(resolveCustomerMatchingAnchor({
      selectedCategories: ["hotels-stays"],
      tripStartingLocation: { known: "kathmandu", custom: "" },
      serviceMatchingLocation: { known: "bandipur", custom: "" },
      referencePlaces: refs,
      requireRealWorldProvenance: true,
    })).toMatchObject({ eligible: false, reason: "uncertain_reference_location" });

    expect(resolveCustomerMatchingAnchor({
      selectedCategories: ["hotels-stays"],
      tripStartingLocation: { known: "kathmandu", custom: "" },
      serviceMatchingLocation: { known: "thamel", custom: "" },
      referencePlaces: refs,
      requireRealWorldProvenance: true,
    })).toMatchObject({ eligible: false, reason: "synthetic_provenance_ineligible" });

    expect(resolveCustomerMatchingAnchor({
      selectedCategories: ["hotels-stays"],
      tripStartingLocation: { known: "kathmandu", custom: "" },
      serviceMatchingLocation: { known: "", custom: "Private Lodge" },
      referencePlaces: refs,
      requireRealWorldProvenance: true,
    })).toMatchObject({ eligible: false, reason: "custom_or_unknown_location" });
  });
});
