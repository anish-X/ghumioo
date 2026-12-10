import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Client } from "pg";

const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);

if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1" || process.env.GHUMIOO_LOCAL_DEMO === "true") {
  throw new Error("Hosted, production and persistent demo environments are disabled for local geographic reference imports.");
}

const args = process.argv.slice(2);
const scope = args[0];
if (scope !== "--local" && scope !== "--test") {
  throw new Error(
    "Usage: node scripts/import-nepal-geography.mjs <--local|--test> [--geonames=<path/to/NP.txt>] [--boundaries=<path/to/nepal-districts.geojson>] [--version=<date>]",
  );
}

let geonamesPath = "";
let boundariesPath = "";
let datasetVersion = new Date().toISOString().slice(0, 10);
for (const arg of args.slice(1)) {
  if (arg.startsWith("--geonames=")) geonamesPath = arg.slice("--geonames=".length);
  else if (arg.startsWith("--boundaries=")) boundariesPath = arg.slice("--boundaries=".length);
  else if (arg.startsWith("--version=")) datasetVersion = arg.slice("--version=".length);
}
if (!geonamesPath && !boundariesPath) {
  throw new Error("Provide at least one local file: --geonames=<NP.txt> and/or --boundaries=<nepal-districts.geojson>.");
}

const connectionString = process.env.MIGRATION_DATABASE_URL;
if (!connectionString || !URL.canParse(connectionString)) {
  throw new Error("Set MIGRATION_DATABASE_URL to the verified local migration owner connection.");
}
const target = new URL(connectionString);
if (!["postgres:", "postgresql:"].includes(target.protocol) || !loopbackHosts.has(target.hostname) ||
    !target.username || target.search || target.hash || target.pathname === "/ghumioo_demo") {
  throw new Error("Geographic reference import requires a bare loopback PostgreSQL migration URL.");
}
if (scope === "--local" && (target.hostname !== "127.0.0.1" || target.port !== "55432" || target.pathname !== "/ghumioo_dev" || target.username !== "ghumioo_migrator")) {
  throw new Error("Local geographic import requires the project-owned development database from pnpm dev:setup.");
}
if (scope === "--test" && !/^\/[a-z0-9_]+_test$/i.test(target.pathname)) {
  throw new Error("Test geographic import requires a dedicated loopback _test database.");
}

