import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { opportunityCategory, type OpportunityCategory } from "@/features/opportunities/contract";
import { geodesicMetres } from "@/features/geographic-matching/geodesic";
import {
  evaluateBranchLocationConsistency,
  pointInGeoJsonGeometry,
  validateCoordinatePair,
  type AccuracyBasis,
  type GeoJsonGeometry,
  type LocationValidationSummary,
} from "@/features/geographic-matching/validation";
import {
  FoundationError,
  requirePlatformAccess,
  requireUnconflictedOperator,
  withActor,
  type Actor,
  type OperatorAssuranceLevel,
} from "@/server/auth/authorization";
import { requireVerifiedContacts } from "@/server/auth/contact-authorization";
import { audit } from "@/server/database/audit";
import { requireOpportunityOrigin } from "@/server/opportunities/policy";
import { unavailable } from "@/server/opportunities/requests";
import { lockOrganization, organizationContext, organizationId, parse } from "@/server/organizations/policy";
import { geographicMode, geographicVerificationEnabled } from "./policy";

const NON_GEOGRAPHIC_MAX_SHIFT_METRES = 100;

const cleanText = (min: number, max: number) =>
  z.string().trim().min(min).max(max).refine((v) => !v.includes("\0"), "Remove unsupported characters.");

const optionalText = (max: number) =>
  z.string().trim().max(max).refine((v) => !v.includes("\0"), "Remove unsupported characters.").default("");

const coverageInputSchema = z.strictObject({
  category: opportunityCategory,
  localityKeys: z.array(z.string().regex(/^[a-z][a-z0-9-]{1,70}$/)).min(1).max(25),
  unitCapacity: z.number().int().min(1).max(100_000).nullable().optional(),
  partyCapacity: z.number().int().min(1).max(100_000).nullable().optional(),
  capabilities: z.array(cleanText(1, 80)).max(30).default([]),
});

export const branchChangeTypes = ["initial", "non_geographic_correction", "material_relocation"] as const;
export type BranchChangeType = (typeof branchChangeTypes)[number];

export const branchDraftSchema = z.strictObject({
  locationId: z.uuid().optional(),
  reviseBranchId: z.uuid().optional(),
  changeType: z.enum(branchChangeTypes).default("initial"),
  branchName: cleanText(2, 120),
  businessAddress: cleanText(3, 300),
  placeKey: z.string().regex(/^[a-z][a-z0-9-]{1,70}$/),
  latitude: z.number().finite(),
  longitude: z.number().finite(),
  coordinatePrecisionMetres: z.number().finite().positive().max(1000).nullable().optional(),
  coordinateSource: z.enum(["manual_entry", "map_selection", "browser_geolocation"]),
  supportingEvidence: optionalText(1000),
  coverage: z.array(coverageInputSchema).min(1).max(14),
});

export const closeBranchSchema = z.strictObject({
  locationId: z.uuid(),
  reason: cleanText(3, 300),
});

export const operatorBranchReviewSchema = z.strictObject({
  locationId: z.uuid(),
  decision: z.enum(["start_review", "approve", "request_changes", "reject", "revoke"]),
  notes: optionalText(1000),
});

export const operatorPlaceReviewSchema = z.strictObject({
  placeKey: z.string().regex(/^[a-z][a-z0-9-]{1,70}$/),
  revision: z.number().int().min(1),
  decision: z.enum(["verify", "reject", "retire"]),
  precisionMetres: z.number().finite().positive().max(1000).optional(),
  accuracyBasis: z
    .enum(["operator_field_verification", "official_survey_reference", "corroborated_multiple_sources"])
    .optional(),
  notes: optionalText(1000),
});

export type ReferencePlaceOption = {
  placeKey: string;
  revision: number;
  locality: string;
  nepaliName: string | null;
  district: string | null;
  province: string | null;
  municipality: string | null;
  adminLevel: string;
  latitude: number;
  longitude: number;
  isBroadCentroid: boolean;
  isPriorityDestination: boolean;
  verificationStatus: string;
  uncertaintyReason: string;
  accuracyBasis: AccuracyBasis;
  provenance: string;
};

export type ReferenceReadinessSummary = {
  imported: number;
  verified: number;
  uncertain: number;
  broadCentroid: number;
  retired: number;
  priorityTotal: number;
  priorityVerified: number;
};

export type LocationEventItem = {
  id: string;
  locationId: string;
  revision: number;
  action: string;
  actorRole: string;
  notes: string;
  occurredAt: string;
};

function locationWorkflowEnabled() {
  return geographicVerificationEnabled() || Boolean(geographicMode());
}

export async function hasLocationVerificationOperator(client: PoolClient, userId: string): Promise<boolean> {
  const { rows: [locOp] } = await client.query<{ gen: number | null }>(
    `SELECT lock_geographic_location_operator($1) AS gen`,
    [userId],
  );
  if (locOp?.gen !== null && locOp?.gen !== undefined) return true;
  if (!geographicMode()) return false;
  const { rowCount } = await client.query(
    `SELECT 1 FROM geographic_fixture_operator a JOIN "user" u ON u.id = a.user_id
      WHERE a.user_id = $1 AND a.auth_generation = u.decision_auth_generation`,
    [userId],
  );
  return Boolean(rowCount);
}

async function requireLocationVerificationOperator(
  client: PoolClient,
  actor: Actor,
  assurance: OperatorAssuranceLevel,
  targetOrganizationId?: string | null,
) {
  if (!locationWorkflowEnabled()) throw unavailable();
  await requirePlatformAccess(client, actor, { assurance });
  await requireUnconflictedOperator(client, actor, targetOrganizationId);
  if (!(await hasLocationVerificationOperator(client, actor.id))) {
    throw new FoundationError("forbidden", "Geographic location verification permission is required.");
  }
}

