import "server-only";
import type { PoolClient } from "pg";
import type { NormalizedDistrictBoundary, NormalizedReferencePlace } from "@/features/geographic-matching/reference-import";

export type ReferenceDatasetMetadata = {
  sourceName: string;
  sourceUrl: string;
  datasetVersion: string;
  retrievedAt: Date;
  license: string;
  attribution: string;
  checksumSha256: string;
  crs: string;
  coverageNotes: string;
};

export async function recordReferenceImport(
  client: PoolClient,
  metadata: ReferenceDatasetMetadata,
  recordCount: number,
) {
  const { rows: [existing] } = await client.query<{ id: string }>(
    `SELECT id FROM geographic_reference_import WHERE source_name = $1 AND checksum_sha256 = $2`,
    [metadata.sourceName, metadata.checksumSha256],
  );
  if (existing) return existing.id;

  const { rows: [row] } = await client.query<{ id: string }>(
    `INSERT INTO geographic_reference_import
       (source_name, source_url, dataset_version, retrieved_at, license, attribution, checksum_sha256, crs, coverage_notes, record_count)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id`,
    [
      metadata.sourceName,
      metadata.sourceUrl,
      metadata.datasetVersion,
      metadata.retrievedAt,
      metadata.license,
      metadata.attribution,
      metadata.checksumSha256,
      metadata.crs,
      metadata.coverageNotes,
      recordCount,
    ],
  );
  return row!.id;
}

function sameStringArray(a: readonly string[] | null, b: readonly string[]) {
  if (!a || a.length !== b.length) return false;
  return a.every((v, idx) => v === b[idx]);
}

/**
 * Idempotently imports normalized Nepal reference places into geographic_place.
 * - Never marks imported rows as verified or assigns invented accuracy.
 * - Quarantines uncertain administrative discrepancies without deleting source records.
 * - Never overwrites verified, retired, rejected, or synthetic-fixture rows.
 * - Skips unnecessary SQL UPDATEs when an existing unverified row is already identical.
 */
export async function importReferencePlaces(
  client: PoolClient,
  metadata: ReferenceDatasetMetadata,
  places: readonly NormalizedReferencePlace[],
) {
  const importId = await recordReferenceImport(client, metadata, places.length);
  let inserted = 0;
  let updated = 0;
  let unchanged = 0;
  let skipped = 0;
  let quarantined = 0;

  for (const place of places) {
    if (place.verificationStatus === "uncertain") quarantined++;
    const { rows: [existing] } = await client.query<{
      revision: number;
      locality: string;
      province: string | null;
      district: string | null;
      municipality: string | null;
      parent_place_key: string | null;
      admin_level: string;
      latitude: number;
      longitude: number;
      nepali_name: string | null;
      aliases: string[];
      external_source: string | null;
      external_id: string | null;
      is_broad_centroid: boolean;
      is_priority_destination: boolean;
      provenance: string;
      verification_status: string;
      uncertainty_reason: string;
      verified_at: Date | null;
      retired_at: Date | null;
    }>(
      `SELECT revision, locality, province, district, municipality, parent_place_key, admin_level,
              latitude, longitude, nepali_name, aliases, external_source, external_id,
              is_broad_centroid, is_priority_destination, provenance, verification_status,
              uncertainty_reason, verified_at, retired_at
         FROM geographic_place
        WHERE place_key = $1
        ORDER BY revision DESC
        LIMIT 1`,
      [place.placeKey],
    );

    if (existing) {
      const mutableUnverified =
        existing.provenance === place.provenance &&
        existing.verified_at === null &&
        existing.retired_at === null &&
        (existing.verification_status === "imported" || existing.verification_status === "uncertain");

      if (!mutableUnverified) {
        skipped++;
        continue;
      }

      const identical =
        existing.locality === place.locality &&
        existing.province === place.province &&
        existing.district === place.district &&
        existing.municipality === place.municipality &&
        existing.parent_place_key === place.parentPlaceKey &&
        existing.admin_level === place.adminLevel &&
        existing.latitude === place.latitude &&
        existing.longitude === place.longitude &&
        existing.nepali_name === place.nepaliName &&
        sameStringArray(existing.aliases, place.aliases) &&
        existing.external_source === place.externalSource &&
        existing.external_id === place.externalId &&
        existing.is_broad_centroid === place.isBroadCentroid &&
        existing.is_priority_destination === place.isPriorityDestination &&
        existing.verification_status === place.verificationStatus &&
        existing.uncertainty_reason === place.uncertaintyReason;

      if (identical) {
        unchanged++;
        continue;
      }

      await client.query(
        `UPDATE geographic_place
            SET locality = $3,
                province = $4,
                district = $5,
                municipality = $6,
                parent_place_key = $7,
                admin_level = $8,
                latitude = $9,
                longitude = $10,
                nepali_name = $11,
                aliases = $12,
                external_source = $13,
                external_id = $14,
                import_id = $15,
                is_broad_centroid = $16,
                is_priority_destination = $17,
                verification_status = $18,
                uncertainty_reason = $19
          WHERE place_key = $1 AND revision = $2`,
        [
          place.placeKey,
          existing.revision,
          place.locality,
          place.province,
          place.district,
          place.municipality,
          place.parentPlaceKey,
          place.adminLevel,
          place.latitude,
          place.longitude,
          place.nepaliName,
          place.aliases,
          place.externalSource,
          place.externalId,
          importId,
          place.isBroadCentroid,
          place.isPriorityDestination,
          place.verificationStatus,
          place.uncertaintyReason,
        ],
      );
      updated++;
      continue;
    }

    await client.query(
      `INSERT INTO geographic_place (
         place_key, revision, locality, province, district, municipality, parent_place_key,
         admin_level, latitude, longitude, precision_metres, accuracy_basis, provenance,
         nepali_name, aliases, external_source, external_id, import_id,
         verification_status, uncertainty_reason, is_broad_centroid, is_priority_destination, verified_at
       ) VALUES (
         $1, 1, $2, $3, $4, $5, $6,
         $7, $8, $9, NULL, 'unknown', $10,
         $11, $12, $13, $14, $15,
         $16, $17, $18, $19, NULL
       )`,
      [
        place.placeKey,
        place.locality,
        place.province,
        place.district,
        place.municipality,
        place.parentPlaceKey,
        place.adminLevel,
        place.latitude,
        place.longitude,
        place.provenance,
        place.nepaliName,
        place.aliases,
        place.externalSource,
        place.externalId,
        importId,
        place.verificationStatus,
        place.uncertaintyReason,
        place.isBroadCentroid,
        place.isPriorityDestination,
      ],
    );
    inserted++;
  }

  return { importId, total: places.length, inserted, updated, unchanged, skipped, quarantined };
}