// Lightweight inline parser mirroring src/features/geographic-matching/reference-import.ts
const canonicalGeonamesMap = {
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

const DEVANAGARI_RE = /[\u0900-\u097F]/;
const LATIN_ALIAS_RE = /^[A-Za-z0-9\s.'-]{2,60}$/;
function slugify(input, maxLength = 42) {
  const cleaned = input.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return cleaned.slice(0, maxLength).replace(/-+$/g, "") || "place";
}
function extractNames(rawAlternates, primaryName, asciiName) {
  const parts = rawAlternates.split(",").map((s) => s.trim()).filter(Boolean);
  let nepaliName = null;
  const aliases = new Set();
  if (asciiName && asciiName !== primaryName) aliases.add(asciiName);
  for (const part of parts) {
    if (!nepaliName && DEVANAGARI_RE.test(part) && part.length <= 100) nepaliName = part;
    if (aliases.size < 12 && (DEVANAGARI_RE.test(part) || LATIN_ALIAS_RE.test(part)) && part.toLowerCase() !== primaryName.toLowerCase() && part.length <= 80) {
      aliases.add(part);
    }
  }
  return { nepaliName, aliases: [...aliases] };
}

function parseGeonames(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith("#")) continue;
    const c = line.split("\t");
    if (c.length < 15 || c[8]?.trim() !== "NP") continue;
    const lat = Number(c[4]), lon = Number(c[5]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 26 || lat > 31 || lon < 80 || lon > 89) continue;
    const id = c[0]?.trim(), name = (c[1] ?? "").trim(), ascii = (c[2] ?? "").trim() || name;
    if (!id || !name) continue;
    rows.push({ id, name, ascii, alternates: c[3] ?? "", latitude: lat, longitude: lon, fc: c[6]?.trim(), fcode: c[7]?.trim(), a1: c[10]?.trim(), a2: c[11]?.trim(), a3: c[12]?.trim(), pop: Number(c[14] ?? 0) || 0 });
  }
  const pMap = new Map(), dMap = new Map(), mMap = new Map();
  for (const r of rows) {
    if (r.fc === "A" && r.fcode === "ADM1" && r.a1) pMap.set(r.a1, { name: r.ascii, placeKey: canonicalGeonamesMap[r.id]?.placeKey ?? `np-p${slugify(r.a1, 8)}-${slugify(r.ascii, 36)}` });
  }
  for (const r of rows) {
    if (r.fc === "A" && r.fcode === "ADM2") dMap.set(r.id, { name: r.ascii, placeKey: canonicalGeonamesMap[r.id]?.placeKey ?? `np-d${slugify(r.a1 || "0", 6)}-${slugify(r.ascii, 36)}` });
  }
  for (const r of rows) {
    if (r.fc === "A" && r.fcode === "ADM3") mMap.set(r.id, { name: r.ascii, placeKey: canonicalGeonamesMap[r.id]?.placeKey ?? `np-m-${slugify(r.ascii, 36)}-${r.id}` });
  }
  const results = [];
  const seen = new Set();
  for (const r of rows) {
    const canon = canonicalGeonamesMap[r.id];
    const isAdm1 = r.fc === "A" && r.fcode === "ADM1";
    const isAdm2 = r.fc === "A" && r.fcode === "ADM2";
    const isAdm3 = r.fc === "A" && r.fcode === "ADM3";
    const isPop = r.fc === "P" && (["PPLC", "PPLA", "PPLA2", "PPLA3"].includes(r.fcode) || (r.fcode === "PPL" && r.pop >= 1000));
    if (!canon && !isAdm1 && !isAdm2 && !isAdm3 && !isPop) continue;
    const prov = pMap.get(r.a1) ?? null, dist = dMap.get(r.a2) ?? null, mun = mMap.get(r.a3) ?? null;
    let adminLevel, isBroadCentroid, placeKey, parentPlaceKey = null;
    if (canon) {
      ({ adminLevel, isBroadCentroid, placeKey } = canon);
      parentPlaceKey = canon.parentPlaceKey ?? mun?.placeKey ?? dist?.placeKey ?? prov?.placeKey ?? null;
    } else if (isAdm1) {
      adminLevel = "province"; isBroadCentroid = true; placeKey = prov?.placeKey ?? `np-p-${slugify(r.ascii, 36)}-${r.id}`;
    } else if (isAdm2) {
      adminLevel = "district"; isBroadCentroid = true; placeKey = dist?.placeKey ?? `np-d-${slugify(r.ascii, 36)}-${r.id}`; parentPlaceKey = prov?.placeKey ?? null;
    } else if (isAdm3) {
      adminLevel = "municipality"; isBroadCentroid = true; placeKey = mun?.placeKey ?? `np-m-${slugify(r.ascii, 36)}-${r.id}`; parentPlaceKey = dist?.placeKey ?? prov?.placeKey ?? null;
    } else {
      adminLevel = "locality"; isBroadCentroid = false; placeKey = `np-l-${slugify(r.ascii, 36)}-${r.id}`; parentPlaceKey = mun?.placeKey ?? dist?.placeKey ?? prov?.placeKey ?? null;
    }
    if (placeKey.length > 70) placeKey = `${placeKey.slice(0, 56).replace(/-+$/g, "")}-${r.id.slice(-10)}`;
    if (seen.has(placeKey)) continue;
    seen.add(placeKey);
    const { nepaliName, aliases } = extractNames(r.alternates, r.ascii, r.name);
    results.push({
      placeKey, locality: r.ascii.slice(0, 100), province: prov?.name ?? null,
      district: isAdm1 ? null : (isAdm2 ? r.ascii : dist?.name ?? null),
      municipality: isAdm1 || isAdm2 ? null : (isAdm3 ? r.ascii : mun?.name ?? null),
      parentPlaceKey: parentPlaceKey === placeKey ? null : parentPlaceKey,
      adminLevel, latitude: r.latitude, longitude: r.longitude, nepaliName, aliases,
      externalSource: "geonames", externalId: r.id, isBroadCentroid, provenance: "geonames-cc-by-4",
    });
  }
  return results.sort((a, b) => a.placeKey.localeCompare(b.placeKey));
}