export async function lookupNepalDistrictBoundary(client: PoolClient, latitude: number, longitude: number) {
  const { rows: [countRow] } = await client.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM geographic_admin_boundary`,
  );
  const boundariesAvailable = (countRow?.count ?? 0) > 0;
  if (!boundariesAvailable) {
    return { boundariesAvailable: false, matchedBoundary: null };
  }
  const { rows: candidates } = await client.query<{
    district_name: string;
    province_name: string;
    geometry: GeoJsonGeometry;
  }>(
    `SELECT district_name, province_name, geometry
       FROM geographic_admin_boundary
      WHERE min_lat <= $1 AND max_lat >= $1 AND min_lon <= $2 AND max_lon >= $2`,
    [latitude, longitude],
  );
  for (const candidate of candidates) {
    if (pointInGeoJsonGeometry({ latitude, longitude }, candidate.geometry)) {
      return {
        boundariesAvailable: true,
        matchedBoundary: {
          districtName: candidate.district_name,
          provinceName: candidate.province_name,
        },
      };
    }
  }
  return { boundariesAvailable: true, matchedBoundary: null };
}

export async function searchReferencePlacesInDb(
  client: PoolClient,
  query: string,
  limit = 25,
): Promise<ReferencePlaceOption[]> {
  const q = query.trim().toLowerCase();
  const { rows } = await client.query<ReferencePlaceOption>(
    `SELECT DISTINCT ON (place_key)
        place_key AS "placeKey", revision, locality, nepali_name AS "nepaliName",
        district, province, municipality, admin_level AS "adminLevel",
        latitude, longitude, is_broad_centroid AS "isBroadCentroid",
        is_priority_destination AS "isPriorityDestination",
        verification_status AS "verificationStatus",
        uncertainty_reason AS "uncertaintyReason",
        accuracy_basis AS "accuracyBasis",
        provenance
       FROM geographic_place
      WHERE retired_at IS NULL
        AND provenance <> 'reviewed-synthetic-fixture'
        AND verification_status <> 'uncertain'
        AND ($1 = '' OR lower(locality) LIKE '%' || $1 || '%'
             OR lower(coalesce(district, '')) LIKE '%' || $1 || '%'
             OR lower(coalesce(province, '')) LIKE '%' || $1 || '%'
             OR lower(coalesce(municipality, '')) LIKE '%' || $1 || '%'
             OR lower(coalesce(nepali_name, '')) LIKE '%' || $1 || '%'
             OR EXISTS (SELECT 1 FROM unnest(aliases) a WHERE lower(a) LIKE '%' || $1 || '%'))
      ORDER BY place_key, revision DESC
      LIMIT $2`,
    [q, Math.min(Math.max(limit, 1), 60)],
  );
  return rows.sort(
    (a, b) =>
      Number(b.isPriorityDestination) - Number(a.isPriorityDestination) ||
      Number(a.isBroadCentroid) - Number(b.isBroadCentroid) ||
      a.locality.localeCompare(b.locality),
  );
}

async function supplierApprovedCategories(client: PoolClient, orgId: string): Promise<OpportunityCategory[]> {
  const { rows } = await client.query<{ value: string }>(
    `SELECT DISTINCT c.value
       FROM supplier_application a
       JOIN supplier_application_event e ON e.application_id = a.id AND e.action = 'approve' AND e.version = a.version
       JOIN supplier_application_scope c ON c.application_id = e.application_id AND c.revision = e.revision AND c.kind = 'category'
      WHERE a.organization_id = $1 AND a.status = 'approved'
      ORDER BY c.value`,
    [orgId],
  );
  return rows.flatMap((row) => {
    const parsed = opportunityCategory.safeParse(row.value);
    return parsed.success ? [parsed.data] : [];
  });
}

export async function searchSupplierReferencePlaces(headers: Headers, orgValue: unknown, queryValue: unknown) {
  return withActor(headers, async (client, actor) => {
    if (!locationWorkflowEnabled()) throw unavailable();
    const orgId = organizationId(orgValue);
    const { org, role } = await organizationContext(client, actor, orgId, "read");
    if (org.type !== "supplier" || role === "member") throw unavailable();
    const query = parse(optionalText(80), queryValue);
    return searchReferencePlacesInDb(client, query, 30);
  });
}

export async function readSupplierLocationsWorkspace(headers: Headers, orgValue: unknown) {
  return withActor(headers, async (client, actor) => {
    if (!locationWorkflowEnabled()) throw unavailable();
    const orgId = organizationId(orgValue);
    const { org, role } = await organizationContext(client, actor, orgId, "read");
    if (org.type !== "supplier" || role === "member") throw unavailable();

    const approvedCategories = await supplierApprovedCategories(client, orgId);
    const referencePlaces = await searchReferencePlacesInDb(client, "", 40);

    const { rows: locations } = await client.query<{
      id: string;
      branchId: string;
      revision: number;
      changeType: BranchChangeType;
      branchName: string;
      businessAddress: string;
      placeKey: string;
      placeRevision: number;
      locality: string;
      nepaliName: string | null;
      district: string | null;
      province: string | null;
      latitude: number;
      longitude: number;
      coordinatePrecisionMetres: number | null;
      coordinateSource: string;
      locationProvenance: string;
      status: string;
      supportingEvidence: string;
      validationSummary: LocationValidationSummary | Record<string, unknown>;
      reviewNotes: string;
      submittedAt: string | null;
      approvedAt: string | null;
      revokedAt: string | null;
      coverage: {
        category: string;
        localityKeys: string[];
        localities: string[];
        unitCapacity: number | null;
        partyCapacity: number | null;
        capabilities: string[];
      }[];
      events: LocationEventItem[];
    }>(
      `SELECT b.id, b.branch_id AS "branchId", b.revision, b.change_type AS "changeType",
              b.branch_name AS "branchName",
              b.business_address AS "businessAddress", b.place_key AS "placeKey", b.place_revision AS "placeRevision",
              p.locality, p.nepali_name AS "nepaliName", p.district, p.province,
              CASE WHEN b.location_provenance = 'reviewed-synthetic-fixture' THEN p.latitude ELSE b.latitude END AS latitude,
              CASE WHEN b.location_provenance = 'reviewed-synthetic-fixture' THEN p.longitude ELSE b.longitude END AS longitude,
              b.coordinate_precision_metres::float8 AS "coordinatePrecisionMetres",
              b.coordinate_source AS "coordinateSource", b.location_provenance AS "locationProvenance",
              b.status, b.supporting_evidence AS "supportingEvidence",
              b.validation_summary AS "validationSummary", b.review_notes AS "reviewNotes",
              b.submitted_at AS "submittedAt", b.approved_at AS "approvedAt", b.revoked_at AS "revokedAt",
              coalesce((SELECT jsonb_agg(jsonb_build_object(
                'category', s.category_id,
                'localityKeys', s.locality_keys,
                'unitCapacity', s.unit_capacity,
                'partyCapacity', s.party_capacity,
                'capabilities', s.capabilities,
                'localities', ARRAY(
                  SELECT coalesce(place.locality, k.key)
                    FROM unnest(s.locality_keys) AS k(key)
                    LEFT JOIN geographic_place place ON place.place_key = k.key AND place.retired_at IS NULL
                   ORDER BY 1
                )
              ) ORDER BY s.category_id)
                FROM supplier_operating_scope s
               WHERE s.location_id = b.id AND s.revoked_at IS NULL), '[]'::jsonb) AS coverage,
              coalesce((SELECT jsonb_agg(jsonb_build_object(
                'id', e.id, 'locationId', e.location_id, 'revision', e.revision,
                'action', e.action, 'actorRole', e.actor_role, 'notes', e.notes, 'occurredAt', e.occurred_at
              ) ORDER BY e.occurred_at DESC)
                FROM supplier_operating_location_event e
               WHERE e.location_id = b.id), '[]'::jsonb) AS events
         FROM supplier_operating_location b
         JOIN geographic_place p ON (p.place_key, p.revision) = (b.place_key, b.place_revision)
        WHERE b.organization_id = $1
        ORDER BY b.updated_at DESC, b.branch_id, b.revision DESC
        LIMIT 80`,
      [orgId],
    );

    return {
      organizationId: orgId,
      organizationName: org.display_name,
      approvedCategories,
      referencePlaces,
      locations,
    };
  });
}

export async function saveSupplierBranchDraft(headers: Headers, orgValue: unknown, rawInput: unknown) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    if (!locationWorkflowEnabled()) throw unavailable();
    const orgId = organizationId(orgValue);
    const { org, role } = await organizationContext(client, actor, orgId, "write");
    if (org.type !== "supplier" || role === "member") throw unavailable();

    const input = parse(branchDraftSchema, rawInput);
    const coordCheck = validateCoordinatePair(input.latitude, input.longitude, input.coordinatePrecisionMetres);
    if (!coordCheck.ok) throw new FoundationError("invalid", coordCheck.error);

    // Enforce approved supplier category eligibility: a branch never grants new categories.
    const approvedCategories = new Set(await supplierApprovedCategories(client, orgId));
    const seenCategories = new Set<string>();
    for (const scope of input.coverage) {
      if (seenCategories.has(scope.category)) {
        throw new FoundationError("invalid", "Specify each service category only once per operating branch.");
      }
      seenCategories.add(scope.category);
      if (!approvedCategories.has(scope.category)) {
        throw new FoundationError("forbidden", "Branch coverage can only include your organization's approved categories.");
      }
    }

    // Resolve non-synthetic, non-uncertain reference locality.
    const { rows: [place] } = await client.query<{
      place_key: string;
      revision: number;
      locality: string;
      district: string | null;
      province: string | null;
      latitude: number;
      longitude: number;
      is_broad_centroid: boolean;
      verification_status: string;
      provenance: string;
    }>(
      `SELECT place_key, revision, locality, district, province, latitude, longitude,
              is_broad_centroid, verification_status, provenance
         FROM geographic_place
        WHERE place_key = $1 AND retired_at IS NULL
          AND provenance <> 'reviewed-synthetic-fixture'
          AND verification_status <> 'uncertain'
        ORDER BY revision DESC
        LIMIT 1`,
      [input.placeKey],
    );
    if (!place) {
      throw new FoundationError("invalid", "Select a valid, non-quarantined Nepal reference locality.");
    }

    const boundary = await lookupNepalDistrictBoundary(client, coordCheck.point.latitude, coordCheck.point.longitude);
    const validation = evaluateBranchLocationConsistency({
      point: coordCheck.point,
      precisionMetres: coordCheck.precisionMetres,
      reference: {
        locality: place.locality,
        district: place.district,
        province: place.province,
        latitude: place.latitude,
        longitude: place.longitude,
        isBroadCentroid: place.is_broad_centroid,
        verificationStatus: place.verification_status,
      },
      boundariesAvailable: boundary.boundariesAvailable,
      matchedBoundary: boundary.matchedBoundary,
    });

    if (boundary.boundariesAvailable && validation.withinNepalBoundary === "outside") {
      throw new FoundationError("invalid", "Selected coordinates fall outside Nepal's verified administrative boundary.");
    }

    await assertSessionCurrent();

    let locationId: string;
    let branchId: string;
    let revision: number;
    let eventAction: "created" | "updated" = "created";

    if (input.locationId) {
      const { rows: [existing] } = await client.query<{
        id: string;
        branch_id: string;
        revision: number;
        status: string;
        change_type: BranchChangeType;
        replaces_location_id: string | null;
        location_provenance: string;
      }>(
        `SELECT id, branch_id, revision, status, change_type, replaces_location_id, location_provenance
           FROM supplier_operating_location
          WHERE id = $1 AND organization_id = $2
          FOR UPDATE`,
        [input.locationId, orgId],
      );
      if (!existing) throw unavailable();
      if (existing.location_provenance === "reviewed-synthetic-fixture") {
        throw new FoundationError("forbidden", "Synthetic fixture locations cannot be edited.");
      }
      if (!["draft", "changes_requested"].includes(existing.status)) {
        throw new FoundationError(
          "conflict",
          "Approved, submitted, or revoked locations cannot be edited in place. Create a new revision instead.",
        );
      }
      const nextChangeType = existing.revision > 1 && input.changeType === "initial" ? existing.change_type : input.changeType;
      if (nextChangeType === "non_geographic_correction" && existing.replaces_location_id) {
        const { rows: [prior] } = await client.query<{ place_key: string; latitude: number; longitude: number }>(
          `SELECT place_key, latitude, longitude FROM supplier_operating_location WHERE id = $1`,
          [existing.replaces_location_id],
        );
        if (prior) {
          const shift = geodesicMetres({ latitude: prior.latitude, longitude: prior.longitude }, coordCheck.point);
          if (prior.place_key !== place.place_key || shift === undefined || shift > NON_GEOGRAPHIC_MAX_SHIFT_METRES) {
            throw new FoundationError(
              "invalid",
              "Coordinate or locality changes exceed non-geographic correction limits (100 m). Declare a material relocation instead.",
            );
          }
        }
      }
      await client.query(
        `UPDATE supplier_operating_location
            SET place_key = $2, place_revision = $3, branch_name = $4, business_address = $5,
                latitude = $6, longitude = $7, coordinate_precision_metres = $8, coordinate_source = $9,
                change_type = $10, supporting_evidence = $11, validation_summary = $12::jsonb, status = 'draft'
          WHERE id = $1`,
        [
          existing.id,
          place.place_key,
          place.revision,
          input.branchName,
          input.businessAddress,
          coordCheck.point.latitude,
          coordCheck.point.longitude,
          coordCheck.precisionMetres,
          input.coordinateSource,
          nextChangeType,
          input.supportingEvidence,
          JSON.stringify(validation),
        ],
      );
      await client.query(`DELETE FROM supplier_operating_scope WHERE location_id = $1`, [existing.id]);
      locationId = existing.id;
      branchId = existing.branch_id;
      revision = existing.revision;
      eventAction = "updated";
    } else if (input.reviseBranchId) {
      const { rows: siblings } = await client.query<{
        id: string;
        branch_id: string;
        revision: number;
        place_key: string;
        latitude: number | null;
        longitude: number | null;
        status: string;
        approved_at: Date | null;
        revoked_at: Date | null;
        location_provenance: string;
      }>(
        `SELECT id, branch_id, revision, place_key, latitude, longitude, status, approved_at, revoked_at, location_provenance
           FROM supplier_operating_location
          WHERE branch_id = $1 AND organization_id = $2
          ORDER BY revision ASC
          FOR UPDATE`,
        [input.reviseBranchId, orgId],
      );
      if (!siblings.length) throw unavailable();
      if (siblings.some((row) => row.location_provenance === "reviewed-synthetic-fixture")) {
        throw new FoundationError("forbidden", "Synthetic fixture branches cannot be revised.");
      }
      if (siblings.some((row) => ["draft", "submitted", "under_review", "changes_requested"].includes(row.status))) {
        throw new FoundationError("conflict", "This branch already has an open draft or submission under review.");
      }

      const activeApproved = siblings.find((row) => row.approved_at !== null && row.revoked_at === null);
      const effectiveChangeType: BranchChangeType =
        input.changeType === "initial"
          ? activeApproved
            ? "material_relocation"
            : "initial"
          : input.changeType;

      if (effectiveChangeType === "non_geographic_correction") {
        if (!activeApproved || activeApproved.latitude === null || activeApproved.longitude === null) {
          throw new FoundationError(
            "invalid",
            "Non-geographic corrections require an active approved branch revision.",
          );
        }
        const shift = geodesicMetres(
          { latitude: activeApproved.latitude, longitude: activeApproved.longitude },
          coordCheck.point,
        );
        if (activeApproved.place_key !== place.place_key || shift === undefined || shift > NON_GEOGRAPHIC_MAX_SHIFT_METRES) {
          throw new FoundationError(
            "invalid",
            "Coordinate or locality changes exceed non-geographic correction limits (100 m). Declare a material relocation instead.",
          );
        }
      }

      const nextRevision = siblings[siblings.length - 1]!.revision + 1;
      const { rows: [inserted] } = await client.query<{ id: string; branch_id: string; revision: number }>(
        `INSERT INTO supplier_operating_location (
           branch_id, revision, organization_id, place_key, place_revision,
           branch_name, business_address, latitude, longitude, coordinate_precision_metres,
           coordinate_source, location_provenance, status, change_type, replaces_location_id,
           supporting_evidence, validation_summary, created_by
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9, $10,
           $11, 'supplier-submitted-reviewed', 'draft', $12, $13,
           $14, $15::jsonb, $16
         ) RETURNING id, branch_id, revision`,
        [
          input.reviseBranchId,
          nextRevision,
          orgId,
          place.place_key,
          place.revision,
          input.branchName,
          input.businessAddress,
          coordCheck.point.latitude,
          coordCheck.point.longitude,
          coordCheck.precisionMetres,
          input.coordinateSource,
          effectiveChangeType,
          activeApproved?.id ?? null,
          input.supportingEvidence,
          JSON.stringify(validation),
          actor.id,
        ],
      );
      locationId = inserted!.id;
      branchId = inserted!.branch_id;
      revision = inserted!.revision;
    } else {
      const { rows: [inserted] } = await client.query<{ id: string; branch_id: string; revision: number }>(
        `INSERT INTO supplier_operating_location (
           revision, organization_id, place_key, place_revision,
           branch_name, business_address, latitude, longitude, coordinate_precision_metres,
           coordinate_source, location_provenance, status, change_type,
           supporting_evidence, validation_summary, created_by
         ) VALUES (
           1, $1, $2, $3,
           $4, $5, $6, $7, $8,
           $9, 'supplier-submitted-reviewed', 'draft', 'initial',
           $10, $11::jsonb, $12
         ) RETURNING id, branch_id, revision`,
        [
          orgId,
          place.place_key,
          place.revision,
          input.branchName,
          input.businessAddress,
          coordCheck.point.latitude,
          coordCheck.point.longitude,
          coordCheck.precisionMetres,
          input.coordinateSource,
          input.supportingEvidence,
          JSON.stringify(validation),
          actor.id,
        ],
      );
      locationId = inserted!.id;
      branchId = inserted!.branch_id;
      revision = inserted!.revision;
    }

    for (const scope of input.coverage) {
      await client.query(
        `INSERT INTO supplier_operating_scope (location_id, category_id, locality_keys, unit_capacity, party_capacity, capabilities)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          locationId,
          scope.category,
          scope.localityKeys,
          scope.unitCapacity ?? null,
          scope.partyCapacity ?? null,
          scope.capabilities,
        ],
      );
    }

    await client.query(
      `INSERT INTO supplier_operating_location_event (location_id, branch_id, revision, action, actor_id, actor_role, notes)
       VALUES ($1, $2, $3, $4, $5, 'supplier', '')`,
      [locationId, branchId, revision, eventAction, actor.id],
    );
    await audit(client, actor, {
      type: "supplier_operating_location",
      action: eventAction,
      id: locationId,
      organizationId: orgId,
      metadata: { branchId, revision, placeKey: place.place_key },
    });

    return { locationId, branchId, revision, validation };
  });
}

