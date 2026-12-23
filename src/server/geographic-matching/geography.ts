import "server-only";
import type { PoolClient } from "pg";
import type { OpportunityCategory } from "@/features/opportunities/contract";
import {
  distanceWithinRadius,
  geodesicMetres,
  geographicBox,
  isNepalPoint,
  radiusMetres,
  type Point,
} from "@/features/geographic-matching/geodesic";
import { rankNearestOrganizationBranches, type OperatingScope } from "@/features/geographic-matching/eligibility";

export type Place = Point & { key: string; revision: number; provenance?: string };
export type Branch = OperatingScope & Point & { locationId: string; organizationId: string; provenance?: string };
export type RankedBranch = Branch & { distance: number };
export type ProvenanceMode = "any" | "real_world" | "synthetic";

export async function verifiedPlace(
  client: PoolClient,
  key: string | null,
  cutoff: Date,
  options?: {
    provenanceMode?: ProvenanceMode;
    revision?: number | null;
    lock?: boolean;
  },
) {
  if (!key) return;
  const mode = options?.provenanceMode ?? "any";
  const provenanceClause =
    mode === "real_world"
      ? `AND provenance <> 'reviewed-synthetic-fixture' AND accuracy_basis <> 'unknown'`
      : mode === "synthetic"
        ? `AND provenance = 'reviewed-synthetic-fixture'`
        : "";
  const params: unknown[] = [key, cutoff];
  let revisionClause = "";
  if (options?.revision !== undefined && options.revision !== null) {
    params.push(options.revision);
    revisionClause = `AND revision = $${params.length}`;
  }
  const lockClause = options?.lock ? "FOR SHARE" : "";
  const { rows: [place] } = await client.query<Place>(
    `SELECT place_key AS key, revision, latitude, longitude, provenance
       FROM geographic_place
      WHERE place_key = $1
        AND verified_at IS NOT NULL
        AND verified_at <= $2
        AND retired_at IS NULL
        AND verification_status = 'verified'
        AND NOT is_broad_centroid
        AND precision_metres IS NOT NULL
        AND precision_metres > 0
        AND precision_metres <= 1000
        ${provenanceClause}
        ${revisionClause}
        ${lockClause}`,
    params,
  );
  if (!place || !isNepalPoint(place)) return;
  return place;
}

// Explicit provenance-specific coordinate selection: real-world branches ALWAYS
// use actual branch coordinates (b.latitude, b.longitude) and NEVER fall back
// to reference locality coordinates (p.latitude, p.longitude).
export const branchProjection = `b.id AS "locationId", b.organization_id AS "organizationId",
  CASE WHEN b.location_provenance = 'reviewed-synthetic-fixture' THEN p.latitude ELSE b.latitude END AS latitude,
  CASE WHEN b.location_provenance = 'reviewed-synthetic-fixture' THEN p.longitude ELSE b.longitude END AS longitude,
  b.location_provenance AS provenance, s.locality_keys AS localities, s.unit_capacity AS "unitCapacity",
  s.party_capacity AS "partyCapacity", s.capabilities`;

export const branchJoin = `FROM geographic_place p
  JOIN supplier_operating_location b ON (b.place_key,b.place_revision) = (p.place_key,p.revision)
  JOIN supplier_operating_scope s ON s.location_id = b.id`;

export const branchActive = `p.verified_at IS NOT NULL AND p.retired_at IS NULL
  AND p.verification_status = 'verified' AND NOT p.is_broad_centroid
  AND (p.provenance = 'reviewed-synthetic-fixture' OR p.accuracy_basis <> 'unknown')
  AND b.approved_at IS NOT NULL AND b.revoked_at IS NULL AND b.status = 'approved'
  AND s.revoked_at IS NULL
  AND (p.provenance = 'reviewed-synthetic-fixture') = (b.location_provenance = 'reviewed-synthetic-fixture')
  AND (b.location_provenance = 'reviewed-synthetic-fixture' OR (
    b.latitude IS NOT NULL AND b.longitude IS NOT NULL
    AND b.coordinate_precision_metres IS NOT NULL
    AND b.coordinate_precision_metres > 0 AND b.coordinate_precision_metres <= 1000
  ))`;

