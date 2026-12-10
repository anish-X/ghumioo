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
  const { rows: [row] } = await client.query<{ id: string }>(
    `INSERT INTO geographic_reference_import
       (source_name, source_url, dataset_version, retrieved_at, license, attribution, checksum_sha256, crs, coverage_notes, record_count)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (source_name, checksum_sha256) DO UPDATE
       SET dataset_version = excluded.dataset_version,
           retrieved_at = excluded.retrieved_at,
           coverage_notes = excluded.coverage_notes,
           record_count = excluded.record_count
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

/**
 * Idempotently imports normalized Nepal reference places into geographic_place.
 * Never marks imported rows as verified, never fabricates precision estimates,
 * and never overwrites operator-verified or synthetic-fixture rows.
 */
export async function importReferencePlaces(
  client: PoolClient,
  metadata: ReferenceDatasetMetadata,
  places: readonly NormalizedReferencePlace[],
) {
  const importId = await recordReferenceImport(client, metadata, places.length);
  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  for (const place of places) {
    // Do not overwrite an existing synthetic fixture or operator-verified revision.
    const { rows: [existing] } = await client.query<{
      revision: number;
      provenance: string;
      verification_status: string;
      verified_at: Date | null;
    }>(
      `SELECT revision, provenance, verification_status, verified_at
         FROM geographic_place
        WHERE place_key = $1
        ORDER BY revision DESC
        LIMIT 1`,
      [place.placeKey],
    );

    if (existing) {
      if (existing.provenance === place.provenance && existing.verified_at === null && existing.verification_status === "imported") {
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
                  is_broad_centroid = $16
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
          ],
        );
        updated++;
      } else {
        skipped++;
      }
      continue;
    }

    await client.query(
      `INSERT INTO geographic_place (
         place_key, revision, locality, province, district, municipality, parent_place_key,
         admin_level, latitude, longitude, precision_metres, provenance,
         nepali_name, aliases, external_source, external_id, import_id,
         verification_status, is_broad_centroid, verified_at
       ) VALUES (
         $1, 1, $2, $3, $4, $5, $6,
         $7, $8, $9, NULL, $10,
         $11, $12, $13, $14, $15,
         'imported', $16, NULL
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
        place.isBroadCentroid,
      ],
    );
    inserted++;
  }

  return { importId, total: places.length, inserted, updated, skipped };
}

/**
 * Idempotently imports Open Knowledge Nepal LocalBoundaries district polygons
 * for point-in-polygon Nepal and district consistency checks.
 */
export async function importDistrictBoundaries(
  client: PoolClient,
  metadata: ReferenceDatasetMetadata,
  boundaries: readonly NormalizedDistrictBoundary[],
) {
  const importId = await recordReferenceImport(client, metadata, boundaries.length);
  for (const boundary of boundaries) {
    await client.query(
      `INSERT INTO geographic_admin_boundary
         (district_key, district_name, province_name, state_code, min_lat, max_lat, min_lon, max_lon, geometry, import_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
       ON CONFLICT (district_key) DO UPDATE
         SET district_name = excluded.district_name,
             province_name = excluded.province_name,
             state_code = excluded.state_code,
             min_lat = excluded.min_lat,
             max_lat = excluded.max_lat,
             min_lon = excluded.min_lon,
             max_lon = excluded.max_lon,
             geometry = excluded.geometry,
             import_id = excluded.import_id,
             imported_at = clock_timestamp()`,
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
  }
  return { importId, total: boundaries.length };
}