export async function submitSupplierBranch(headers: Headers, orgValue: unknown, locationValue: unknown) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    if (!locationWorkflowEnabled()) throw unavailable();
    const orgId = organizationId(orgValue);
    const { org, role } = await organizationContext(client, actor, orgId, "write");
    if (org.type !== "supplier" || role === "member") throw unavailable();
    await requireVerifiedContacts(client, actor);
    const locationId = parse(z.uuid(), locationValue);

    const { rows: [targetMeta] } = await client.query<{ branch_id: string }>(
      `SELECT branch_id FROM supplier_operating_location WHERE id = $1 AND organization_id = $2`,
      [locationId, orgId],
    );
    if (!targetMeta) throw unavailable();

    // Canonical lock order across all revisions of this branch to serialize against operator review/revocation.
    const { rows: siblings } = await client.query<{
      id: string;
      branch_id: string;
      revision: number;
      status: string;
      change_type: BranchChangeType;
      location_provenance: string;
      latitude: number | null;
      longitude: number | null;
      approved_at: Date | null;
      revoked_at: Date | null;
    }>(
      `SELECT id, branch_id, revision, status, change_type, location_provenance, latitude, longitude, approved_at, revoked_at
         FROM supplier_operating_location
        WHERE branch_id = $1 AND organization_id = $2
        ORDER BY revision ASC
        FOR UPDATE`,
      [targetMeta.branch_id, orgId],
    );

    const loc = siblings.find((row) => row.id === locationId);
    if (!loc) throw unavailable();
    if (loc.location_provenance === "reviewed-synthetic-fixture") {
      throw new FoundationError("forbidden", "Synthetic fixture locations cannot be submitted.");
    }
    if (!["draft", "changes_requested"].includes(loc.status)) {
      throw new FoundationError("conflict", "Only draft or changes-requested operating locations can be submitted.");
    }
    if (loc.latitude === null || loc.longitude === null) {
      throw new FoundationError("invalid", "Provide operating coordinates before submitting.");
    }

    const approvedCategories = new Set(await supplierApprovedCategories(client, orgId));
    const { rows: scopes } = await client.query<{ category_id: string }>(
      `SELECT category_id FROM supplier_operating_scope WHERE location_id = $1 AND revoked_at IS NULL`,
      [loc.id],
    );
    if (!scopes.length) {
      throw new FoundationError("invalid", "Add at least one approved service category before submitting.");
    }
    if (scopes.some((s) => !approvedCategories.has(s.category_id as OpportunityCategory))) {
      throw new FoundationError("forbidden", "All branch categories must remain within your approved supplier scope.");
    }

    await assertSessionCurrent();

    // Material relocation policy: declaring a relocation immediately ends geographic
    // eligibility of the previous approved operating coordinates so outdated coordinates
    // cannot continue receiving new opportunities while the replacement awaits review.
    let relocatedFromId: string | null = null;
    if (loc.change_type === "material_relocation") {
      for (const sibling of siblings) {
        if (sibling.id !== loc.id && sibling.approved_at !== null && sibling.revoked_at === null) {
          relocatedFromId = sibling.id;
          const note = `Geographic eligibility ended upon material relocation declaration (replacement revision ${loc.revision} pending review).`;
          await client.query(
            `UPDATE supplier_operating_location
                SET revoked_at = clock_timestamp(), status = 'revoked', review_notes = $2
              WHERE id = $1`,
            [sibling.id, note],
          );
          await client.query(
            `INSERT INTO supplier_operating_location_event (location_id, branch_id, revision, action, actor_id, actor_role, notes)
             VALUES ($1, $2, $3, 'relocation_declared', $4, 'supplier', $5)`,
            [sibling.id, sibling.branch_id, sibling.revision, actor.id, note],
          );
          await audit(client, actor, {
            type: "supplier_operating_location",
            action: "relocation_declared",
            id: sibling.id,
            organizationId: orgId,
            metadata: { branchId: sibling.branch_id, supersededByRevision: loc.revision },
          });
        }
      }
    }

    await client.query(
      `UPDATE supplier_operating_location
          SET status = 'submitted', submitted_by = $2, submitted_at = clock_timestamp()
        WHERE id = $1`,
      [loc.id, actor.id],
    );
    await client.query(
      `INSERT INTO supplier_operating_location_event (location_id, branch_id, revision, action, actor_id, actor_role, notes)
       VALUES ($1, $2, $3, 'submitted', $4, 'supplier', $5)`,
      [
        loc.id,
        loc.branch_id,
        loc.revision,
        actor.id,
        loc.change_type === "material_relocation"
          ? "Submitted material relocation for verification."
          : loc.change_type === "non_geographic_correction"
            ? "Submitted non-geographic correction; prior approved location remains active until review."
            : "",
      ],
    );
    await audit(client, actor, {
      type: "supplier_operating_location",
      action: "submitted",
      id: loc.id,
      organizationId: orgId,
      metadata: { branchId: loc.branch_id, revision: loc.revision, changeType: loc.change_type },
    });

    return { locationId: loc.id, status: "submitted" as const, relocatedFromId };
  });
}

