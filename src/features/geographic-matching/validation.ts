import { geodesicMetres, isNepalPoint, type Point } from "./geodesic";

export type GeoJsonGeometry =
  | { type: "Polygon"; coordinates: number[][][] }
  | { type: "MultiPolygon"; coordinates: number[][][][] };

export type AccuracyBasis =
  | "unknown"
  | "operator_field_verification"
  | "official_survey_reference"
  | "corroborated_multiple_sources"
  | "synthetic_fixture";

export type LocationValidationSummary = {
  withinNepalEnvelope: boolean;
  withinNepalBoundary: "verified" | "outside" | "unavailable";
  matchedDistrict: string | null;
  matchedProvince: string | null;
  districtConsistent: "match" | "mismatch" | "unavailable";
  distanceToReferenceMetres: number | null;
  /** Formatting/decimal resolution only — NOT proof of real-world coordinate accuracy. */
  precisionMetres: number;
  decimalResolutionMetres: number;
  manualReviewRequired: true;
  flags: string[];
};

const MAX_ACCEPTABLE_PRECISION_METRES = 1000;
const REFERENCE_DISTANCE_WARNING_METRES = 25_000;

/**
 * Estimates formatting resolution in metres from decimal places at Nepal's
 * latitude (~27.7°N). Decimal precision alone NEVER establishes real-world
 * geographic accuracy or business presence; it only rejects overly coarse input.
 */
export function estimatePrecisionFromDecimalInput(latText: string, lonText: string): number | undefined {
  const lat = Number(latText.trim());
  const lon = Number(lonText.trim());
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return undefined;
  const decimals = (raw: string) => {
    const clean = raw.trim().replace(/^[+-]/, "");
    const dot = clean.indexOf(".");
    return dot === -1 ? 0 : clean.slice(dot + 1).length;
  };
  const minDecimals = Math.min(decimals(latText), decimals(lonText));
  if (minDecimals <= 0) return 111_000;
  if (minDecimals === 1) return 11_100;
  if (minDecimals === 2) return 1_110;
  if (minDecimals === 3) return 111;
  if (minDecimals === 4) return 11.1;
  return 1.1;
}

export function validateCoordinatePair(
  latitude: number,
  longitude: number,
  precisionMetres?: number | null,
): { ok: true; point: Point; precisionMetres: number } | { ok: false; error: string } {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return { ok: false, error: "Enter valid numeric latitude and longitude coordinates." };
  }
  if (!isNepalPoint({ latitude, longitude })) {
    return { ok: false, error: "Coordinates must fall within Nepal's supported geographic range (lat 26–31, lon 80–89)." };
  }
  const resolvedPrecision = precisionMetres ?? 100;
  if (!Number.isFinite(resolvedPrecision) || resolvedPrecision <= 0 || resolvedPrecision > MAX_ACCEPTABLE_PRECISION_METRES) {
    return {
      ok: false,
      error: "Coordinate precision is insufficient. Provide at least 3 decimal places (precision within 1,000 metres).",
    };
  }
  return { ok: true, point: { latitude, longitude }, precisionMetres: Number(resolvedPrecision.toFixed(2)) };
}

function pointInRing(lon: number, lat: number, ring: readonly number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]?.[0], yi = ring[i]?.[1];
    const xj = ring[j]?.[0], yj = ring[j]?.[1];
    if (xi === undefined || yi === undefined || xj === undefined || yj === undefined) continue;
    const intersects = (yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInPolygonRings(lon: number, lat: number, rings: readonly number[][][]): boolean {
  if (!rings.length || !pointInRing(lon, lat, rings[0]!)) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(lon, lat, rings[i]!)) return false;
  }
  return true;
}

/**
 * Ray-casting point-in-polygon check for GeoJSON Polygon / MultiPolygon in WGS84.
 * Used against Open Knowledge Nepal LocalBoundaries district polygons so a
 * bounding rectangle alone is never treated as proof that a point is in Nepal.
 */
export function pointInGeoJsonGeometry(point: Point, geometry: GeoJsonGeometry): boolean {
  if (geometry.type === "Polygon") {
    return pointInPolygonRings(point.longitude, point.latitude, geometry.coordinates);
  }
  return geometry.coordinates.some((polygon) => pointInPolygonRings(point.longitude, point.latitude, polygon));
}

