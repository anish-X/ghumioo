import { describe, expect, test } from "vitest";
import { consumerQuotationCategories } from "@/config/category-capabilities";
import {
  parseGeonamesNepalText,
  parseOknpDistrictGeoJson,
} from "@/features/geographic-matching/reference-import";
import { resolveCustomerMatchingAnchor } from "@/features/geographic-matching/service-location";
import {
  estimatePrecisionFromDecimalInput,
  evaluateBranchLocationConsistency,
  pointInGeoJsonGeometry,
  validateCoordinatePair,
  type GeoJsonGeometry,
} from "@/features/geographic-matching/validation";
import type { OpportunityCategory } from "@/features/opportunities/contract";

const sampleGeonames = [
  "12095450\tGandaki Pradesh\tGandaki Pradesh\tGandaki,Province 4,गण्डकी प्रदेश\t28.38431\t84.03806\tA\tADM1\tNP\t\t4\t\t\t\t0\t\t0\tAsia/Kathmandu\t2024-01-01",
  "12095483\tKaski\tKaski\tKaski District,कास्की\t28.33333\t84.00000\tA\tADM2\tNP\t\t4\t12095483\t\t\t0\t\t0\tAsia/Kathmandu\t2024-01-01",
  "12096181\tPokhara Metropolitan City\tPokhara Metropolitan City\tPokhara Lekhnath\t28.23000\t83.99000\tA\tADM3\tNP\t\t4\t12095483\t12096181\t\t0\t\t0\tAsia/Kathmandu\t2024-01-01",
  "1282898\tPokhara\tPokhara\tPKR,Pokhra,पोखरा\t28.26689\t83.96851\tP\tPPLA\tNP\t\t4\t12095483\t12096181\t\t600051\t\t827\tAsia/Kathmandu\t2024-01-01",
  "7910868\tLakeside\tLakeside\tpokhara,पोखरा\t28.21111\t83.95898\tP\tPPL\tNP\t\t4\t12095483\t12096181\t\t0\t\t820\tAsia/Kathmandu\t2024-01-01",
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

describe("Nepal geographic reference dataset parsing", () => {
  test("deterministically parses hierarchy, preserves canonical IDs, extracts genuine Nepali names, and flags broad centroids", () => {
    const first = parseGeonamesNepalText(sampleGeonames);
    const second = parseGeonamesNepalText(sampleGeonames);
    expect(first).toEqual(second);

    // Out-of-Nepal coordinates are excluded.
    expect(first.find((p) => p.externalId === "9999999")).toBeUndefined();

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
      provenance: "geonames-cc-by-4",
    });
    expect(pokhara?.aliases).toContain("PKR");

    const chitwan = first.find((p) => p.placeKey === "chitwan");
    expect(chitwan).toMatchObject({
      placeKey: "chitwan",
      adminLevel: "district",
      isBroadCentroid: true,
      nepaliName: "चितवन",
    });

    const lakeside = first.find((p) => p.placeKey === "lakeside");
    expect(lakeside?.parentPlaceKey).toBe("pokhara");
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
      minLat: 28.1,
      maxLat: 28.5,
      minLon: 83.7,
      maxLon: 84.2,
    });
  });
});

describe("Coordinate validation and Nepal boundary consistency", () => {
  test("rejects coarse precision and out-of-range coordinates", () => {
    expect(estimatePrecisionFromDecimalInput("28.2", "83.9")).toBe(11_100);
    expect(estimatePrecisionFromDecimalInput("28.21", "83.96")).toBe(1_110);
    expect(estimatePrecisionFromDecimalInput("28.211", "83.959")).toBe(111);
    expect(estimatePrecisionFromDecimalInput("28.21111", "83.95898")).toBe(1.1);

    expect(validateCoordinatePair(28.21, 83.96, 1110).ok).toBe(false);
    expect(validateCoordinatePair(10.0, 83.96, 10).ok).toBe(false);
    expect(validateCoordinatePair(Number.NaN, 83.96, 10).ok).toBe(false);
    expect(validateCoordinatePair(28.21111, 83.95898, 10).ok).toBe(true);
  });

  test("uses point-in-polygon rather than a bounding box alone and flags missing boundaries or mismatches", () => {
    expect(pointInGeoJsonGeometry({ latitude: 28.2111, longitude: 83.9589 }, sampleKaskiPolygon)).toBe(true);
    // Inside Nepal envelope (26..31, 80..89) but outside the Kaski polygon:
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

    const districtMismatch = evaluateBranchLocationConsistency({
      point: { latitude: 27.70169, longitude: 85.3206 },
      precisionMetres: 1.1,
      reference: {
        locality: "Pokhara",
        district: "Kaski",
        province: "Gandaki Pradesh",
        latitude: 28.26689,
        longitude: 83.96851,
        isBroadCentroid: false,
        verificationStatus: "verified",
      },
      boundariesAvailable: true,
      matchedBoundary: { districtName: "Kathmandu", provinceName: "Bagmati Province" },
    });
    expect(districtMismatch.withinNepalBoundary).toBe("verified");
    expect(districtMismatch.districtConsistent).toBe("mismatch");
    expect(districtMismatch.flags).toContain("district_mismatch");
    expect(districtMismatch.flags).toContain("far_from_reference_locality");
  });
});

describe("Customer matching anchors across all 15 approved category combinations", () => {
  test("preserves independent vs Tours & Experiences package routing and never silently verifies unknown/unverified places", () => {
    const verified = new Set(["kathmandu", "pokhara"]);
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
        verifiedPlaceKeys: verified,
      });
      expect(result.scope).toBe(includesTours ? "package" : "independent");
      expect(result.anchorKey).toBe(includesTours ? "kathmandu" : "pokhara");
      expect(result.eligible).toBe(true);
    }

    // Custom/unknown location never produces matching-ready coordinates:
    const customOnly = resolveCustomerMatchingAnchor({
      selectedCategories: ["hotels-stays"],
      tripStartingLocation: { known: "kathmandu", custom: "" },
      serviceMatchingLocation: { known: "", custom: "My Private Resort" },
      verifiedPlaceKeys: verified,
    });
    expect(customOnly).toEqual({
      scope: "independent",
      anchorKey: null,
      eligible: false,
      reason: "custom_or_unknown_location",
    });

    // Unverified/broad-centroid canonical place (e.g. chitwan not in verified set) remains ineligible:
    const unverifiedPlace = resolveCustomerMatchingAnchor({
      selectedCategories: ["hotels-stays"],
      tripStartingLocation: { known: "kathmandu", custom: "" },
      serviceMatchingLocation: { known: "chitwan", custom: "" },
      verifiedPlaceKeys: verified,
    });
    expect(unverifiedPlace).toEqual({
      scope: "independent",
      anchorKey: "chitwan",
      eligible: false,
      reason: "unverified_reference_location",
    });
  });
});