export async function closeSupplierBranch(headers: Headers, orgValue: unknown, rawInput: unknown) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    if (!locationWorkflowEnabled()) throw unavailable();
    const orgId = organizationId(orgValue);
    const { org, role } = await organizationContext(client, actor, orgId, "write");
    if (org.type !== "supplier" || role === "member") throw unavailable();
    const input = parse(closeBranchSchema, rawInput);

    const { rows: [loc] } = await client.query<{
      id: string;
      branch_id: string;
      revision: number;
      approved_at: Date | null;
      revoked_at: Date | null;
      location_provenance: string;
    }>(
      `SELECT id, branch_id, revision, approved_at, revoked_at, location_provenance
         FROM supplier_operating_location
        WHERE id = $1 AND organization_id = $2
        FOR UPDATE`,
      [input.locationId, orgId],
    );
    if (!loc) throw unavailable();
    if (loc.location_provenance === "reviewed-synthetic-fixture") {
      throw new FoundationError("forbidden", "Synthetic fixture locations cannot be closed.");
    }
    if (loc.approved_at === null || loc.revoked_at !== null) {
      throw new FoundationError("conflict", "Only active approved operating branches can be closed.");
    }

    await assertSessionCurrent();

    const note = `Branch closed by supplier: ${input.reason}`;
    await client.query(
      `UPDATE supplier_operating_location
          SET revoked_at = clock_timestamp(), status = 'revoked', review_notes = $2
        WHERE id = $1`,
      [loc.id, note],
    );
    await client.query(
      `INSERT INTO supplier_operating_location_event (location_id, branch_id, revision, action, actor_id, actor_role, notes)
       VALUES ($1, $2, $3, 'closed', $4, 'supplier', $5)`,
      [loc.id, loc.branch_id, loc.revision, actor.id, note],
    );
    await audit(client, actor, {
      type: "supplier_operating_location",
      action: "closed",
      id: loc.id,
      organizationId: orgId,
      metadata: { branchId: loc.branch_id, revision: loc.revision },
    });

    return { locationId: loc.id, status: "revoked" as const };
  });
}