function parseBoundaries(raw) {
  const gj = JSON.parse(raw);
  if (gj?.type !== "FeatureCollection" || !Array.isArray(gj.features)) throw new Error("Invalid district GeoJSON.");
  const results = [];
  const seen = new Set();
  for (const f of gj.features) {
    const rawD = f.properties?.DISTRICT?.trim(), pr = f.properties?.PR_NAME?.trim(), sc = Number(f.properties?.STATE_CODE);
    const gt = f.geometry?.type;
    if (!rawD || !pr || !Number.isInteger(sc) || sc < 1 || sc > 7 || (gt !== "Polygon" && gt !== "MultiPolygon")) continue;
    const districtName = rawD.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase());
    const districtKey = `np-boundary-${slugify(rawD, 45)}`;
    if (seen.has(districtKey)) continue;
    seen.add(districtKey);
    const rings = gt === "Polygon" ? f.geometry.coordinates : f.geometry.coordinates.flat();
    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    for (const ring of rings) {
      for (const [lon, lat] of ring) {
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
      }
    }
    if (!Number.isFinite(minLat) || minLat < 26 || maxLat > 31 || minLon < 80 || maxLon > 89) continue;
    results.push({ districtKey, districtName, provinceName: pr, stateCode: sc, minLat, maxLat, minLon, maxLon, geometry: f.geometry });
  }
  return results.sort((a, b) => a.districtKey.localeCompare(b.districtKey));
}