// Known GeoNames <-> Open Knowledge Nepal LocalBoundaries romanization aliases.
const districtRomanizationAliases: Record<string, string> = {
  sindhupalchowk: "sindhupalchok",
  manag: "manang",
  dhanusa: "dhanusha",
  kavrepalanchok: "kabhrepalanchok",
  chitwan: "chitawan",
  makwanpur: "makawanpur",
  terathum: "terhathum",
  tanahu: "tanahun",
  kapilvastu: "kapilbastu",
  nawalpur: "nawalparasie",
  nawalparasieast: "nawalparasie",
  parasi: "nawalparasiw",
  nawalparasiwest: "nawalparasiw",
  easternrukum: "rukume",
  rukumeast: "rukume",
  westernrukum: "rukumw",
  rukumwest: "rukumw",
  ilam: "illam",
};

export function normalizeNepalDistrictName(name: string | null | undefined): string {
  const cleaned = (name ?? "")
    .toLowerCase()
    .replace(/\bdistrict\b/g, "")
    .replace(/[^a-z0-9]/g, "");
  return districtRomanizationAliases[cleaned] ?? cleaned;
}

function districtsMatch(boundaryDistrict: string, referenceDistrict: string): boolean {
  const a = normalizeNepalDistrictName(boundaryDistrict);
  const b = normalizeNepalDistrictName(referenceDistrict);
  if (!a || !b) return false;
  if (a === b) return true;
  if (b === "nawalparasi" && (a === "nawalparasie" || a === "nawalparasiw")) return true;
  if (b === "rukum" && (a === "rukume" || a === "rukumw")) return true;
  return false;
}

export function evaluateBranchLocationConsistency(input: {
  point: Point;
  precisionMetres: number;
  reference: {
    locality: string;
    district: string | null;
    province: string | null;
    latitude: number;
    longitude: number;
    isBroadCentroid: boolean;
    verificationStatus: string;
  };
  boundariesAvailable: boolean;
  matchedBoundary: { districtName: string; provinceName: string } | null;
}): LocationValidationSummary {
  const flags: string[] = [];
  const withinNepalEnvelope = isNepalPoint(input.point);

  let withinNepalBoundary: LocationValidationSummary["withinNepalBoundary"] = "unavailable";
  if (input.boundariesAvailable) {
    withinNepalBoundary = input.matchedBoundary ? "verified" : "outside";
    if (!input.matchedBoundary) flags.push("outside_nepal_boundary");
  } else {
    flags.push("boundary_data_unavailable");
  }

  let districtConsistent: LocationValidationSummary["districtConsistent"] = "unavailable";
  if (input.matchedBoundary && input.reference.district) {
    if (districtsMatch(input.matchedBoundary.districtName, input.reference.district)) {
      districtConsistent = "match";
    } else {
      districtConsistent = "mismatch";
      flags.push("district_mismatch");
    }
  } else if (input.boundariesAvailable && input.matchedBoundary) {
    flags.push("reference_district_unspecified");
  }

  const distance = geodesicMetres(input.point, {
    latitude: input.reference.latitude,
    longitude: input.reference.longitude,
  });
  const distanceToReferenceMetres = distance !== undefined ? Math.round(distance) : null;
  if (distanceToReferenceMetres !== null && distanceToReferenceMetres > REFERENCE_DISTANCE_WARNING_METRES) {
    flags.push("far_from_reference_locality");
  }

  if (input.reference.verificationStatus !== "verified") {
    flags.push("reference_locality_unverified");
  }
  if (input.reference.verificationStatus === "uncertain") {
    flags.push("reference_locality_uncertain");
  }
  if (input.reference.isBroadCentroid) {
    flags.push("reference_is_broad_centroid");
  }

  return {
    withinNepalEnvelope,
    withinNepalBoundary,
    matchedDistrict: input.matchedBoundary?.districtName ?? null,
    matchedProvince: input.matchedBoundary?.provinceName ?? null,
    districtConsistent,
    distanceToReferenceMetres,
    precisionMetres: input.precisionMetres,
    decimalResolutionMetres: input.precisionMetres,
    manualReviewRequired: true,
    flags,
  };
}