export async function readOperatorLocationQueue(headers: Headers) {
  return withActor(headers, async (client, actor) => {
    await requireLocationVerificationOperator(client, actor, "current");

    const { rows: submissions } = await client.query<{
      id: string;
      branchId: string;
      revision: number;
      changeType: BranchChangeType;
      organizationId: string;
      organizationName: string;
      supplierVerification: string;
      supplierEligibility: string;
      branchName: string;
      businessAddress: string;
      placeKey: string;
      placeRevision: number;
      locality: string;
      district: string | null;
      province: string | null;
      placeLatitude: number;
      placeLongitude: number;
      placeVerificationStatus: string;
      placeIsBroadCentroid: boolean;
      latitude: number;
      longitude: number;
      coordinatePrecisionMetres: number | null;
      coordinateSource: string;
      locationProvenance: string;
      status: string;
      supportingEvidence: string;
      validationSummary: LocationValidationSummary | Record<string, unknown>;
      reviewNotes: string;
      submittedAt: string | null;
      approvedAt: string | null;
      revokedAt: string | null;
      coverage: { category: string; localities: string[]; unitCapacity: number | null; partyCapacity: number | null }[];
      events: LocationEventItem[];
    }>(
      `SELECT b.id, b.branch_id AS "branchId", b.revision, b.change_type AS "changeType",
              b.organization_id AS "organizationId", o.display_name AS "organizationName",
              sp.verification_status AS "supplierVerification", sp.eligibility_status AS "supplierEligibility",
              b.branch_name AS "branchName", b.business_address AS "businessAddress",
              b.place_key AS "placeKey", b.place_revision AS "placeRevision",
              p.locality, p.district, p.province,
              p.latitude AS "placeLatitude", p.longitude AS "placeLongitude",
              p.verification_status AS "placeVerificationStatus", p.is_broad_centroid AS "placeIsBroadCentroid",
              CASE WHEN b.location_provenance = 'reviewed-synthetic-fixture' THEN p.latitude ELSE b.latitude END AS latitude,
              CASE WHEN b.location_provenance = 'reviewed-synthetic-fixture' THEN p.longitude ELSE b.longitude END AS longitude,
              b.coordinate_precision_metres::float8 AS "coordinatePrecisionMetres",
              b.coordinate_source AS "coordinateSource", b.location_provenance AS "locationProvenance",
              b.status, b.supporting_evidence AS "supportingEvidence",
              b.validation_summary AS "validationSummary", b.review_notes AS "reviewNotes",
              b.submitted_at AS "submittedAt", b.approved_at AS "approvedAt", b.revoked_at AS "revokedAt",
              coalesce((SELECT jsonb_agg(jsonb_build_object(
                'category', s.category_id, 'unitCapacity', s.unit_capacity, 'partyCapacity', s.party_capacity,
                'localities', ARRAY(
                  SELECT coalesce(place.locality, k.key)
                    FROM unnest(s.locality_keys) AS k(key)
                    LEFT JOIN geographic_place place ON place.place_key = k.key AND place.retired_at IS NULL
                   ORDER BY 1
                )
              ) ORDER BY s.category_id)
                FROM supplier_operating_scope s
               WHERE s.location_id = b.id AND s.revoked_at IS NULL), '[]'::jsonb) AS coverage,
              coalesce((SELECT jsonb_agg(jsonb_build_object(
                'id', e.id, 'locationId', e.location_id, 'revision', e.revision,
                'action', e.action, 'actorRole', e.actor_role, 'notes', e.notes, 'occurredAt', e.occurred_at
              ) ORDER BY e.occurred_at DESC)
                FROM supplier_operating_location_event e
               WHERE e.location_id = b.id), '[]'::jsonb) AS events
         FROM supplier_operating_location b
         JOIN organization o ON o.id = b.organization_id
         JOIN supplier_profile sp ON sp.organization_id = b.organization_id
         JOIN geographic_place p ON (p.place_key, p.revision) = (b.place_key, b.place_revision)
        WHERE b.status <> 'draft' OR b.location_provenance = 'reviewed-synthetic-fixture'
        ORDER BY
          CASE b.status
            WHEN 'submitted' THEN 0
            WHEN 'under_review' THEN 1
            WHEN 'changes_requested' THEN 2
            WHEN 'approved' THEN 3
            WHEN 'rejected' THEN 4
            WHEN 'revoked' THEN 5
            ELSE 6
          END,
          b.updated_at DESC
        LIMIT 80`,
    );

    const { rows: [readinessRow] } = await client.query<ReferenceReadinessSummary>(
      `SELECT
         count(*) FILTER (WHERE verification_status = 'imported' AND retired_at IS NULL)::int AS imported,
         count(*) FILTER (WHERE verification_status = 'verified' AND verified_at IS NOT NULL AND retired_at IS NULL)::int AS verified,
         count(*) FILTER (WHERE verification_status = 'uncertain' AND retired_at IS NULL)::int AS uncertain,
         count(*) FILTER (WHERE is_broad_centroid AND retired_at IS NULL)::int AS "broadCentroid",
         count(*) FILTER (WHERE retired_at IS NOT NULL OR verification_status = 'retired')::int AS retired,
         count(*) FILTER (WHERE is_priority_destination AND retired_at IS NULL)::int AS "priorityTotal",
         count(*) FILTER (WHERE is_priority_destination AND verification_status = 'verified' AND verified_at IS NOT NULL AND retired_at IS NULL)::int AS "priorityVerified"
       FROM geographic_place
      WHERE provenance <> 'reviewed-synthetic-fixture'`,
    );

    const { rows: referencePlaces } = await client.query<
      ReferencePlaceOption & { precisionMetres: number | null; verifiedAt: string | null }
    >(
      `SELECT place_key AS "placeKey", revision, locality, nepali_name AS "nepaliName",
              district, province, municipality, admin_level AS "adminLevel",
              latitude, longitude, precision_metres::float8 AS "precisionMetres",
              is_broad_centroid AS "isBroadCentroid",
              is_priority_destination AS "isPriorityDestination",
              verification_status AS "verificationStatus",
              uncertainty_reason AS "uncertaintyReason",
              accuracy_basis AS "accuracyBasis",
              provenance, verified_at AS "verifiedAt"
         FROM geographic_place
        WHERE retired_at IS NULL AND provenance <> 'reviewed-synthetic-fixture'
        ORDER BY
          is_priority_destination DESC,
          CASE verification_status WHEN 'imported' THEN 0 WHEN 'under_review' THEN 1 WHEN 'verified' THEN 2 WHEN 'uncertain' THEN 3 ELSE 4 END,
          is_broad_centroid ASC,
          locality ASC
        LIMIT 60`,
    );

    const { rows: imports } = await client.query<{
      id: string;
      sourceName: string;
      datasetVersion: string;
      license: string;
      attribution: string;
      checksumSha256: string;
      crs: string;
      recordCount: number;
      importedAt: string;
    }>(
      `SELECT id, source_name AS "sourceName", dataset_version AS "datasetVersion",
              license, attribution, checksum_sha256 AS "checksumSha256",
              crs, record_count AS "recordCount", imported_at AS "importedAt"
         FROM geographic_reference_import
        ORDER BY imported_at DESC
        LIMIT 20`,
    );

    return {
      submissions,
      referencePlaces,
      readinessSummary: readinessRow ?? {
        imported: 0,
        verified: 0,
        uncertain: 0,
        broadCentroid: 0,
        retired: 0,
        priorityTotal: 0,
        priorityVerified: 0,
      },
      imports,
    };
  });
}