/**
 * Builds the bounded spatial candidate query using the EXACT same authoritative
 * coordinate columns as final WGS84 distance evaluation:
 * - Real-world branches (`syntheticOnly === false`): filters exclusively on
 *   `b.latitude` / `b.longitude` using `supplier_operating_location_coords_idx`
 *   (portable PostgreSQL) or `supplier_operating_location_spheroid` (optional PostGIS).
 * - Synthetic fixtures (`syntheticOnly === true`): isolated legacy fixture path
 *   filtering on `p.latitude` / `p.longitude` using `geographic_place_box` or
 *   `geographic_place_spheroid`.
 */
export function nearbyBranchQuery(native: boolean, syntheticOnly: boolean, scopedOrganization = false) {
  const organizationClause = scopedOrganization ? `AND b.organization_id = $${native ? 6 : 7}` : "";
  if (!syntheticOnly) {
    const nearby = native
      ? `ST_DWithin(ST_SetSRID(ST_MakePoint(b.longitude, b.latitude), 4326)::geography,
          ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography, $5, true)`
      : `b.latitude BETWEEN $3 AND $4 AND b.longitude BETWEEN $5 AND $6`;
    return `SELECT ${branchProjection} ${branchJoin}
      WHERE s.category_id = $1 AND ${branchActive}
        AND b.location_provenance <> 'reviewed-synthetic-fixture'
        AND p.provenance <> 'reviewed-synthetic-fixture'
        AND p.verified_at <= $2 AND b.approved_at <= $2 AND s.approved_at <= $2
        AND ${nearby} ${organizationClause}
      ORDER BY b.organization_id, b.id`;
  }

  const nearby = native
    ? `ST_DWithin(ST_SetSRID(ST_MakePoint(p.longitude, p.latitude), 4326)::geography,
        ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography, $5, true)`
    : `p.latitude BETWEEN $3 AND $4 AND p.longitude BETWEEN $5 AND $6`;
  return `SELECT ${branchProjection} ${branchJoin}
    WHERE s.category_id = $1 AND ${branchActive}
      AND b.location_provenance = 'reviewed-synthetic-fixture'
      AND p.provenance = 'reviewed-synthetic-fixture'
      AND p.verified_at <= $2 AND b.approved_at <= $2 AND s.approved_at <= $2
      AND ${nearby} ${organizationClause}
    ORDER BY b.organization_id, b.id`;
}

export async function nearbyBranches(
  client: PoolClient,
  anchor: Place,
  category: OpportunityCategory,
  cutoff: Date,
  options?: {
    provenanceMode?: "real_world" | "synthetic";
    organizationId?: string;
    /** Native PostGIS stays disabled for real-world matching unless explicitly opted in after parity verification. */
    allowNativePostGis?: boolean;
  },
): Promise<RankedBranch[]> {
  if (!isNepalPoint(anchor)) return [];
  const anchorIsSynthetic = anchor.provenance === undefined || anchor.provenance === "reviewed-synthetic-fixture";
  if (options?.provenanceMode === "real_world" && anchorIsSynthetic) return [];
  if (options?.provenanceMode === "synthetic" && !anchorIsSynthetic) return [];
  const syntheticOnly = options?.provenanceMode ? options.provenanceMode === "synthetic" : anchorIsSynthetic;

  let native = false;
  if (syntheticOnly) {
    const { rows: [backend] } = await client.query<{ spatial: boolean }>(
      `SELECT to_regclass('geographic_place_spheroid') IS NOT NULL AS spatial`,
    );
    native = backend?.spatial === true;
  } else if (options?.allowNativePostGis === true) {
    const { rows: [backend] } = await client.query<{ spatial: boolean }>(
      `SELECT to_regclass('supplier_operating_location_spheroid') IS NOT NULL AS spatial`,
    );
    native = backend?.spatial === true;
  }

  const bounds = native ? [anchor.longitude, anchor.latitude, radiusMetres + 0.0001] : geographicBox(anchor);
  const params = [category, cutoff, ...bounds, ...(options?.organizationId ? [options.organizationId] : [])];
  const { rows } = await client.query<Branch>(nearbyBranchQuery(native, syntheticOnly, Boolean(options?.organizationId)), params);
  return rows.flatMap((branch) => {
    if (!Number.isFinite(branch.latitude) || !Number.isFinite(branch.longitude) || !isNepalPoint(branch)) {
      return [];
    }
    const distance = distanceWithinRadius(geodesicMetres(anchor, branch));
    return distance === undefined ? [] : [{ ...branch, distance }];
  });
}

