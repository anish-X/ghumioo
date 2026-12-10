import { isNepalPoint } from "./geodesic";
import { normalizeNepalDistrictName, pointInGeoJsonGeometry, type GeoJsonGeometry } from "./validation";

export type ReferenceAdminLevel =
  | "province"
  | "district"
  | "municipality"
  | "locality"
  | "area"
  | "park"
  | "reserve";

export type NormalizedReferencePlace = {
  placeKey: string;
  locality: string;
  province: string | null;
  district: string | null;
  municipality: string | null;
  parentPlaceKey: string | null;
  adminLevel: ReferenceAdminLevel;
  latitude: number;
  longitude: number;
  nepaliName: string | null;
  aliases: string[];
  externalSource: "geonames";
  externalId: string;
  isBroadCentroid: boolean;
  isPriorityDestination: boolean;
  verificationStatus: "imported" | "uncertain";
  uncertaintyReason: string;
  provenance: "geonames-cc-by-4";
};

export type NormalizedDistrictBoundary = {
  districtKey: string;
  districtName: string;
  provinceName: string;
  stateCode: number;
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
  geometry: GeoJsonGeometry;
};

// Preserves stable Ghumioo canonical destination identifiers while recording
// genuine GeoNames provenance and marking broad administrative/area centroids.
export const canonicalGeonamesMap: Record<
  string,
  { placeKey: string; adminLevel: ReferenceAdminLevel; isBroadCentroid: boolean; parentPlaceKey?: string }
> = {
  "1282898": { placeKey: "pokhara", adminLevel: "locality", isBroadCentroid: false },
  "1283240": { placeKey: "kathmandu", adminLevel: "locality", isBroadCentroid: false },
  "12095461": { placeKey: "chitwan", adminLevel: "district", isBroadCentroid: true },
  "1283617": { placeKey: "bhaktapur", adminLevel: "locality", isBroadCentroid: false },
  "1283680": { placeKey: "bandipur", adminLevel: "locality", isBroadCentroid: false },
  "1283731": { placeKey: "annapurna", adminLevel: "area", isBroadCentroid: true },
  "7960548": { placeKey: "ghandruk", adminLevel: "locality", isBroadCentroid: false, parentPlaceKey: "annapurna" },
  "12095458": { placeKey: "bardiya", adminLevel: "district", isBroadCentroid: true },
  "6941110": { placeKey: "koshi-tappu", adminLevel: "reserve", isBroadCentroid: true },
  "7113953": { placeKey: "thamel", adminLevel: "area", isBroadCentroid: false, parentPlaceKey: "kathmandu" },
  "7910868": { placeKey: "lakeside", adminLevel: "area", isBroadCentroid: false, parentPlaceKey: "pokhara" },
  "12095494": { placeKey: "mustang", adminLevel: "district", isBroadCentroid: true },
};

// Proposed initial operator verification priorities (NOT preapproved coordinates;
// all remain imported/unverified with unknown accuracy until authorized review).
export const operationalPriorityGeonamesIds = new Set<string>([
  "1283240", // Kathmandu
  "1282898", // Pokhara
  "1283617", // Bhaktapur
  "1282931", // Lalitpur (Patan)
  "1283613", // Bharatpur
  "7934056", // Sauraha (Chitwan / Ratnanagar)
  "1283562", // Butwal
  "1283460", // Dharan
  "1283329", // Itahari
  "1283582", // Biratnagar
  "7953886", // Birtamod (Jhapa)
]);

