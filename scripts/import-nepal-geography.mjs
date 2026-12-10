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

const operationalPriorityGeonamesIds = new Set([
  "1283240", "1282898", "1283617", "1282931", "1283613", "7934056",
  "1283562", "1283460", "1283329", "1283582", "7953886",
]);

const districtAliases = {
  sindhupalchowk: "sindhupalchok", manag: "manang", dhanusa: "dhanusha",
  kavrepalanchok: "kabhrepalanchok", chitwan: "chitawan", makwanpur: "makawanpur",
  terathum: "terhathum", tanahu: "tanahun", kapilvastu: "kapilbastu",
  nawalpur: "nawalparasie", nawalparasieast: "nawalparasie", parasi: "nawalparasiw",
  nawalparasiwest: "nawalparasiw", easternrukum: "rukume", rukumeast: "rukume",
  westernrukum: "rukumw", rukumwest: "rukumw", ilam: "illam",
};

function normDistrict(s) {
  const c = (s || "").toLowerCase().replace(/\bdistrict\b/g, "").replace(/[^a-z0-9]/g, "");
  return districtAliases[c] || c;
}
function districtsAgree(assigned, poly) {
  const a = normDistrict(assigned), b = normDistrict(poly);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a === "nawalparasi" && (b === "nawalparasie" || b === "nawalparasiw")) return true;
  if (a === "rukum" && (b === "rukume" || b === "rukumw")) return true;
  return false;
}
function inRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function inGeom(lon, lat, geom) {
  const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
  return polys.some((rings) => inRing(lon, lat, rings[0]) && rings.slice(1).every((h) => !inRing(lon, lat, h)));
}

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