export async function reviewSupplierBranch(headers: Headers, rawInput: unknown) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const input = parse(operatorBranchReviewSchema, rawInput);

    // Fetch target metadata first, then lock all sibling revisions in canonical revision ASC order.
    const { rows: [targetMeta] } = await client.query<{ branch_id: string; organization_id: string }>(
      `SELECT branch_id, organization_id FROM supplier_operating_location WHERE id = $1`,
      [input.locationId],
    );
    if (!targetMeta) throw unavailable();

    await requireLocationVerificationOperator(client, actor, "recent", targetMeta.organization_id);
    // Issuance and supplier reads hold a shared organization lock while
    // selecting the current nearest branch, including pending approvals.
    await lockOrganization(client, targetMeta.organization_id, "write");

    const { rows: siblings } = await client.query<{
      id: string;
      branch_id: string;
      revision: number;
      organization_id: string;
      place_key: string;
      place_revision: number;
      latitude: number | null;
      longitude: number | null;
      coordinate_precision_metres: number | null;
      status: string;
      location_provenance: string;
      approved_at: Date | null;
      revoked_at: Date | null;
    }>(
      `SELECT id, branch_id, revision, organization_id, place_key, place_revision,
              latitude, longitude, coordinate_precision_metres::float8 AS coordinate_precision_metres,
              status, location_provenance, approved_at, revoked_at
         FROM supplier_operating_location
        WHERE branch_id = $1
        ORDER BY revision ASC
        FOR UPDATE`,
      [targetMeta.branch_id],
    );
    const target = siblings.find((row) => row.id === input.locationId);
    if (!target) throw unavailable();

    if (["request_changes", "reject", "revoke"].includes(input.decision) && !input.notes.trim()) {
      throw new FoundationError("invalid", "Provide clear review notes for corrections, rejections, or revocations.");
    }

    await assertSessionCurrent();

    if (input.decision === "start_review") {
      if (target.status !== "submitted") {
        throw new FoundationError("conflict", "Only submitted locations can be moved into review.");
      }
      await client.query(
        `UPDATE supplier_operating_location
            SET status = 'under_review', reviewed_by = $2, reviewed_at = clock_timestamp(), review_notes = $3
          WHERE id = $1`,
        [target.id, actor.id, input.notes],
      );
      await client.query(
        `INSERT INTO supplier_operating_location_event (location_id, branch_id, revision, action, actor_id, actor_role, notes)
         VALUES ($1, $2, $3, 'under_review', $4, 'operator', $5)`,
        [target.id, target.branch_id, target.revision, actor.id, input.notes],
      );
      await audit(client, actor, {
        type: "supplier_operating_location",
        action: "under_review",
        id: target.id,
        organizationId: target.organization_id,
      });
      return { locationId: target.id, status: "under_review" as const };
    }

    if (input.decision === "approve") {
      if (!["submitted", "under_review"].includes(target.status)) {
        throw new FoundationError("conflict", "Only submitted or under-review locations can be approved.");
      }
      if (
        target.location_provenance !== "reviewed-synthetic-fixture" &&
        (target.latitude === null ||
          target.longitude === null ||
          target.coordinate_precision_metres === null ||
          target.coordinate_precision_metres <= 0 ||
          target.coordinate_precision_metres > 1000)
      ) {
        throw new FoundationError("invalid", "Real-world operating branches require valid branch coordinates and precision within 1,000 metres.");
      }
      const { rows: [place] } = await client.query<{
        verified_at: Date | null;
        retired_at: Date | null;
        is_broad_centroid: boolean;
        verification_status: string;
        provenance: string;
      }>(
        `SELECT verified_at, retired_at, is_broad_centroid, verification_status, provenance
           FROM geographic_place
          WHERE place_key = $1 AND revision = $2
          FOR SHARE`,
        [target.place_key, target.place_revision],
      );
      if (
        !place ||
        place.retired_at !== null ||
        place.verified_at === null ||
        place.verification_status !== "verified" ||
        place.is_broad_centroid
      ) {
        throw new FoundationError(
          "conflict",
          "The linked reference locality must be verified (and not a broad administrative centroid or uncertain record) before approving this branch.",
        );
      }
      if ((place.provenance === "reviewed-synthetic-fixture") !== (target.location_provenance === "reviewed-synthetic-fixture")) {
        throw new FoundationError("conflict", "Synthetic and real-world geographic provenance cannot be mixed.");
      }

      const approvedCategories = new Set(await supplierApprovedCategories(client, target.organization_id));
      const { rows: scopes } = await client.query<{ category_id: string }>(
        `SELECT category_id FROM supplier_operating_scope WHERE location_id = $1 AND revoked_at IS NULL`,
        [target.id],
      );
      if (!scopes.length || scopes.some((s) => !approvedCategories.has(s.category_id as OpportunityCategory))) {
        throw new FoundationError("conflict", "Branch categories are no longer within the supplier's approved categories.");
      }

      // Supersede any previously active approved revision of the same branch atomically.
      for (const sibling of siblings) {
        if (sibling.id !== target.id && sibling.approved_at !== null && sibling.revoked_at === null) {
          await client.query(
            `UPDATE supplier_operating_location
                SET revoked_at = clock_timestamp(), status = 'revoked', reviewed_by = $2, reviewed_at = clock_timestamp(),
                    review_notes = $3
              WHERE id = $1`,
            [sibling.id, actor.id, `Superseded by approved revision ${target.revision}.`],
          );
          await client.query(
            `INSERT INTO supplier_operating_location_event (location_id, branch_id, revision, action, actor_id, actor_role, notes)
             VALUES ($1, $2, $3, 'superseded', $4, 'operator', $5)`,
            [sibling.id, target.branch_id, sibling.revision, actor.id, `Superseded by approved revision ${target.revision}.`],
          );
        }
      }

      const { rows: [approved] } = await client.query<{ approved_at: Date }>(
        `UPDATE supplier_operating_location
            SET status = 'approved', approved_at = clock_timestamp(),
                reviewed_by = $2, reviewed_at = clock_timestamp(), review_notes = $3
          WHERE id = $1
          RETURNING approved_at`,
        [target.id, actor.id, input.notes],
      );
      await client.query(
        `UPDATE supplier_operating_scope SET approved_at = $2 WHERE location_id = $1 AND revoked_at IS NULL`,
        [target.id, approved!.approved_at],
      );
      await client.query(
        `INSERT INTO supplier_operating_location_event (location_id, branch_id, revision, action, actor_id, actor_role, notes)
         VALUES ($1, $2, $3, 'approved', $4, 'operator', $5)`,
        [target.id, target.branch_id, target.revision, actor.id, input.notes],
      );
      await audit(client, actor, {
        type: "supplier_operating_location",
        action: "approved",
        id: target.id,
        organizationId: target.organization_id,
        metadata: { branchId: target.branch_id, revision: target.revision },
      });
      return { locationId: target.id, status: "approved" as const };
    }

    if (input.decision === "request_changes" || input.decision === "reject") {
      if (!["submitted", "under_review"].includes(target.status)) {
        throw new FoundationError("conflict", "Only submitted or under-review locations can receive this decision.");
      }
      const nextStatus = input.decision === "request_changes" ? "changes_requested" : "rejected";
      await client.query(
        `UPDATE supplier_operating_location
            SET status = $2, reviewed_by = $3, reviewed_at = clock_timestamp(), review_notes = $4
          WHERE id = $1`,
        [target.id, nextStatus, actor.id, input.notes],
      );
      await client.query(
        `INSERT INTO supplier_operating_location_event (location_id, branch_id, revision, action, actor_id, actor_role, notes)
         VALUES ($1, $2, $3, $4, $5, 'operator', $6)`,
        [target.id, target.branch_id, target.revision, nextStatus, actor.id, input.notes],
      );
      await audit(client, actor, {
        type: "supplier_operating_location",
        action: nextStatus,
        id: target.id,
        organizationId: target.organization_id,
        metadata: { branchId: target.branch_id, revision: target.revision },
      });
      return { locationId: target.id, status: nextStatus };
    }

    // Revoke an active approved location without deleting any historical commercial records.
    if (target.approved_at === null || target.revoked_at !== null) {
      throw new FoundationError("conflict", "Only active approved operating locations can be revoked.");
    }
    await client.query(
      `UPDATE supplier_operating_location
          SET revoked_at = clock_timestamp(), status = 'revoked',
              reviewed_by = $2, reviewed_at = clock_timestamp(), review_notes = $3
        WHERE id = $1`,
      [target.id, actor.id, input.notes],
    );
    await client.query(
      `INSERT INTO supplier_operating_location_event (location_id, branch_id, revision, action, actor_id, actor_role, notes)
       VALUES ($1, $2, $3, 'revoked', $4, 'operator', $5)`,
      [target.id, target.branch_id, target.revision, actor.id, input.notes],
    );
    await audit(client, actor, {
      type: "supplier_operating_location",
      action: "revoked",
      id: target.id,
      organizationId: target.organization_id,
      metadata: { branchId: target.branch_id, revision: target.revision },
    });
    return { locationId: target.id, status: "revoked" as const };
  });
}