const DEVANAGARI_RE = /[\u0900-\u097F]/;
const LATIN_ALIAS_RE = /^[A-Za-z0-9\s.'-]{2,60}$/;

export function slugifyPlacePart(input: string, maxLength = 42): string {
  const cleaned = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const trimmed = cleaned.slice(0, maxLength).replace(/-+$/g, "");
  return trimmed || "place";
}

function extractNames(rawAlternates: string, primaryName: string, asciiName: string) {
  const parts = rawAlternates
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  let nepaliName: string | null = null;
  const aliases = new Set<string>();
  if (asciiName && asciiName !== primaryName) aliases.add(asciiName);
  for (const part of parts) {
    if (!nepaliName && DEVANAGARI_RE.test(part) && part.length <= 100) {
      nepaliName = part;
    }
    if (aliases.size < 12 && (DEVANAGARI_RE.test(part) || LATIN_ALIAS_RE.test(part))) {
      if (part.toLowerCase() !== primaryName.toLowerCase() && part.length <= 80) {
        aliases.add(part);
      }
    }
  }
  return { nepaliName, aliases: [...aliases] };
}

type RawGeonamesRow = {
  id: string;
  name: string;
  ascii: string;
  alternates: string;
  latitude: number;
  longitude: number;
  featureClass: string;
  featureCode: string;
  countryCode: string;
  admin1: string;
  admin2: string;
  admin3: string;
  population: number;
};

function parseGeonamesLine(line: string): RawGeonamesRow | null {
  if (!line || line.startsWith("#")) return null;
  const cols = line.split("\t");
  if (cols.length < 15) return null;
  const countryCode = cols[8]?.trim() ?? "";
  if (countryCode !== "NP") return null;
  const latitude = Number(cols[4]);
  const longitude = Number(cols[5]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !isNepalPoint({ latitude, longitude })) {
    return null;
  }
  const id = cols[0]?.trim() ?? "";
  const name = (cols[1] ?? "").trim();
  const ascii = (cols[2] ?? "").trim() || name;
  if (!id || !name) return null;
  return {
    id,
    name,
    ascii,
    alternates: cols[3] ?? "",
    latitude,
    longitude,
    featureClass: cols[6]?.trim() ?? "",
    featureCode: cols[7]?.trim() ?? "",
    countryCode,
    admin1: cols[10]?.trim() ?? "",
    admin2: cols[11]?.trim() ?? "",
    admin3: cols[12]?.trim() ?? "",
    population: Number(cols[14] ?? 0) || 0,
  };
}

function districtsAgree(assignedDistrict: string, polygonDistrict: string): boolean {
  const a = normalizeNepalDistrictName(assignedDistrict);
  const b = normalizeNepalDistrictName(polygonDistrict);
  if (!a || !b) return false;
  if (a === b) return true;
  // GeoNames leaves split districts Nawalparasi & Rukum unsplit in ADM2 name while OKNP splits _E/_W.
  if (a === "nawalparasi" && (b === "nawalparasie" || b === "nawalparasiw")) return true;
  if (a === "rukum" && (b === "rukume" || b === "rukumw")) return true;
  return false;
}

/**
 * Deterministically parses GeoNames NP.txt into normalized Nepal administrative
 * hierarchy (provinces, districts, municipalities), operational priority destinations,
 * major populated places, and canonical Ghumioo destination anchors.
 *
 * - Never fabricates coordinates, accuracy estimates, or approval timestamps.
 * - Never deletes source records arbitrarily to force a 753 local-level total.
 * - Explicitly quarantines duplicate (district, name) ADM3 records and ADM3
 *   coordinates that fall outside their assigned district polygon as `uncertain`.
 */
export function parseGeonamesNepalText(
  text: string,
  options?: {
    minPopulatedPlacePopulation?: number;
    boundaries?: readonly NormalizedDistrictBoundary[];
  },
): NormalizedReferencePlace[] {
  const minPop = options?.minPopulatedPlacePopulation ?? 1000;
  const boundaries = options?.boundaries ?? [];
  const rows: RawGeonamesRow[] = [];
  for (const line of text.split(/\r?\n/)) {
    const parsed = parseGeonamesLine(line);
    if (parsed) rows.push(parsed);
  }

  const provinceByCode = new Map<string, { name: string; placeKey: string }>();
  const districtById = new Map<string, { name: string; placeKey: string; provinceCode: string }>();
  const municipalityById = new Map<string, { name: string; placeKey: string }>();
  const adm3NameCounts = new Map<string, number>();

  for (const row of rows) {
    if (row.featureClass === "A" && row.featureCode === "ADM1" && row.admin1) {
      const canonical = canonicalGeonamesMap[row.id];
      const placeKey = canonical?.placeKey ?? `np-p${slugifyPlacePart(row.admin1, 8)}-${slugifyPlacePart(row.ascii, 36)}`;
      provinceByCode.set(row.admin1, { name: row.ascii, placeKey });
    }
  }
  for (const row of rows) {
    if (row.featureClass === "A" && row.featureCode === "ADM2") {
      const canonical = canonicalGeonamesMap[row.id];
      const placeKey = canonical?.placeKey ?? `np-d${slugifyPlacePart(row.admin1 || "0", 6)}-${slugifyPlacePart(row.ascii, 36)}`;
      districtById.set(row.id, { name: row.ascii, placeKey, provinceCode: row.admin1 });
    }
  }
  for (const row of rows) {
    if (row.featureClass === "A" && row.featureCode === "ADM3") {
      const canonical = canonicalGeonamesMap[row.id];
      const placeKey = canonical?.placeKey ?? `np-m-${slugifyPlacePart(row.ascii, 36)}-${row.id}`;
      municipalityById.set(row.id, { name: row.ascii, placeKey });
      const dupKey = `${row.admin2}::${row.ascii.trim().toLowerCase()}`;
      adm3NameCounts.set(dupKey, (adm3NameCounts.get(dupKey) ?? 0) + 1);
    }
  }

  const results: NormalizedReferencePlace[] = [];
  const seenKeys = new Set<string>();

  for (const row of rows) {
    const canonical = canonicalGeonamesMap[row.id];
    const isPriority = operationalPriorityGeonamesIds.has(row.id);
    const isAdm1 = row.featureClass === "A" && row.featureCode === "ADM1";
    const isAdm2 = row.featureClass === "A" && row.featureCode === "ADM2";
    const isAdm3 = row.featureClass === "A" && row.featureCode === "ADM3";
    const isMajorPopulated =
      row.featureClass === "P" &&
      (["PPLC", "PPLA", "PPLA2", "PPLA3"].includes(row.featureCode) ||
        (row.featureCode === "PPL" && row.population >= minPop));

    if (!canonical && !isPriority && !isAdm1 && !isAdm2 && !isAdm3 && !isMajorPopulated) continue;

    const province = provinceByCode.get(row.admin1) ?? null;
    const district = districtById.get(row.admin2) ?? null;
    const municipality = municipalityById.get(row.admin3) ?? null;

    let adminLevel: ReferenceAdminLevel;
    let isBroadCentroid: boolean;
    let placeKey: string;
    let parentPlaceKey: string | null = null;

    if (canonical) {
      adminLevel = canonical.adminLevel;
      isBroadCentroid = canonical.isBroadCentroid;
      placeKey = canonical.placeKey;
      parentPlaceKey = canonical.parentPlaceKey ?? municipality?.placeKey ?? district?.placeKey ?? province?.placeKey ?? null;
    } else if (isAdm1) {
      adminLevel = "province";
      isBroadCentroid = true;
      placeKey = province?.placeKey ?? `np-p-${slugifyPlacePart(row.ascii, 36)}-${row.id}`;
      parentPlaceKey = null;
    } else if (isAdm2) {
      adminLevel = "district";
      isBroadCentroid = true;
      placeKey = district?.placeKey ?? `np-d-${slugifyPlacePart(row.ascii, 36)}-${row.id}`;
      parentPlaceKey = province?.placeKey ?? null;
    } else if (isAdm3) {
      adminLevel = "municipality";
      isBroadCentroid = true;
      placeKey = municipality?.placeKey ?? `np-m-${slugifyPlacePart(row.ascii, 36)}-${row.id}`;
      parentPlaceKey = district?.placeKey ?? province?.placeKey ?? null;
    } else {
      adminLevel = "locality";
      isBroadCentroid = false;
      placeKey = `np-l-${slugifyPlacePart(row.ascii, 36)}-${row.id}`;
      parentPlaceKey = municipality?.placeKey ?? district?.placeKey ?? province?.placeKey ?? null;
    }

    if (placeKey.length > 70) {
      placeKey = `${placeKey.slice(0, 56).replace(/-+$/g, "")}-${row.id.slice(-10)}`;
    }
    if (seenKeys.has(placeKey)) continue;
    seenKeys.add(placeKey);

    // Objective administrative discrepancy quarantine (never arbitrarily deleting records).
    const uncertaintyReasons: string[] = [];
    if (isAdm3) {
      const dupKey = `${row.admin2}::${row.ascii.trim().toLowerCase()}`;
      if ((adm3NameCounts.get(dupKey) ?? 0) > 1) {
        uncertaintyReasons.push(
          `Duplicate GeoNames ADM3 name "${row.ascii}" in ${district?.name ?? "district"} (GeoNames ID ${row.id}).`,
        );
      }
      if (boundaries.length > 0 && district?.name) {
        const hit = boundaries.find(
          (b) =>
            row.latitude >= b.minLat &&
            row.latitude <= b.maxLat &&
            row.longitude >= b.minLon &&
            row.longitude <= b.maxLon &&
            pointInGeoJsonGeometry({ latitude: row.latitude, longitude: row.longitude }, b.geometry),
        );
        if (!hit) {
          uncertaintyReasons.push(`ADM3 centroid falls outside verified Nepal district polygons.`);
        } else if (!districtsAgree(district.name, hit.districtName)) {
          uncertaintyReasons.push(
            `Assigned to ${district.name} in GeoNames but centroid falls inside ${hit.districtName} boundary polygon.`,
          );
        }
      }
    }

    const verificationStatus: "imported" | "uncertain" = uncertaintyReasons.length > 0 ? "uncertain" : "imported";
    const { nepaliName, aliases } = extractNames(row.alternates, row.ascii, row.name);
    results.push({
      placeKey,
      locality: row.ascii.slice(0, 100),
      province: province?.name ?? null,
      district: isAdm1 ? null : (isAdm2 ? row.ascii : district?.name ?? null),
      municipality: isAdm1 || isAdm2 ? null : (isAdm3 ? row.ascii : municipality?.name ?? null),
      parentPlaceKey: parentPlaceKey === placeKey ? null : parentPlaceKey,
      adminLevel,
      latitude: row.latitude,
      longitude: row.longitude,
      nepaliName,
      aliases,
      externalSource: "geonames",
      externalId: row.id,
      isBroadCentroid,
      isPriorityDestination: isPriority,
      verificationStatus,
      uncertaintyReason: uncertaintyReasons.join(" ").slice(0, 500),
      provenance: "geonames-cc-by-4",
    });
  }

  return results.sort((a, b) => a.placeKey.localeCompare(b.placeKey));
}

function ringBounds(rings: number[][][]) {
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  for (const ring of rings) {
    for (const point of ring) {
      const lon = point[0], lat = point[1];
      if (typeof lon !== "number" || typeof lat !== "number") continue;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
    }
  }
  return { minLat, maxLat, minLon, maxLon };
}

/**
 * Deterministically parses Open Knowledge Nepal LocalBoundaries district GeoJSON
 * (CC BY 4.0, CRS84 / WGS84) for point-in-polygon Nepal and district validation.
 */
export function parseOknpDistrictGeoJson(rawJson: string): NormalizedDistrictBoundary[] {
  const parsed = JSON.parse(rawJson) as {
    type?: string;
    features?: Array<{
      properties?: { DISTRICT?: string; STATE_CODE?: number | string; PR_NAME?: string };
      geometry?: { type?: string; coordinates?: unknown };
    }>;
  };
  if (parsed?.type !== "FeatureCollection" || !Array.isArray(parsed.features)) {
    throw new Error("Expected a GeoJSON FeatureCollection for Nepal district boundaries.");
  }

  const results: NormalizedDistrictBoundary[] = [];
  const seen = new Set<string>();
  for (const feature of parsed.features) {
    const rawDistrict = feature.properties?.DISTRICT?.trim();
    const provinceName = feature.properties?.PR_NAME?.trim();
    const stateCode = Number(feature.properties?.STATE_CODE);
    const geomType = feature.geometry?.type;
    if (!rawDistrict || !provinceName || !Number.isInteger(stateCode) || stateCode < 1 || stateCode > 7) continue;
    if (geomType !== "Polygon" && geomType !== "MultiPolygon") continue;

    const districtName = rawDistrict
      .toLowerCase()
      .replace(/_/g, " ")
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
    const districtKey = `np-boundary-${slugifyPlacePart(rawDistrict, 45)}`;
    if (seen.has(districtKey)) continue;
    seen.add(districtKey);

    const coords = feature.geometry?.coordinates;
    const allRings = geomType === "Polygon"
      ? (coords as number[][][])
      : (coords as number[][][][]).flat();
    const bounds = ringBounds(allRings);
    if (!Number.isFinite(bounds.minLat) || bounds.minLat < 26 || bounds.maxLat > 31 || bounds.minLon < 80 || bounds.maxLon > 89) {
      continue;
    }

    results.push({
      districtKey,
      districtName,
      provinceName,
      stateCode,
      ...bounds,
      geometry: geomType === "Polygon"
        ? { type: "Polygon", coordinates: coords as number[][][] }
        : { type: "MultiPolygon", coordinates: coords as number[][][][] },
    });
  }

  return results.sort((a, b) => a.districtKey.localeCompare(b.districtKey));
}
