import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import {
  parseGeonamesNepalText,
  parseOknpDistrictGeoJson,
} from "@/features/geographic-matching/reference-import";
import { nearbyBranches, verifiedPlace } from "@/server/geographic-matching/geography";
import {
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
let operator: Actor;
let conflictedOperator: Actor;
let supplierOrgId: string;
let otherOrgId: string;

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
  "12095450\tGandaki Pradesh\tGandaki Pradesh\tGandaki,Province 4,गण्डकी प्रदेश\t28.38431\t84.03806\tA\tADM1\tNP\t\t4\t\t\t\t0\t\t0\tAsia/Kathmandu\t2026-12-10",
  "12095483\tKaski\tKaski\tKaski District,कास्की\t28.33333\t84.00000\tA\tADM2\tNP\t\t4\t12095483\t\t\t0\t\t0\tAsia/Kathmandu\t2026-12-10",
  "12096181\tPokhara Metropolitan City\tPokhara Metropolitan City\tPokhara\t28.23000\t83.99000\tA\tADM3\tNP\t\t4\t12095483\t12096181\t\t0\t\t0\tAsia/Kathmandu\t2026-12-10",
  "1282898\tPokhara\tPokhara\tPKR,Pokhra,पोखरा\t28.26689\t83.96851\tP\tPPLA\tNP\t\t4\t12095483\t12096181\t\t600051\t\t827\tAsia/Kathmandu\t2026-12-10",
  "7910868\tLakeside\tLakeside\tpokhara,पोखरा\t28.21111\t83.95898\tP\tPPL\tNP\t\t4\t12095483\t12096181\t\t0\t\t820\tAsia/Kathmandu\t2026-12-10",
  "12095461\tChitwan\tChitwan\tChitawan,चितवन\t27.61796\t84.45318\tA\tADM2\tNP\t\t3\t12095461\t\t\t0\t\t0\tAsia/Kathmandu\t2026-12-10",
].join("\n");