export async function reviewReferencePlace(headers: Headers, rawInput: unknown) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    await requireLocationVerificationOperator(client, actor, "recent");
    const input = parse(operatorPlaceReviewSchema, rawInput);

    const { rows: [place] } = await client.query<{
      place_key: string;
      revision: number;
      provenance: string;
      verification_status: string;
      is_broad_centroid: boolean;
      retired_at: Date | null;
    }>(
      `SELECT place_key, revision, provenance, verification_status, is_broad_centroid, retired_at
         FROM geographic_place
        WHERE place_key = $1 AND revision = $2
        FOR UPDATE`,
      [input.placeKey, input.revision],
    );
    if (!place) throw unavailable();
    if (place.provenance === "reviewed-synthetic-fixture") {
      throw new FoundationError("forbidden", "Synthetic fixture places cannot be verified as real-world references.");
    }
    if (place.retired_at !== null) {
      throw new FoundationError("conflict", "Retired reference places are immutable.");
    }

    await assertSessionCurrent();

    if (input.decision === "verify") {
      if (place.is_broad_centroid) {
        throw new FoundationError(
          "invalid",
          "Broad administrative centroids cannot be marked as precise matching anchors.",
        );
      }
      if (place.verification_status === "uncertain") {
        throw new FoundationError(
          "conflict",
          "Uncertain administrative records are quarantined and cannot be verified as matching anchors.",
        );
      }
      if (!input.accuracyBasis) {
        throw new FoundationError(
          "invalid",
          "Document an explicit accuracy review basis before marking a reference locality verified.",
        );
      }
      if (input.precisionMetres === undefined || input.precisionMetres <= 0 || input.precisionMetres > 1000) {
        throw new FoundationError(
          "invalid",
          "Provide a reviewed coordinate accuracy estimate within 1,000 metres.",
        );
      }
      await client.query(
        `UPDATE geographic_place
            SET verification_status = 'verified',
                precision_metres = $3,
                accuracy_basis = $4,
                verified_at = clock_timestamp(),
                reviewed_by = $5,
                review_notes = $6
          WHERE place_key = $1 AND revision = $2`,
        [place.place_key, place.revision, input.precisionMetres, input.accuracyBasis, actor.id, input.notes],
      );
      await audit(client, actor, {
        type: "geographic_place",
        action: "verified",
        id: `${place.place_key}@${place.revision}`,
        metadata: { precisionMetres: input.precisionMetres, accuracyBasis: input.accuracyBasis },
      });
      return { placeKey: place.place_key, revision: place.revision, status: "verified" as const };
    }

    if (input.decision === "reject") {
      await client.query(
        `UPDATE geographic_place
            SET verification_status = 'rejected',
                verified_at = NULL,
                reviewed_by = $3,
                review_notes = $4
          WHERE place_key = $1 AND revision = $2`,
        [place.place_key, place.revision, actor.id, input.notes],
      );
      await audit(client, actor, {
        type: "geographic_place",
        action: "rejected",
        id: `${place.place_key}@${place.revision}`,
      });
      return { placeKey: place.place_key, revision: place.revision, status: "rejected" as const };
    }

    await client.query(
      `UPDATE geographic_place
          SET verification_status = 'retired',
              retired_at = clock_timestamp(),
              reviewed_by = $3,
              review_notes = $4
        WHERE place_key = $1 AND revision = $2`,
      [place.place_key, place.revision, actor.id, input.notes],
    );
    await audit(client, actor, {
      type: "geographic_place",
      action: "retired",
      id: `${place.place_key}@${place.revision}`,
    });
    return { placeKey: place.place_key, revision: place.revision, status: "retired" as const };
  });
}
