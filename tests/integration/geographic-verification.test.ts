import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { geodesicMetres } from "@/features/geographic-matching/geodesic";
import {
  parseGeonamesNepalText,
  parseOknpDistrictGeoJson,
} from "@/features/geographic-matching/reference-import";
import {
  lockCurrentBranch,
  nearbyBranches,
  nearestEligibleOrganizations,
  verifiedPlace,
} from "@/server/geographic-matching/geography";
import {
  closeSupplierBranch,
  readOperatorLocationQueue,
  readSupplierLocationsWorkspace,
  reviewReferencePlace,
  reviewSupplierBranch,
  saveSupplierBranchDraft,
  submitSupplierBranch,
} from "@/server/geographic-matching/locations";
import { importDistrictBoundaries, importReferencePlaces } from "@/server/geographic-matching/reference-import";
import { startFoundation } from "../support/foundation";
import { approveFixtureSupplier, fixtureUserId } from "../support/opportunities";

type Actor = Awaited<ReturnType<typeof identity>>;
let app: Awaited<ReturnType<typeof startFoundation>>;
let supplierOwner: Actor;
let supplierMember: Actor;
let otherSupplierOwner: Actor;
let thirdSupplierOwner: Actor;
let operator: Actor;
let conflictedOperator: Actor;
let supplierOrgId: string;
let otherOrgId: string;
let thirdOrgId: string;

async function identity(name: string) {
  const actor = await app.provision(undefined, name);
  return { ...actor, id: await fixtureUserId(app.admin, actor.email) };
}

function mut(actor: Actor) {
  const headers = new Headers(actor.session);
  headers.set("Origin", app.baseURL);
  headers.set("Host", new URL(app.baseURL).host);
  return headers;
}

const sampleGeonamesText = [
  "12095447\tKoshi\tKoshi\tKoshi Province\t27.23006\t87.18018\tA\tADM1\tNP\t\t1\t\t\t\t0\t\t0\tAsia/Kathmandu\t2026-12-10",
  "12095450\tGandaki Pradesh\tGandaki Pradesh\tGandaki,Province 4,गण्डकी प्रदेश\t28.38431\t84.03806\tA\tADM1\tNP\t\t4\t\t\t\t0\t\t0\tAsia/Kathmandu\t2026-12-10",
  "12095483\tKaski\tKaski\tKaski District,कास्की\t28.33333\t84.00000\tA\tADM2\tNP\t\t4\t12095483\t\t\t0\t\t0\tAsia/Kathmandu\t2026-12-10",
  "12095528\tTaplejung\tTaplejung\tताप्लेजुङ\t27.50000\t87.70000\tA\tADM2\tNP\t\t1\t12095528\t\t\t0\t\t0\tAsia/Kathmandu\t2026-12-10",
  "12095563\tMeringden\tMeringden\t\t26.99653\t87.71286\tA\tADM3\tNP\t\t1\t12095528\t12095563\t\t0\t\t0\tAsia/Kathmandu\t2019-10-16",
  "12095997\tMeringden\tMeringden\t\t27.48237\t87.54417\tA\tADM3\tNP\t\t1\t12095528\t12095997\t\t0\t\t0\tAsia/Kathmandu\t2019-10-16",
  "12096181\tPokhara Metropolitan City\tPokhara Metropolitan City\tPokhara\t28.23000\t83.99000\tA\tADM3\tNP\t\t4\t12095483\t12096181\t\t0\t\t0\tAsia/Kathmandu\t2026-12-10",
  "1282898\tPokhara\tPokhara\tPKR,Pokhra,पोखरा\t28.26689\t83.96851\tP\tPPLA\tNP\t\t4\t12095483\t12096181\t\t600051\t\t827\tAsia/Kathmandu\t2026-12-10",
  "7910868\tLakeside\tLakeside\tpokhara,पोखरा\t28.21111\t83.95898\tP\tPPL\tNP\t\t4\t12095483\t12096181\t\t0\t\t820\tAsia/Kathmandu\t2026-12-10",
  "1283680\tBandipur\tBandipur\tबन्दीपुर\t27.93884\t84.40688\tP\tPPL\tNP\t\t4\t12095483\t12096181\t\t0\t\t1030\tAsia/Kathmandu\t2026-12-10",
  "12095461\tChitwan\tChitwan\tChitawan,चितवन\t27.61796\t84.45318\tA\tADM2\tNP\t\t3\t12095461\t\t\t0\t\t0\tAsia/Kathmandu\t2026-12-10",
].join("\n");