function parseBoundaries(raw) {
  const gj = JSON.parse(raw);
  if (gj?.type !== "FeatureCollection" || !Array.isArray(gj.features)) throw new Error("Invalid district GeoJSON.");
  const results = [];
  const seen = new Set();
  for (const f of gj.features) {
    const rawD = f.properties?.DISTRICT?.trim(), pr = f.properties?.PR_NAME?.trim(), sc = Number(f.properties?.STATE_CODE);
    const gt = f.geometry?.type;
    if (!rawD || !pr || !Number.isInteger(sc) || sc < 1 || sc > 7 || (gt !== "Polygon" && gt !== "MultiPolygon")) continue;
    const districtName = rawD.toLowerCase().replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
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

function parseGeonames(text, boundaries = []) {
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
  const pMap = new Map(), dMap = new Map(), mMap = new Map(), adm3Counts = new Map();
  for (const r of rows) {
    if (r.fc === "A" && r.fcode === "ADM1" && r.a1) pMap.set(r.a1, { name: r.ascii, placeKey: canonicalGeonamesMap[r.id]?.placeKey ?? `np-p${slugify(r.a1, 8)}-${slugify(r.ascii, 36)}` });
  }
  for (const r of rows) {
    if (r.fc === "A" && r.fcode === "ADM2") dMap.set(r.id, { name: r.ascii, placeKey: canonicalGeonamesMap[r.id]?.placeKey ?? `np-d${slugify(r.a1 || "0", 6)}-${slugify(r.ascii, 36)}` });
  }
  for (const r of rows) {
    if (r.fc === "A" && r.fcode === "ADM3") {
      mMap.set(r.id, { name: r.ascii, placeKey: canonicalGeonamesMap[r.id]?.placeKey ?? `np-m-${slugify(r.ascii, 36)}-${r.id}` });
      const dk = `${r.a2}::${r.ascii.trim().toLowerCase()}`;
      adm3Counts.set(dk, (adm3Counts.get(dk) || 0) + 1);
    }
  }
  const results = [];
  const seen = new Set();
  for (const r of rows) {
    const canon = canonicalGeonamesMap[r.id];
    const isPriority = operationalPriorityGeonamesIds.has(r.id);
    const isAdm1 = r.fc === "A" && r.fcode === "ADM1";
    const isAdm2 = r.fc === "A" && r.fcode === "ADM2";
    const isAdm3 = r.fc === "A" && r.fcode === "ADM3";
    const isPop = r.fc === "P" && (["PPLC", "PPLA", "PPLA2", "PPLA3"].includes(r.fcode) || (r.fcode === "PPL" && r.pop >= 1000));
    if (!canon && !isPriority && !isAdm1 && !isAdm2 && !isAdm3 && !isPop) continue;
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

    const reasons = [];
    if (isAdm3) {
      const dk = `${r.a2}::${r.ascii.trim().toLowerCase()}`;
      if ((adm3Counts.get(dk) || 0) > 1) {
        reasons.push(`Duplicate GeoNames ADM3 name "${r.ascii}" in ${dist?.name ?? "district"} (GeoNames ID ${r.id}).`);
      }
      if (boundaries.length > 0 && dist?.name) {
        const hit = boundaries.find((b) => r.latitude >= b.minLat && r.latitude <= b.maxLat && r.longitude >= b.minLon && r.longitude <= b.maxLon && inGeom(r.longitude, r.latitude, b.geometry));
        if (!hit) reasons.push("ADM3 centroid falls outside verified Nepal district polygons.");
        else if (!districtsAgree(dist.name, hit.districtName)) reasons.push(`Assigned to ${dist.name} in GeoNames but centroid falls inside ${hit.districtName} boundary polygon.`);
      }
    }
    const verificationStatus = reasons.length > 0 ? "uncertain" : "imported";
    const { nepaliName, aliases } = extractNames(r.alternates, r.ascii, r.name);
    results.push({
      placeKey, locality: r.ascii.slice(0, 100), province: prov?.name ?? null,
      district: isAdm1 ? null : (isAdm2 ? r.ascii : dist?.name ?? null),
      municipality: isAdm1 || isAdm2 ? null : (isAdm3 ? r.ascii : mun?.name ?? null),
      parentPlaceKey: parentPlaceKey === placeKey ? null : parentPlaceKey,
      adminLevel, latitude: r.latitude, longitude: r.longitude, nepaliName, aliases,
      externalSource: "geonames", externalId: r.id, isBroadCentroid,
      isPriorityDestination: isPriority, verificationStatus, uncertaintyReason: reasons.join(" ").slice(0, 500),
      provenance: "geonames-cc-by-4",
    });
  }
  return results.sort((a, b) => a.placeKey.localeCompare(b.placeKey));
}

function sameArr(a, b) {
  return Array.isArray(a) && a.length === b.length && a.every((v, i) => v === b[i]);
}

const client = new Client({ connectionString });
await client.connect();
try {
  await client.query("BEGIN");
  let loadedBoundaries = [];
  if (boundariesPath) {
    const buf = readFileSync(boundariesPath);
    const checksum = createHash("sha256").update(buf).digest("hex");
    loadedBoundaries = parseBoundaries(buf.toString("utf8"));
    let impId;
    const { rows: [exImp] } = await client.query(
      `SELECT id FROM geographic_reference_import WHERE source_name = $1 AND checksum_sha256 = $2`,
      ["Open Knowledge Nepal LocalBoundaries (Districts)", checksum],
    );
    if (exImp) {
      impId = exImp.id;
    } else {
      const { rows: [imp] } = await client.query(
        `INSERT INTO geographic_reference_import
           (source_name, source_url, dataset_version, retrieved_at, license, attribution, checksum_sha256, crs, coverage_notes, record_count)
         VALUES ($1, $2, $3, clock_timestamp(), $4, $5, $6, $7, $8, $9) RETURNING id`,
        [
          "Open Knowledge Nepal LocalBoundaries (Districts)",
          "https://localboundries.oknp.org/",
          datasetVersion,
          "Creative Commons Attribution 4.0 International (CC BY 4.0)",
          "Open Knowledge Nepal LocalBoundaries (https://localboundries.oknp.org), licensed under CC BY 4.0",
          checksum,
          "WGS84 (urn:ogc:def:crs:OGC:1.3:CRS84)",
          "77 Nepal district polygons dissolved from local-level administrative boundaries for point-in-polygon validation.",
          loadedBoundaries.length,
        ],
      );
      impId = imp.id;
    }
    let inserted = 0, updated = 0, unchanged = 0;
    for (const b of loadedBoundaries) {
      const { rows: [ex] } = await client.query(`SELECT import_id FROM geographic_admin_boundary WHERE district_key = $1`, [b.districtKey]);
      if (ex) {
        if (ex.import_id === impId) { unchanged++; continue; }
        await client.query(
          `UPDATE geographic_admin_boundary SET district_name=$2, province_name=$3, state_code=$4, min_lat=$5, max_lat=$6, min_lon=$7, max_lon=$8, geometry=$9::jsonb, import_id=$10, imported_at=clock_timestamp() WHERE district_key=$1`,
          [b.districtKey, b.districtName, b.provinceName, b.stateCode, b.minLat, b.maxLat, b.minLon, b.maxLon, JSON.stringify(b.geometry), impId],
        );
        updated++;
      } else {
        await client.query(
          `INSERT INTO geographic_admin_boundary (district_key, district_name, province_name, state_code, min_lat, max_lat, min_lon, max_lon, geometry, import_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)`,
          [b.districtKey, b.districtName, b.provinceName, b.stateCode, b.minLat, b.maxLat, b.minLon, b.maxLon, JSON.stringify(b.geometry), impId],
        );
        inserted++;
      }
    }
    console.log(JSON.stringify({ dataset: "oknp-localboundaries-districts", checksum, total: loadedBoundaries.length, inserted, updated, unchanged }));
  }

  if (geonamesPath) {
    const buf = readFileSync(geonamesPath);
    const checksum = createHash("sha256").update(buf).digest("hex");
    const places = parseGeonames(buf.toString("utf8"), loadedBoundaries);
    let impId;
    const { rows: [exImp] } = await client.query(
      `SELECT id FROM geographic_reference_import WHERE source_name = $1 AND checksum_sha256 = $2`,
      ["GeoNames Nepal Gazetteer (NP.txt)", checksum],
    );
    if (exImp) {
      impId = exImp.id;
    } else {
      const { rows: [imp] } = await client.query(
        `INSERT INTO geographic_reference_import
           (source_name, source_url, dataset_version, retrieved_at, license, attribution, checksum_sha256, crs, coverage_notes, record_count)
         VALUES ($1, $2, $3, clock_timestamp(), $4, $5, $6, $7, $8, $9) RETURNING id`,
        [
          "GeoNames Nepal Gazetteer (NP.txt)",
          "https://download.geonames.org/export/dump/NP.zip",
          datasetVersion,
          "Creative Commons Attribution 4.0 International (CC BY 4.0)",
          "GeoNames (https://www.geonames.org), licensed under CC BY 4.0",
          checksum,
          "WGS84 (EPSG:4326)",
          "7 provinces, 77 districts, 754 local levels (with duplicate/misplaced records quarantined as uncertain), priority destinations, major localities and canonical anchors. Imported unverified with unknown accuracy.",
          places.length,
        ],
      );
      impId = imp.id;
    }
    let inserted = 0, updated = 0, unchanged = 0, skipped = 0, quarantined = 0;
    for (const p of places) {
      if (p.verificationStatus === "uncertain") quarantined++;
      const { rows: [ex] } = await client.query(
        `SELECT revision, locality, province, district, municipality, parent_place_key, admin_level, latitude, longitude,
                nepali_name, aliases, external_source, external_id, is_broad_centroid, is_priority_destination,
                provenance, verification_status, uncertainty_reason, verified_at, retired_at
           FROM geographic_place WHERE place_key = $1 ORDER BY revision DESC LIMIT 1`,
        [p.placeKey],
      );
      if (ex) {
        const mutable = ex.provenance === p.provenance && ex.verified_at === null && ex.retired_at === null &&
          (ex.verification_status === "imported" || ex.verification_status === "uncertain");
        if (!mutable) { skipped++; continue; }
        const identical = ex.locality === p.locality && ex.province === p.province && ex.district === p.district &&
          ex.municipality === p.municipality && ex.parent_place_key === p.parentPlaceKey && ex.admin_level === p.adminLevel &&
          ex.latitude === p.latitude && ex.longitude === p.longitude && ex.nepali_name === p.nepaliName &&
          sameArr(ex.aliases, p.aliases) && ex.external_source === p.externalSource && ex.external_id === p.externalId &&
          ex.is_broad_centroid === p.isBroadCentroid && ex.is_priority_destination === p.isPriorityDestination &&
          ex.verification_status === p.verificationStatus && ex.uncertainty_reason === p.uncertaintyReason;
        if (identical) { unchanged++; continue; }
        await client.query(
          `UPDATE geographic_place SET locality=$3, province=$4, district=$5, municipality=$6, parent_place_key=$7, admin_level=$8,
             latitude=$9, longitude=$10, nepali_name=$11, aliases=$12, external_source=$13, external_id=$14, import_id=$15,
             is_broad_centroid=$16, is_priority_destination=$17, verification_status=$18, uncertainty_reason=$19
           WHERE place_key=$1 AND revision=$2`,
          [p.placeKey, ex.revision, p.locality, p.province, p.district, p.municipality, p.parentPlaceKey, p.adminLevel,
            p.latitude, p.longitude, p.nepaliName, p.aliases, p.externalSource, p.externalId, impId,
            p.isBroadCentroid, p.isPriorityDestination, p.verificationStatus, p.uncertaintyReason],
        );
        updated++;
        continue;
      }
      await client.query(
        `INSERT INTO geographic_place (place_key, revision, locality, province, district, municipality, parent_place_key, admin_level,
           latitude, longitude, precision_metres, accuracy_basis, provenance, nepali_name, aliases, external_source, external_id,
           import_id, verification_status, uncertainty_reason, is_broad_centroid, is_priority_destination, verified_at)
         VALUES ($1, 1, $2, $3, $4, $5, $6, $7, $8, $9, NULL, 'unknown', $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, NULL)`,
        [p.placeKey, p.locality, p.province, p.district, p.municipality, p.parentPlaceKey, p.adminLevel, p.latitude, p.longitude,
          p.provenance, p.nepaliName, p.aliases, p.externalSource, p.externalId, impId, p.verificationStatus, p.uncertaintyReason,
          p.isBroadCentroid, p.isPriorityDestination],
      );
      inserted++;
    }
    console.log(JSON.stringify({ dataset: "geonames", checksum, total: places.length, inserted, updated, unchanged, skipped, quarantined }));
  }
  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  throw error;
} finally {
  await client.end();
}