/**
 * Evaluates candidate branches and returns one nearest eligible branch per
 * organization, ordered nearest organizations first with deterministic tie-breaking.
 */
export async function nearestEligibleOrganizations(
  client: PoolClient,
  anchor: Place,
  category: OpportunityCategory,
  cutoff: Date,
  options?: {
    provenanceMode?: "real_world" | "synthetic";
    allowNativePostGis?: boolean;
  },
): Promise<RankedBranch[]> {
  const candidates = await nearbyBranches(client, anchor, category, cutoff, options);
  return rankNearestOrganizationBranches(candidates);
}

export async function lockCurrentBranch(
  client: PoolClient,
  id: string,
  category: OpportunityCategory,
  options?: { provenanceMode?: ProvenanceMode },
) {
  const mode = options?.provenanceMode ?? "any";
  const provenanceClause =
    mode === "real_world"
      ? `AND b.location_provenance <> 'reviewed-synthetic-fixture' AND p.provenance <> 'reviewed-synthetic-fixture'`
      : mode === "synthetic"
        ? `AND b.location_provenance = 'reviewed-synthetic-fixture' AND p.provenance = 'reviewed-synthetic-fixture'`
        : "";
  const { rows: [branch] } = await client.query<Branch>(
    `SELECT ${branchProjection} ${branchJoin} WHERE b.id = $1 AND s.category_id = $2
      AND ${branchActive} ${provenanceClause} FOR SHARE OF p,b,s`,
    [id, category],
  );
  if (!branch || !Number.isFinite(branch.latitude) || !Number.isFinite(branch.longitude) || !isNepalPoint(branch)) {
    return;
  }
  return branch;
}

// All callers authorize the request and tenant first. Locks serialize against
// maintenance revocation to prevent a stale decision after waiting.
export async function lockGrantGeography(client: PoolClient, id: string) {
  const { rows: [record] } = await client.query<{ matchId: string | null; allowed: boolean }>(
    `SELECT g.match_job_id AS "matchId", EXISTS (
      SELECT 1 FROM live_geographic_grant WHERE id = g.id
    ) AS allowed FROM supplier_opportunity g WHERE g.id = $1`, [id],
  );
  if (!record) return false;
  if (!record.matchId) return true;
  if (!record.allowed) return false;
  return (await lockGrantedLocations(client, [id])).has(id);
}

export async function lockGrantedLocations(client: PoolClient, grants: string[]) {
  if (!grants.length) return new Set<string>();
  const { rows } = await client.query<{ id: string }>(
    `SELECT g.id FROM supplier_opportunity g
     JOIN geographic_match_job j ON j.id = g.match_job_id
     JOIN geographic_place a ON (a.place_key,a.revision) = (j.anchor_key,j.anchor_revision)
     JOIN supplier_operating_location b ON b.id = g.operating_location_id
     JOIN geographic_place p ON (p.place_key,p.revision) = (b.place_key,b.place_revision)
     JOIN supplier_operating_scope s ON (s.location_id,s.category_id) = (b.id,g.category_id)
     WHERE g.id = ANY($1::uuid[])
       AND a.retired_at IS NULL AND a.verified_at IS NOT NULL AND a.verification_status = 'verified' AND NOT a.is_broad_centroid
       AND (a.provenance = 'reviewed-synthetic-fixture' OR a.accuracy_basis <> 'unknown')
       AND (a.provenance = 'reviewed-synthetic-fixture') = (p.provenance = 'reviewed-synthetic-fixture')
       AND (j.policy IN ('service-50000-wgs84-real-v1', 'package-50000-wgs84-real-v1')) = (a.provenance <> 'reviewed-synthetic-fixture')
       AND ${branchActive}
     ORDER BY a.place_key,a.revision,b.id,p.place_key,p.revision,s.category_id
     FOR SHARE OF a,b,p,s`, [grants],
  );
  return new Set(rows.map((row) => row.id));
}
