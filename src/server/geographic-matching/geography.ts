import "server-only";
import type { PoolClient } from "pg";
import type { OpportunityCategory } from "@/features/opportunities/contract";
import { distanceWithinRadius, geodesicMetres, geographicBox, radiusMetres, type Point } from "@/features/geographic-matching/geodesic";
import type { OperatingScope } from "@/features/geographic-matching/eligibility";

export type Place = Point & { key: string; revision: number };
export type Branch = OperatingScope & Point & { locationId: string; organizationId: string };

export async function verifiedPlace(client: PoolClient, key: string | null, cutoff: Date) {
  if (!key) return;
  const { rows: [place] } = await client.query<Place>(
    `SELECT place_key AS key, revision,latitude,longitude FROM geographic_place
     WHERE place_key = $1 AND verified_at <= $2 AND retired_at IS NULL`, [key, cutoff],
  );
  return place;
}

export const branchProjection = `b.id AS "locationId", b.organization_id AS "organizationId",
  p.latitude,p.longitude,s.locality_keys AS localities,s.unit_capacity AS "unitCapacity",
  s.party_capacity AS "partyCapacity",s.capabilities`;

export const branchJoin = `FROM geographic_place p
  JOIN supplier_operating_location b ON (b.place_key,b.place_revision) = (p.place_key,p.revision)
  JOIN supplier_operating_scope s ON s.location_id = b.id`;

export const branchActive = `p.verified_at IS NOT NULL AND p.retired_at IS NULL
  AND b.approved_at IS NOT NULL AND b.revoked_at IS NULL AND s.revoked_at IS NULL`;

export function nearbyBranchQuery(native: boolean) {
  const nearby = native
    ? `ST_DWithin(ST_SetSRID(ST_MakePoint(p.longitude,p.latitude),4326)::geography,
        ST_SetSRID(ST_MakePoint($3,$4),4326)::geography,$5,true)`
    : `p.latitude BETWEEN $3 AND $4 AND p.longitude BETWEEN $5 AND $6`;
  return `SELECT ${branchProjection} ${branchJoin}
    WHERE s.category_id = $1 AND ${branchActive}
      AND p.verified_at <= $2 AND b.approved_at <= $2 AND s.approved_at <= $2
      AND ${nearby} ORDER BY b.organization_id,b.id`;
}

export async function nearbyBranches(client: PoolClient, anchor: Place, category: OpportunityCategory, cutoff: Date) {
  const { rows: [backend] } = await client.query<{ spatial: boolean }>(
    "SELECT to_regclass('geographic_place_spheroid') IS NOT NULL AS spatial",
  );
  const native = backend?.spatial === true;
  const bounds = native ? [anchor.longitude, anchor.latitude, radiusMetres + 0.0001] : geographicBox(anchor);
  const { rows } = await client.query<Branch>(nearbyBranchQuery(native), [category, cutoff, ...bounds]);
  return rows.flatMap(branch => {
    const distance = distanceWithinRadius(geodesicMetres(anchor, branch));
    return distance === undefined ? [] : [{ ...branch, distance }];
  });
}

export async function lockCurrentBranch(client: PoolClient, id: string, category: OpportunityCategory) {
  const { rows: [branch] } = await client.query<Branch>(
    `SELECT ${branchProjection} ${branchJoin} WHERE b.id = $1 AND s.category_id = $2
      AND ${branchActive} FOR SHARE OF p,b,s`, [id, category],
  );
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
  return (await lockGrantedLocations(client,[id])).has(id);
}

export async function lockGrantedLocations(client: PoolClient, grants: string[]) {
  if (!grants.length) return new Set<string>();
  const { rows } = await client.query<{id:string}>(
    `SELECT g.id FROM supplier_opportunity g
     JOIN geographic_match_job j ON j.id = g.match_job_id
     JOIN geographic_place a ON (a.place_key,a.revision) = (j.anchor_key,j.anchor_revision)
     JOIN supplier_operating_location b ON b.id = g.operating_location_id
     JOIN geographic_place p ON (p.place_key,p.revision) = (b.place_key,b.place_revision)
     JOIN supplier_operating_scope s ON (s.location_id,s.category_id) = (b.id,g.category_id)
     WHERE g.id = ANY($1::uuid[]) AND a.retired_at IS NULL AND a.verified_at IS NOT NULL AND ${branchActive}
     ORDER BY a.place_key,a.revision,b.id,p.place_key,p.revision,s.category_id
     FOR SHARE OF a,b,p,s`, [grants],
  );
  return new Set(rows.map(row => row.id));
}