// Wide test polygon covering Gandaki region (Pokhara + Bandipur + 50 km offset north) for spatial boundary tests.
const sampleBoundariesGeoJson = JSON.stringify({
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { DISTRICT: "KASKI", STATE_CODE: 4, PR_NAME: "Gandaki Province" },
      geometry: {
        type: "Polygon",
        coordinates: [[
          [83.5, 27.8],
          [84.6, 27.8],
          [84.6, 28.9],
          [83.5, 28.9],
          [83.5, 27.8],
        ]],
      },
    },
  ],
});

beforeAll(async () => {
  app = await startFoundation(3198, true, true, false, true, true, {
    hostname: "localhost",
    platformFixtures: false,
  });
  for (const [key, value] of Object.entries(app.env)) if (value) vi.stubEnv(key, value);
  vi.stubEnv("GHUMIOO_TEST_PLATFORM_FIXTURES", "false");

  [supplierOwner, supplierMember, otherSupplierOwner, thirdSupplierOwner, operator, conflictedOperator] =
    await Promise.all([
      identity("Supplier Owner Geo"),
      identity("Supplier Member Geo"),
      identity("Other Supplier Geo"),
      identity("Third Supplier Geo"),
      identity("Unconflicted Geo Operator"),
      identity("Conflicted Geo Operator"),
    ]);

  supplierOrgId = await approveFixtureSupplier(app.admin, supplierOwner.id, "Pokhara Rides Pvt Ltd", [
    { category: "transport", destinations: ["pokhara", "lakeside"] },
  ]);
  otherOrgId = await approveFixtureSupplier(app.admin, otherSupplierOwner.id, "Other Carrier Pvt Ltd", [
    { category: "transport", destinations: ["pokhara"] },
  ]);
  thirdOrgId = await approveFixtureSupplier(app.admin, thirdSupplierOwner.id, "Third Carrier Pvt Ltd", [
    { category: "transport", destinations: ["pokhara"] },
  ]);

  await app.admin.query(
    `INSERT INTO organization_membership (organization_id, user_id, role, status) VALUES ($1, $2, 'member', 'active')`,
    [supplierOrgId, supplierMember.id],
  );

  for (const op of [operator, conflictedOperator]) {
    await app.admin.query(`INSERT INTO platform_administrator (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, [op.id]);
    await app.admin.query(
      `INSERT INTO geographic_location_operator (user_id, auth_generation)
       SELECT id, decision_auth_generation FROM "user" WHERE id = $1
       ON CONFLICT (user_id) DO UPDATE SET auth_generation = excluded.auth_generation`,
      [op.id],
    );
  }
  await app.admin.query(
    `INSERT INTO organization_membership (organization_id, user_id, role, status) VALUES ($1, $2, 'admin', 'active')`,
    [otherOrgId, conflictedOperator.id],
  );
});

let boundaryImportId: string | undefined;

afterAll(async () => {
  try {
    // This suite imports a partial Gandaki polygon. Later serial suites need their own boundary context.
    if (boundaryImportId) {
      await app.admin.query("DELETE FROM geographic_admin_boundary WHERE import_id = $1", [boundaryImportId]);
    }
  } finally {
    await app?.close();
    vi.unstubAllEnvs();
  }
});

async function grantWebAuthnAssurance(userId: string, verifiedSecondsAgo: number) {
  const { rows: [session] } = await app.admin.query<{ id: string }>(
    `SELECT id FROM "session" WHERE "userId" = $1 ORDER BY "createdAt" DESC LIMIT 1`,
    [userId],
  );
  const { rows: [grant] } = await app.admin.query<{ grant_id: string; gen: number }>(
    `SELECT p.grant_id, u.decision_auth_generation AS gen
       FROM platform_administrator p JOIN "user" u ON u.id = p.user_id
      WHERE p.user_id = $1`,
    [userId],
  );
  const { rows: [cred] } = await app.admin.query<{ id: string }>(
    `INSERT INTO operator_credential (credential_id, user_id, grant_id, public_key, signature_counter, device_type, backed_up)
     VALUES ($1, $2, $3, $4, 1, 'singleDevice', false)
     ON CONFLICT (credential_id) DO UPDATE SET signature_counter = operator_credential.signature_counter + 1
     RETURNING id`,
    [`test-cred-${userId}-${randomUUID().slice(0, 8)}`, userId, grant!.grant_id, Buffer.from("synthetic-key")],
  );
  await app.admin.query(`DELETE FROM operator_assurance WHERE session_id = $1`, [session!.id]);
  await app.admin.query(
    `INSERT INTO operator_assurance (session_id, user_id, grant_id, auth_generation, credential_id, verified_at, expires_at)
     SELECT $1, $2, $3, $4, $5, v, v + interval '25 minutes'
       FROM (SELECT clock_timestamp() - make_interval(secs => $6) AS v) t`,
    [session!.id, userId, grant!.grant_id, grant!.gen, cred!.id, verifiedSecondsAgo],
  );
}

function pointNorthOf(origin: { latitude: number; longitude: number }, targetMetres: number) {
  let lo = origin.latitude;
  let hi = origin.latitude + 0.7;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const d = geodesicMetres(origin, { latitude: mid, longitude: origin.longitude })!;
    if (d < targetMetres) lo = mid;
    else hi = mid;
  }
  return { latitude: (lo + hi) / 2, longitude: origin.longitude };
}

test("Phase 6.3B.2A end-to-end: quarantine, idempotent repeat import, accuracy basis, actual branch coordinates vs centroid, relocation vs correction, branch closure, and concurrency", async () => {
  const runSuffix = randomUUID().slice(0, 8);
  const pokharaKey = `pokhara-verify-${runSuffix}`;
  const bandipurKey = `bandipur-verify-${runSuffix}`;
  const chitwanKey = `chitwan-verify-${runSuffix}`;
  const synthKey = `synth-pokhara-${runSuffix}`;

  const parsedPlaces = parseGeonamesNepalText(sampleGeonamesText);
  const places = parsedPlaces.map((p) => ({
    ...p,
    placeKey:
      p.placeKey === "pokhara"
        ? pokharaKey
        : p.placeKey === "bandipur"
          ? bandipurKey
          : p.placeKey === "chitwan"
            ? chitwanKey
            : `${p.placeKey}-${runSuffix}`,
    parentPlaceKey: p.parentPlaceKey ? `${p.parentPlaceKey}-${runSuffix}` : null,
    externalId: `${p.externalId}-${runSuffix}`,
  }));
  const boundaries = parseOknpDistrictGeoJson(sampleBoundariesGeoJson)
    .map(boundary => ({ ...boundary, districtKey: `${boundary.districtKey}-${runSuffix}` }));
  const uncertainPlace = places.find((p) => p.verificationStatus === "uncertain")!;
  expect(uncertainPlace).toBeDefined();

  const client = await app.admin.connect();
  try {
    await client.query("BEGIN");
    const firstImport = await importReferencePlaces(
      client,
      {
        sourceName: `GeoNames Nepal Gazetteer (NP.txt) ${runSuffix}`,
        sourceUrl: "https://download.geonames.org/export/dump/NP.zip",
        datasetVersion: "2026-12-10",
        retrievedAt: new Date("2026-12-10T03:00:00Z"),
        license: "Creative Commons Attribution 4.0 International (CC BY 4.0)",
        attribution: "GeoNames (https://www.geonames.org), licensed under CC BY 4.0",
        checksumSha256: "a".repeat(64),
        crs: "WGS84 (EPSG:4326)",
        coverageNotes: "Focused integrity slice",
      },
      places,
    );
    // Second identical import performs ZERO unnecessary SQL UPDATEs (unchanged === places.length, updated === 0).
    const secondImport = await importReferencePlaces(
      client,
      {
        sourceName: `GeoNames Nepal Gazetteer (NP.txt) ${runSuffix}`,
        sourceUrl: "https://download.geonames.org/export/dump/NP.zip",
        datasetVersion: "2026-12-10",
        retrievedAt: new Date("2026-12-10T03:00:00Z"),
        license: "Creative Commons Attribution 4.0 International (CC BY 4.0)",
        attribution: "GeoNames (https://www.geonames.org), licensed under CC BY 4.0",
        checksumSha256: "a".repeat(64),
        crs: "WGS84 (EPSG:4326)",
        coverageNotes: "Focused integrity slice",
      },
      places,
    );
    const b1 = await importDistrictBoundaries(
      client,
      {
        sourceName: `Open Knowledge Nepal LocalBoundaries (Districts) ${runSuffix}`,
        sourceUrl: "https://localboundries.oknp.org/",
        datasetVersion: "2026-10-09",
        retrievedAt: new Date("2026-12-10T03:00:00Z"),
        license: "Creative Commons Attribution 4.0 International (CC BY 4.0)",
        attribution: "Open Knowledge Nepal LocalBoundaries (https://localboundries.oknp.org), licensed under CC BY 4.0",
        checksumSha256: "b".repeat(64),
        crs: "WGS84 (urn:ogc:def:crs:OGC:1.3:CRS84)",
        coverageNotes: "Wide Gandaki polygon test slice",
      },
      boundaries,
    );
    const b2 = await importDistrictBoundaries(
      client,
      {
        sourceName: `Open Knowledge Nepal LocalBoundaries (Districts) ${runSuffix}`,
        sourceUrl: "https://localboundries.oknp.org/",
        datasetVersion: "2026-10-09",
        retrievedAt: new Date("2026-12-10T03:00:00Z"),
        license: "Creative Commons Attribution 4.0 International (CC BY 4.0)",
        attribution: "Open Knowledge Nepal LocalBoundaries (https://localboundries.oknp.org), licensed under CC BY 4.0",
        checksumSha256: "b".repeat(64),
        crs: "WGS84 (urn:ogc:def:crs:OGC:1.3:CRS84)",
        coverageNotes: "Wide Gandaki polygon test slice",
      },
      boundaries,
    );
    await client.query(
      `INSERT INTO geographic_place (place_key, revision, locality, province, district, latitude, longitude, precision_metres, provenance, verified_at)
       VALUES ($1, 1, 'Synthetic Pokhara', 'Gandaki', 'Kaski', 28.26689, 83.96851, 1, 'reviewed-synthetic-fixture', clock_timestamp())`,
      [synthKey],
    );
    await client.query("COMMIT");
    boundaryImportId = b1.importId;

    expect(firstImport.inserted).toBe(places.length);
    expect(firstImport.quarantined).toBe(2);
    expect(secondImport.inserted).toBe(0);
    expect(secondImport.updated).toBe(0);
    expect(secondImport.unchanged).toBe(places.length);
    expect(b1.inserted + b1.updated + b1.unchanged).toBe(1);
    expect(b2.unchanged).toBe(1);

    // Imported and synthetic places remain ineligible for real-world matching.
    expect(await verifiedPlace(client, pokharaKey, new Date(), { provenanceMode: "real_world" })).toBeUndefined();
    expect(await verifiedPlace(client, uncertainPlace.placeKey, new Date(), { provenanceMode: "real_world" })).toBeUndefined();
    expect(await verifiedPlace(client, synthKey, new Date(), { provenanceMode: "real_world" })).toBeUndefined();
  } finally {
    client.release();
  }

  // 1. Reject outside-polygon, unapproved category, member, cross-tenant, and quarantined place selection.
  await expect(
    saveSupplierBranchDraft(mut(supplierOwner), supplierOrgId, {
      branchName: "Outside Polygon Branch",
      businessAddress: "Outside test polygon",
      placeKey: pokharaKey,
      latitude: 27.70169,
      longitude: 85.3206,
      coordinatePrecisionMetres: 10,
      coordinateSource: "manual_entry",
      supportingEvidence: "Test",
      coverage: [{ category: "transport", localityKeys: [pokharaKey], unitCapacity: 5, partyCapacity: 20, capabilities: [] }],
    }),
  ).rejects.toThrow(/outside Nepal/i);

  await expect(
    saveSupplierBranchDraft(mut(supplierOwner), supplierOrgId, {
      branchName: "Quarantined Locality Branch",
      businessAddress: "Meringden Road",
      placeKey: uncertainPlace.placeKey,
      latitude: 28.21111,
      longitude: 83.95898,
      coordinatePrecisionMetres: 10,
      coordinateSource: "manual_entry",
      supportingEvidence: "",
      coverage: [{ category: "transport", localityKeys: [pokharaKey], unitCapacity: 5, partyCapacity: 20, capabilities: [] }],
    }),
  ).rejects.toThrow(/non-quarantined/i);

  await expect(
    saveSupplierBranchDraft(mut(supplierOwner), supplierOrgId, {
      branchName: "Unauthorized Category Branch",
      businessAddress: "Lakeside Road, Pokhara",
      placeKey: pokharaKey,
      latitude: 28.21111,
      longitude: 83.95898,
      coordinatePrecisionMetres: 10,
      coordinateSource: "manual_entry",
      supportingEvidence: "Test",
      coverage: [{ category: "hotels-stays", localityKeys: [pokharaKey], unitCapacity: 5, partyCapacity: 20, capabilities: [] }],
    }),
  ).rejects.toThrow(/approved categories/i);

  await expect(
    saveSupplierBranchDraft(mut(supplierMember), supplierOrgId, {
      branchName: "Member Draft",
      businessAddress: "Lakeside Road, Pokhara",
      placeKey: pokharaKey,
      latitude: 28.21111,
      longitude: 83.95898,
      coordinatePrecisionMetres: 10,
      coordinateSource: "manual_entry",
      supportingEvidence: "",
      coverage: [{ category: "transport", localityKeys: [pokharaKey], unitCapacity: 5, partyCapacity: 20, capabilities: [] }],
    }),
  ).rejects.toThrow();

  await expect(readSupplierLocationsWorkspace(mut(otherSupplierOwner), supplierOrgId)).rejects.toThrow();

  // 2. Operator security & accuracy basis checks.
  await grantWebAuthnAssurance(operator.id, 600);
  await expect(
    reviewReferencePlace(mut(operator), {
      placeKey: pokharaKey,
      revision: 1,
      decision: "verify",
      precisionMetres: 250,
      accuracyBasis: "corroborated_multiple_sources",
      notes: "",
    }),
  ).rejects.toThrow(/Verify your authenticator again/i);

  await grantWebAuthnAssurance(operator.id, 10);

  // Missing accuracyBasis is rejected (decimal precision alone cannot certify a reference location!).
  await expect(
    reviewReferencePlace(mut(operator), {
      placeKey: pokharaKey,
      revision: 1,
      decision: "verify",
      precisionMetres: 250,
      notes: "",
    }),
  ).rejects.toThrow(/accuracy review basis/i);

  // Broad centroid and quarantined uncertain record cannot be verified.
  await expect(
    reviewReferencePlace(mut(operator), {
      placeKey: chitwanKey,
      revision: 1,
      decision: "verify",
      precisionMetres: 250,
      accuracyBasis: "corroborated_multiple_sources",
      notes: "",
    }),
  ).rejects.toThrow(/Broad administrative centroids/i);

  await expect(
    reviewReferencePlace(mut(operator), {
      placeKey: uncertainPlace.placeKey,
      revision: 1,
      decision: "verify",
      precisionMetres: 250,
      accuracyBasis: "corroborated_multiple_sources",
      notes: "",
    }),
  ).rejects.toThrow(/Broad administrative centroids|quarantined/i);

  // Verify Pokhara (28.26689, 83.96851) and Bandipur (27.93884, 84.40688 — ~56.4 km SE of Pokhara!).
  await reviewReferencePlace(mut(operator), {
    placeKey: pokharaKey,
    revision: 1,
    decision: "verify",
    precisionMetres: 250,
    accuracyBasis: "corroborated_multiple_sources",
    notes: "Corroborated Pokhara anchor",
  });
  await reviewReferencePlace(mut(operator), {
    placeKey: bandipurKey,
    revision: 1,
    decision: "verify",
    precisionMetres: 250,
    accuracyBasis: "official_survey_reference",
    notes: "Corroborated Bandipur anchor",
  });

  // Check readiness summary reflects verified/imported/uncertain/broad counts accurately.
  const queueSummary = await readOperatorLocationQueue(mut(operator));
  expect(queueSummary.readinessSummary.verified).toBeGreaterThanOrEqual(2);
  expect(queueSummary.readinessSummary.uncertain).toBeGreaterThanOrEqual(2);
  expect(queueSummary.readinessSummary.broadCentroid).toBeGreaterThanOrEqual(4);

  // 3. CRITICAL SPATIAL ELIGIBILITY TESTS: Actual branch coordinates vs reference locality centroid!
  const pokharaAnchor = { latitude: 28.26689, longitude: 83.96851 };
  const at49990 = pointNorthOf(pokharaAnchor, 49_990);
  const at50000 = pointNorthOf(pokharaAnchor, 50_000);
  const at50010 = pointNorthOf(pokharaAnchor, 50_010);

  // Case A (Zero False Exclusion): Linked to Bandipur (centroid ~56.4 km OUTSIDE 50 km),
  // BUT actual branch coordinates are at 49.99 km (INSIDE 50 km)!
  const branchInsideCentroidOutside = await saveSupplierBranchDraft(mut(supplierOwner), supplierOrgId, {
    branchName: "Bandipur-Linked Branch Inside 50km",
    businessAddress: "North Ridge Depot",
    placeKey: bandipurKey,
    latitude: at49990.latitude,
    longitude: at49990.longitude,
    coordinatePrecisionMetres: 5,
    coordinateSource: "manual_entry",
    supportingEvidence: "Depot coordinates verified",
    coverage: [{ category: "transport", localityKeys: [pokharaKey], unitCapacity: 8, partyCapacity: 32, capabilities: [] }],
  });
  await submitSupplierBranch(mut(supplierOwner), supplierOrgId, branchInsideCentroidOutside.locationId);

  // Conflicted operator and self-approving supplier are rejected.
  await grantWebAuthnAssurance(conflictedOperator.id, 10);
  await expect(
    reviewSupplierBranch(mut(conflictedOperator), { locationId: branchInsideCentroidOutside.locationId, decision: "approve", notes: "No" }),
  ).rejects.toThrow(/affiliation/i);
  await expect(
    reviewSupplierBranch(mut(supplierOwner), { locationId: branchInsideCentroidOutside.locationId, decision: "approve", notes: "No" }),
  ).rejects.toThrow(/platform administrator/i);

  await reviewSupplierBranch(mut(operator), { locationId: branchInsideCentroidOutside.locationId, decision: "approve", notes: "Verified inside 50 km" });

  // Case B (Zero False Inclusion): Linked to Pokhara (centroid 0 km INSIDE 50 km),
  // BUT actual branch coordinates are at 50.01 km (OUTSIDE 50 km)!
  const branchOutsideCentroidInside = await saveSupplierBranchDraft(mut(otherSupplierOwner), otherOrgId, {
    branchName: "Pokhara-Linked Branch Outside 50km",
    businessAddress: "Far North Depot",
    placeKey: pokharaKey,
    latitude: at50010.latitude,
    longitude: at50010.longitude,
    coordinatePrecisionMetres: 5,
    coordinateSource: "manual_entry",
    supportingEvidence: "Far depot",
    coverage: [{ category: "transport", localityKeys: [pokharaKey], unitCapacity: 8, partyCapacity: 32, capabilities: [] }],
  });
  await submitSupplierBranch(mut(otherSupplierOwner), otherOrgId, branchOutsideCentroidInside.locationId);
  await reviewSupplierBranch(mut(operator), { locationId: branchOutsideCentroidInside.locationId, decision: "approve", notes: "Verified outside 50 km" });

  // Case C: Exact 50.00 km boundary branch (inclusive!) for thirdOrgId AND closer branch for supplierOrgId.
  const exactBoundaryBranch = await saveSupplierBranchDraft(mut(thirdSupplierOwner), thirdOrgId, {
    branchName: "Exact 50km Boundary Branch",
    businessAddress: "Boundary Post",
    placeKey: pokharaKey,
    latitude: at50000.latitude,
    longitude: at50000.longitude,
    coordinatePrecisionMetres: 5,
    coordinateSource: "manual_entry",
    supportingEvidence: "Boundary depot",
    coverage: [{ category: "transport", localityKeys: [pokharaKey], unitCapacity: 8, partyCapacity: 32, capabilities: [] }],
  });
  await submitSupplierBranch(mut(thirdSupplierOwner), thirdOrgId, exactBoundaryBranch.locationId);
  await reviewSupplierBranch(mut(operator), { locationId: exactBoundaryBranch.locationId, decision: "approve", notes: "Verified at exact 50 km" });

  const closerBranch = await saveSupplierBranchDraft(mut(supplierOwner), supplierOrgId, {
    branchName: "Pokhara Exact 0km Branch",
    businessAddress: "Pokhara Center",
    placeKey: pokharaKey,
    latitude: pokharaAnchor.latitude,
    longitude: pokharaAnchor.longitude,
    coordinatePrecisionMetres: 5,
    coordinateSource: "manual_entry",
    supportingEvidence: "Central hub",
    coverage: [{ category: "transport", localityKeys: [pokharaKey], unitCapacity: 8, partyCapacity: 32, capabilities: [] }],
  });
  await submitSupplierBranch(mut(supplierOwner), supplierOrgId, closerBranch.locationId);
  await reviewSupplierBranch(mut(operator), { locationId: closerBranch.locationId, decision: "approve", notes: "Verified central hub" });

  const spatialClient = await app.admin.connect();
  try {
    const anchor = await verifiedPlace(spatialClient, pokharaKey, new Date(), { provenanceMode: "real_world" });
    expect(anchor).toBeDefined();
    const allNearby = await nearbyBranches(spatialClient, anchor!, "transport", new Date());

    // Branch with Bandipur centroid (>56 km) but actual branch at 49.99 km IS INCLUDED!
    expect(allNearby.find((b) => b.locationId === branchInsideCentroidOutside.locationId)).toBeDefined();
    // Branch with Pokhara centroid (0 km) but actual branch at 50.01 km IS EXCLUDED!
    expect(allNearby.find((b) => b.locationId === branchOutsideCentroidInside.locationId)).toBeUndefined();
    // Exact 50.00 km branch IS INCLUDED!
    expect(allNearby.find((b) => b.locationId === exactBoundaryBranch.locationId)?.distance).toBeCloseTo(50_000, 4);

    // Nearest eligible branch per organization selects closerBranch (0 m) over 49.99 km branch for supplierOrgId,
    // ordered nearest organizations first (supplierOrgId at 0 m, then thirdOrgId at 50,000 m).
    const ranked = await nearestEligibleOrganizations(spatialClient, anchor!, "transport", new Date());
    const relevant = ranked.filter((r) => [supplierOrgId, otherOrgId, thirdOrgId].includes(r.organizationId));
    expect(relevant.map((r) => [r.organizationId, r.locationId])).toEqual([
      [supplierOrgId, closerBranch.locationId],
      [thirdOrgId, exactBoundaryBranch.locationId],
    ]);
  } finally {
    spatialClient.release();
  }

  // 4. LOCATION LIFECYCLE: Non-geographic correction vs Material relocation vs Closure!
  // 4a. Non-geographic correction rejects coordinate shift > 100 m!
  await expect(
    saveSupplierBranchDraft(mut(supplierOwner), supplierOrgId, {
      reviseBranchId: closerBranch.branchId,
      changeType: "non_geographic_correction",
      branchName: "Should Reject Shift",
      businessAddress: "Far Away Street",
      placeKey: pokharaKey,
      latitude: 28.21111,
      longitude: 83.95898,
      coordinatePrecisionMetres: 5,
      coordinateSource: "manual_entry",
      supportingEvidence: "",
      coverage: [{ category: "transport", localityKeys: [pokharaKey], unitCapacity: 8, partyCapacity: 32, capabilities: [] }],
    }),
  ).rejects.toThrow(/non-geographic correction limits/i);

  // Valid non-geographic correction (same coordinates, updated name) keeps revision 1 ACTIVE while revision 2 is pending!
  const nonGeoRev2 = await saveSupplierBranchDraft(mut(supplierOwner), supplierOrgId, {
    reviseBranchId: closerBranch.branchId,
    changeType: "non_geographic_correction",
    branchName: "Pokhara Central Hub (Corrected Name)",
    businessAddress: "Pokhara Center, Building B",
    placeKey: pokharaKey,
    latitude: pokharaAnchor.latitude,
    longitude: pokharaAnchor.longitude,
    coordinatePrecisionMetres: 5,
    coordinateSource: "manual_entry",
    supportingEvidence: "Name correction",
    coverage: [{ category: "transport", localityKeys: [pokharaKey], unitCapacity: 8, partyCapacity: 32, capabilities: [] }],
  });
  expect(nonGeoRev2.revision).toBe(2);
  const subNonGeo = await submitSupplierBranch(mut(supplierOwner), supplierOrgId, nonGeoRev2.locationId);
  expect(subNonGeo.relocatedFromId).toBeNull();

  // Verify revision 1 is STILL active while non-geographic correction rev 2 is pending review!
  const checkNonGeoClient = await app.admin.connect();
  try {
    expect(await lockCurrentBranch(checkNonGeoClient, closerBranch.locationId, "transport")).toBeDefined();
    expect(await lockCurrentBranch(checkNonGeoClient, nonGeoRev2.locationId, "transport")).toBeUndefined();
  } finally {
    checkNonGeoClient.release();
  }

  // Approve non-geographic rev 2 -> atomically supersedes rev 1!
  await reviewSupplierBranch(mut(operator), { locationId: nonGeoRev2.locationId, decision: "approve", notes: "Approved name correction" });

  // 4b. Material relocation: submitting immediately revokes rev 2's eligibility while rev 3 remains ineligible until approved!
  const relocationRev3 = await saveSupplierBranchDraft(mut(supplierOwner), supplierOrgId, {
    reviseBranchId: closerBranch.branchId,
    changeType: "material_relocation",
    branchName: "Pokhara Relocated Lakeside Office",
    businessAddress: "Street 14, Lakeside, Pokhara",
    placeKey: pokharaKey,
    latitude: 28.2145,
    longitude: 83.9571,
    coordinatePrecisionMetres: 5,
    coordinateSource: "manual_entry",
    supportingEvidence: "Relocated office lease",
    coverage: [{ category: "transport", localityKeys: [pokharaKey], unitCapacity: 10, partyCapacity: 40, capabilities: [] }],
  });
  expect(relocationRev3.revision).toBe(3);
  const subReloc = await submitSupplierBranch(mut(supplierOwner), supplierOrgId, relocationRev3.locationId);
  expect(subReloc.relocatedFromId).toBe(nonGeoRev2.locationId);

  // Immediately after relocation submission: BOTH old rev 2 (revoked!) AND pending rev 3 (unapproved!) are ineligible!
  const checkRelocClient = await app.admin.connect();
  try {
    expect(await lockCurrentBranch(checkRelocClient, nonGeoRev2.locationId, "transport")).toBeUndefined();
    expect(await lockCurrentBranch(checkRelocClient, relocationRev3.locationId, "transport")).toBeUndefined();
  } finally {
    checkRelocClient.release();
  }

  // Operator approves rev 3 -> replacement becomes eligible at new coordinates!
  await reviewSupplierBranch(mut(operator), { locationId: relocationRev3.locationId, decision: "approve", notes: "Approved relocation" });

  // 4c. Concurrent operator revocation vs eligibility check + supplier branch closure!
  const [closeResult, concurrentRevoke] = await Promise.allSettled([
    closeSupplierBranch(mut(supplierOwner), supplierOrgId, {
      locationId: relocationRev3.locationId,
      reason: "Branch closed for winter season",
    }),
    reviewSupplierBranch(mut(operator), {
      locationId: relocationRev3.locationId,
      decision: "revoke",
      notes: "Concurrent operator revocation check",
    }),
  ]);
  // Exactly one succeeds and the other gets a clean conflict; zero dual states!
  const fulfilledCount = [closeResult, concurrentRevoke].filter((r) => r.status === "fulfilled").length;
  expect(fulfilledCount).toBe(1);

  const postCloseClient = await app.admin.connect();
  try {
    expect(await lockCurrentBranch(postCloseClient, relocationRev3.locationId, "transport")).toBeUndefined();
  } finally {
    postCloseClient.release();
  }

  // Immutable history preserved across all 3 revisions (never deleted).
  const { rows: history } = await app.admin.query<{ revision: number; action: string }>(
    `SELECT revision, action FROM supplier_operating_location_event WHERE branch_id = $1 ORDER BY occurred_at`,
    [closerBranch.branchId],
  );
  expect(history.some((e) => e.action === "superseded")).toBe(true);
  expect(history.some((e) => e.action === "relocation_declared")).toBe(true);
  expect(history.some((e) => e.action === "closed" || e.action === "revoked")).toBe(true);
});