const sampleBoundariesGeoJson = JSON.stringify({
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { DISTRICT: "KASKI", STATE_CODE: 4, PR_NAME: "Gandaki Province" },
      geometry: {
        type: "Polygon",
        coordinates: [[
          [83.7, 28.0],
          [84.3, 28.0],
          [84.3, 28.6],
          [83.7, 28.6],
          [83.7, 28.0],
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

  [supplierOwner, supplierMember, otherSupplierOwner, operator, conflictedOperator] = await Promise.all([
    identity("Supplier Owner Geo"),
    identity("Supplier Member Geo"),
    identity("Other Supplier Geo"),
    identity("Unconflicted Geo Operator"),
    identity("Conflicted Geo Operator"),
  ]);

  supplierOrgId = await approveFixtureSupplier(app.admin, supplierOwner.id, "Pokhara Rides Pvt Ltd", [
    { category: "transport", destinations: ["pokhara", "lakeside"] },
  ]);
  otherOrgId = await approveFixtureSupplier(app.admin, otherSupplierOwner.id, "Other Carrier Pvt Ltd", [
    { category: "hotels-stays", destinations: ["pokhara"] },
  ]);

  // Add a regular member (non-admin) to supplierOrgId.
  await app.admin.query(
    `INSERT INTO organization_membership (organization_id, user_id, role, status) VALUES ($1, $2, 'member', 'active')`,
    [supplierOrgId, supplierMember.id],
  );

  // Grant platform_administrator + geographic_location_operator to operator & conflictedOperator.
  for (const op of [operator, conflictedOperator]) {
    await app.admin.query(`INSERT INTO platform_administrator (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, [op.id]);
    await app.admin.query(
      `INSERT INTO geographic_location_operator (user_id, auth_generation)
       SELECT id, decision_auth_generation FROM "user" WHERE id = $1
       ON CONFLICT (user_id) DO UPDATE SET auth_generation = excluded.auth_generation`,
      [op.id],
    );
  }
  // Affiliate conflictedOperator with otherOrgId so conflict-of-interest checks must reject them.
  await app.admin.query(
    `INSERT INTO organization_membership (organization_id, user_id, role, status) VALUES ($1, $2, 'admin', 'active')`,
    [otherOrgId, conflictedOperator.id],
  );
});

afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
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

test("deterministic idempotent Nepal reference import, provenance separation, supplier workflow, WebAuthn operator verification, revision immutability, and revocation", async () => {
  const runSuffix = randomUUID().slice(0, 8);
  const pokharaKey = `pokhara-verify-${runSuffix}`;
  const chitwanKey = `chitwan-verify-${runSuffix}`;
  const synthKey = `synth-pokhara-${runSuffix}`;

  const parsedPlaces = parseGeonamesNepalText(sampleGeonamesText);
  // Confirm canonical identifiers are preserved by the parser, then suffix for shared-DB isolation.
  expect(parsedPlaces.some((p) => p.placeKey === "pokhara")).toBe(true);
  expect(parsedPlaces.some((p) => p.placeKey === "chitwan" && p.isBroadCentroid)).toBe(true);
  const places = parsedPlaces.map((p) => ({
    ...p,
    placeKey: p.placeKey === "pokhara" ? pokharaKey : p.placeKey === "chitwan" ? chitwanKey : `${p.placeKey}-${runSuffix}`,
    parentPlaceKey: p.parentPlaceKey ? `${p.parentPlaceKey}-${runSuffix}` : null,
    externalId: `${p.externalId}-${runSuffix}`,
  }));
  const boundaries = parseOknpDistrictGeoJson(sampleBoundariesGeoJson);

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
        coverageNotes: "Focused test slice",
      },
      places,
    );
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
        coverageNotes: "Focused test slice",
      },
      places,
    );
    await importDistrictBoundaries(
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
        coverageNotes: "Kaski polygon test slice",
      },
      boundaries,
    );
    // Insert a synthetic fixture place to verify strict synthetic/real-world separation.
    await client.query(
      `INSERT INTO geographic_place (place_key, revision, locality, province, district, latitude, longitude, precision_metres, provenance, verified_at)
       VALUES ($1, 1, 'Synthetic Pokhara', 'Gandaki', 'Kaski', 28.2100, 83.9600, 1, 'reviewed-synthetic-fixture', clock_timestamp())`,
      [synthKey],
    );
    await client.query("COMMIT");

    expect(firstImport.inserted).toBe(places.length);
    expect(secondImport.inserted).toBe(0);
    expect(secondImport.updated).toBe(places.length);

    // Imported reference place is NOT eligible until operator verification.
    expect(await verifiedPlace(client, pokharaKey, new Date(), { provenanceMode: "real_world" })).toBeUndefined();
    // Synthetic fixture is NEVER eligible for real-world matching.
    expect(await verifiedPlace(client, synthKey, new Date(), { provenanceMode: "real_world" })).toBeUndefined();
  } finally {
    client.release();
  }

  // 1. Reject coordinates outside imported Nepal district polygon (even though inside 26..31, 80..89 envelope).
  await expect(
    saveSupplierBranchDraft(mut(supplierOwner), supplierOrgId, {
      branchName: "Outside Polygon Branch",
      businessAddress: "Somewhere outside Kaski test polygon",
      placeKey: pokharaKey,
      latitude: 27.70169,
      longitude: 85.3206,
      coordinatePrecisionMetres: 10,
      coordinateSource: "manual_entry",
      supportingEvidence: "Test",
      coverage: [{ category: "transport", localityKeys: [pokharaKey], unitCapacity: 5, partyCapacity: 20, capabilities: [] }],
    }),
  ).rejects.toThrow(/outside Nepal/i);

  // 2. Reject category outside approved supplier scope (branch cannot grant new business categories).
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

  // 3. Reject unauthorized supplier member and cross-tenant owner.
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

  await expect(
    readSupplierLocationsWorkspace(mut(otherSupplierOwner), supplierOrgId),
  ).rejects.toThrow();

  // 4. Create valid branch draft and submit for Ghumioo verification.
  const draft = await saveSupplierBranchDraft(mut(supplierOwner), supplierOrgId, {
    branchName: "Pokhara Lakeside Dispatch",
    businessAddress: "Ward 6, Lakeside Road, Pokhara",
    placeKey: pokharaKey,
    latitude: 28.21111,
    longitude: 83.95898,
    coordinatePrecisionMetres: 11.1,
    coordinateSource: "manual_entry",
    supportingEvidence: "Municipal registration #PKR-2026-01",
    coverage: [{ category: "transport", localityKeys: [pokharaKey], unitCapacity: 8, partyCapacity: 32, capabilities: [] }],
  });
  expect(draft.revision).toBe(1);
  expect(draft.validation.withinNepalBoundary).toBe("verified");
  expect(draft.validation.districtConsistent).toBe("match");

  const submitted = await submitSupplierBranch(mut(supplierOwner), supplierOrgId, draft.locationId);
  expect(submitted.status).toBe("submitted");

  // 5. Operator without recent WebAuthn assurance (e.g., 10 minutes old) is rejected!
  await grantWebAuthnAssurance(operator.id, 600);
  await expect(
    reviewReferencePlace(mut(operator), { placeKey: pokharaKey, revision: 1, decision: "verify", precisionMetres: 250, notes: "" }),
  ).rejects.toThrow(/Verify your authenticator again/i);

  // 6. Conflicted operator (even with fresh WebAuthn) is rejected!
  await grantWebAuthnAssurance(conflictedOperator.id, 10);
  await expect(
    reviewSupplierBranch(mut(conflictedOperator), { locationId: draft.locationId, decision: "approve", notes: "Self check" }),
  ).rejects.toThrow(/affiliation/i);

  // 7. Supplier owner cannot approve their own location!
  await expect(
    reviewSupplierBranch(mut(supplierOwner), { locationId: draft.locationId, decision: "approve", notes: "Self approve" }),
  ).rejects.toThrow(/platform administrator/i);

  // 8. Unconflicted operator with fresh (<5 min) WebAuthn assurance verifies reference locality & approves branch.
  await grantWebAuthnAssurance(operator.id, 10);

  // Broad administrative centroid (chitwan) CANNOT be verified as a precise matching anchor.
  await expect(
    reviewReferencePlace(mut(operator), { placeKey: chitwanKey, revision: 1, decision: "verify", precisionMetres: 250, notes: "" }),
  ).rejects.toThrow(/Broad administrative centroids/i);

  // Verify pokhara reference locality.
  await reviewReferencePlace(mut(operator), { placeKey: pokharaKey, revision: 1, decision: "verify", precisionMetres: 250, notes: "Reviewed city anchor" });

  // Pending branch is still ineligible before approval.
  const verifyClient = await app.admin.connect();
  try {
    const anchor = await verifiedPlace(verifyClient, pokharaKey, new Date(), { provenanceMode: "real_world" });
    expect(anchor?.key).toBe(pokharaKey);
    const beforeApproval = await nearbyBranches(verifyClient, anchor!, "transport", new Date());
    expect(beforeApproval.find((b) => b.locationId === draft.locationId)).toBeUndefined();
  } finally {
    verifyClient.release();
  }

  // Approve branch!
  const queue = await readOperatorLocationQueue(mut(operator));
  expect(queue.submissions.some((s) => s.id === draft.locationId)).toBe(true);
  const approved = await reviewSupplierBranch(mut(operator), {
    locationId: draft.locationId,
    decision: "approve",
    notes: "Verified Lakeside office coordinates.",
  });
  expect(approved.status).toBe("approved");

  // Approved branch is now eligible with its ACTUAL branch coordinates (28.21111, 83.95898), NOT pokhara centroid (28.26689, 83.96851)!
  const afterClient = await app.admin.connect();
  try {
    const anchor = await verifiedPlace(afterClient, pokharaKey, new Date(), { provenanceMode: "real_world" });
    const afterApproval = await nearbyBranches(afterClient, anchor!, "transport", new Date());
    const found = afterApproval.find((b) => b.locationId === draft.locationId);
    expect(found).toBeDefined();
    expect(found?.latitude).toBeCloseTo(28.21111, 5);
    expect(found?.longitude).toBeCloseTo(83.95898, 5);
  } finally {
    afterClient.release();
  }

  // 9. Approved location CANNOT be mutated in place (both app-level and DB trigger).
  await expect(
    saveSupplierBranchDraft(mut(supplierOwner), supplierOrgId, {
      locationId: draft.locationId,
      branchName: "Mutated In Place",
      businessAddress: "Ward 6, Lakeside Road, Pokhara",
      placeKey: pokharaKey,
      latitude: 28.22000,
      longitude: 83.96000,
      coordinatePrecisionMetres: 10,
      coordinateSource: "manual_entry",
      supportingEvidence: "",
      coverage: [{ category: "transport", localityKeys: [pokharaKey], unitCapacity: 8, partyCapacity: 32, capabilities: [] }],
    }),
  ).rejects.toThrow(/cannot be edited in place/i);

  await expect(
    app.admin.query(`UPDATE supplier_operating_location SET latitude = 28.25000 WHERE id = $1`, [draft.locationId]),
  ).rejects.toThrow(/cannot be mutated in place/i);

  // 10. Submit revision 2; approving revision 2 atomically supersedes revision 1!
  const rev2 = await saveSupplierBranchDraft(mut(supplierOwner), supplierOrgId, {
    reviseBranchId: draft.branchId,
    branchName: "Pokhara Lakeside Dispatch (Relocated)",
    businessAddress: "Ward 6, Street 14, Lakeside, Pokhara",
    placeKey: pokharaKey,
    latitude: 28.21450,
    longitude: 83.95710,
    coordinatePrecisionMetres: 11.1,
    coordinateSource: "manual_entry",
    supportingEvidence: "Updated lease address",
    coverage: [{ category: "transport", localityKeys: [pokharaKey], unitCapacity: 10, partyCapacity: 40, capabilities: [] }],
  });
  expect(rev2.revision).toBe(2);
  await submitSupplierBranch(mut(supplierOwner), supplierOrgId, rev2.locationId);
  await reviewSupplierBranch(mut(operator), { locationId: rev2.locationId, decision: "approve", notes: "Approved relocation" });

  // Verify revision 1 was superseded (revoked_at set) and revision 2 is active.
  const { rows: revStates } = await app.admin.query<{ revision: number; status: string; revoked_at: Date | null }>(
    `SELECT revision, status, revoked_at FROM supplier_operating_location WHERE branch_id = $1 ORDER BY revision`,
    [draft.branchId],
  );
  expect(revStates).toHaveLength(2);
  expect(revStates[0]?.status).toBe("revoked");
  expect(revStates[0]?.revoked_at).not.toBeNull();
  expect(revStates[1]?.status).toBe("approved");

  // 11. Revoke revision 2 and verify history is preserved intact.
  const revoked = await reviewSupplierBranch(mut(operator), {
    locationId: rev2.locationId,
    decision: "revoke",
    notes: "Branch temporarily closed",
  });
  expect(revoked.status).toBe("revoked");

  const { rows: events } = await app.admin.query<{ action: string }>(
    `SELECT action FROM supplier_operating_location_event WHERE branch_id = $1 ORDER BY occurred_at`,
    [draft.branchId],
  );
  expect(events.map((e) => e.action)).toEqual([
    "created",
    "submitted",
    "approved",
    "created",
    "submitted",
    "superseded",
    "approved",
    "revoked",
  ]);
});