const client = new Client({ connectionString });
await client.connect();
try {
  await client.query("BEGIN");
  if (geonamesPath) {
    const buf = readFileSync(geonamesPath);
    const checksum = createHash("sha256").update(buf).digest("hex");
    const places = parseGeonames(buf.toString("utf8"));
    const { rows: [imp] } = await client.query(
      `INSERT INTO geographic_reference_import
         (source_name, source_url, dataset_version, retrieved_at, license, attribution, checksum_sha256, crs, coverage_notes, record_count)
       VALUES ($1, $2, $3, clock_timestamp(), $4, $5, $6, $7, $8, $9)
       ON CONFLICT (source_name, checksum_sha256) DO UPDATE
         SET dataset_version = excluded.dataset_version, record_count = excluded.record_count
       RETURNING id`,
      [
        "GeoNames Nepal Gazetteer (NP.txt)",
        "https://download.geonames.org/export/dump/NP.zip",
        datasetVersion,
        "Creative Commons Attribution 4.0 International (CC BY 4.0)",
        "GeoNames (https://www.geonames.org), licensed under CC BY 4.0",
        checksum,
        "WGS84 (EPSG:4326)",
        "7 provinces, 77 districts, 754 local levels, major populated places and canonical Ghumioo destination references. Imported unverified with unknown source precision.",
        places.length,
      ],
    );
    let inserted = 0, updated = 0, skipped = 0;
    for (const p of places) {
      const { rows: [ex] } = await client.query(
        `SELECT revision, provenance, verification_status, verified_at FROM geographic_place WHERE place_key = $1 ORDER BY revision DESC LIMIT 1`,
        [p.placeKey],
      );
      if (ex) {
        if (ex.provenance === p.provenance && ex.verified_at === null && ex.verification_status === "imported") {
          await client.query(
            `UPDATE geographic_place SET locality=$3, province=$4, district=$5, municipality=$6, parent_place_key=$7, admin_level=$8,
               latitude=$9, longitude=$10, nepali_name=$11, aliases=$12, external_source=$13, external_id=$14, import_id=$15, is_broad_centroid=$16
             WHERE place_key=$1 AND revision=$2`,
            [p.placeKey, ex.revision, p.locality, p.province, p.district, p.municipality, p.parentPlaceKey, p.adminLevel, p.latitude, p.longitude, p.nepaliName, p.aliases, p.externalSource, p.externalId, imp.id, p.isBroadCentroid],
          );
          updated++;
        } else skipped++;
        continue;
      }
      await client.query(
        `INSERT INTO geographic_place (place_key, revision, locality, province, district, municipality, parent_place_key, admin_level,
           latitude, longitude, precision_metres, provenance, nepali_name, aliases, external_source, external_id, import_id, verification_status, is_broad_centroid, verified_at)
         VALUES ($1, 1, $2, $3, $4, $5, $6, $7, $8, $9, NULL, $10, $11, $12, $13, $14, $15, 'imported', $16, NULL)`,
        [p.placeKey, p.locality, p.province, p.district, p.municipality, p.parentPlaceKey, p.adminLevel, p.latitude, p.longitude, p.provenance, p.nepaliName, p.aliases, p.externalSource, p.externalId, imp.id, p.isBroadCentroid],
      );
      inserted++;
    }
    console.log(JSON.stringify({ dataset: "geonames", checksum, total: places.length, inserted, updated, skipped }));
  }

  if (boundariesPath) {
    const buf = readFileSync(boundariesPath);
    const checksum = createHash("sha256").update(buf).digest("hex");
    const boundaries = parseBoundaries(buf.toString("utf8"));
    const { rows: [imp] } = await client.query(
      `INSERT INTO geographic_reference_import
         (source_name, source_url, dataset_version, retrieved_at, license, attribution, checksum_sha256, crs, coverage_notes, record_count)
       VALUES ($1, $2, $3, clock_timestamp(), $4, $5, $6, $7, $8, $9)
       ON CONFLICT (source_name, checksum_sha256) DO UPDATE
         SET dataset_version = excluded.dataset_version, record_count = excluded.record_count
       RETURNING id`,
      [
        "Open Knowledge Nepal LocalBoundaries (Districts)",
        "https://localboundries.oknp.org/",
        datasetVersion,
        "Creative Commons Attribution 4.0 International (CC BY 4.0)",
        "Open Knowledge Nepal LocalBoundaries (https://localboundries.oknp.org), licensed under CC BY 4.0",
        checksum,
        "WGS84 (urn:ogc:def:crs:OGC:1.3:CRS84)",
        "77 Nepal district polygons dissolved from local-level administrative boundaries for point-in-polygon validation.",
        boundaries.length,
      ],
    );
    for (const b of boundaries) {
      await client.query(
        `INSERT INTO geographic_admin_boundary (district_key, district_name, province_name, state_code, min_lat, max_lat, min_lon, max_lon, geometry, import_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
         ON CONFLICT (district_key) DO UPDATE
           SET district_name=excluded.district_name, province_name=excluded.province_name, state_code=excluded.state_code,
               min_lat=excluded.min_lat, max_lat=excluded.max_lat, min_lon=excluded.min_lon, max_lon=excluded.max_lon,
               geometry=excluded.geometry, import_id=excluded.import_id, imported_at=clock_timestamp()`,
        [b.districtKey, b.districtName, b.provinceName, b.stateCode, b.minLat, b.maxLat, b.minLon, b.maxLon, JSON.stringify(b.geometry), imp.id],
      );
    }
    console.log(JSON.stringify({ dataset: "oknp-localboundaries-districts", checksum, total: boundaries.length }));
  }
  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  throw error;
} finally {
  await client.end();
}