/**
 * Idempotently imports Open Knowledge Nepal LocalBoundaries district polygons
 * for point-in-polygon Nepal and district consistency checks, avoiding
 * unnecessary UPDATE writes when the stored polygon and import match.
 */
export async function importDistrictBoundaries(
  client: PoolClient,
  metadata: ReferenceDatasetMetadata,
  boundaries: readonly NormalizedDistrictBoundary[],
) {
  const importId = await recordReferenceImport(client, metadata, boundaries.length);
  let inserted = 0;
  let updated = 0;
  let unchanged = 0;

  for (const boundary of boundaries) {
    const { rows: [existing] } = await client.query<{ import_id: string }>(
      `SELECT import_id FROM geographic_admin_boundary WHERE district_key = $1`,
      [boundary.districtKey],
    );
    if (existing) {
      if (existing.import_id === importId) {
        unchanged++;
        continue;
      }
      await client.query(
        `UPDATE geographic_admin_boundary
            SET district_name = $2,
                province_name = $3,
                state_code = $4,
                min_lat = $5,
                max_lat = $6,
                min_lon = $7,
                max_lon = $8,
                geometry = $9::jsonb,
                import_id = $10,
                imported_at = clock_timestamp()
          WHERE district_key = $1`,
        [
          boundary.districtKey,
          boundary.districtName,
          boundary.provinceName,
          boundary.stateCode,
          boundary.minLat,
          boundary.maxLat,
          boundary.minLon,
          boundary.maxLon,
          JSON.stringify(boundary.geometry),
          importId,
        ],
      );
      updated++;
      continue;
    }

    await client.query(
      `INSERT INTO geographic_admin_boundary
         (district_key, district_name, province_name, state_code, min_lat, max_lat, min_lon, max_lon, geometry, import_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)`,
      [
        boundary.districtKey,
        boundary.districtName,
        boundary.provinceName,
        boundary.stateCode,
        boundary.minLat,
        boundary.maxLat,
        boundary.minLon,
        boundary.maxLon,
        JSON.stringify(boundary.geometry),
        importId,
      ],
    );
    inserted++;
  }
  return { importId, total: boundaries.length, inserted, updated, unchanged };
}
