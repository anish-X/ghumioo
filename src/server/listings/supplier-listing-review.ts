import "server-only";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { CategoryId } from "@/config/categories";
import { supplierCategoryId, supplierPublicationSchema } from "@/features/listings/supplier-listing";
import { supplierCatalogueToday, upcomingTourDates } from "@/features/listings/supplier-tour";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import { FoundationError, requirePlatformAccess, requireUnconflictedOperator, withActor } from "@/server/auth/authorization";
import { requireVerifiedContacts } from "@/server/auth/contact-authorization";
import { audit } from "@/server/database/audit";
import { organizationId, parse } from "@/server/organizations/policy";
import { approvedListingScope, supplierListingAccess, supplierPublicationCategories, withinListingCoverage, type ListingReviewState } from "./supplier-drafts";

export const listingReviewPath = "/operations/foundation/tour-listings";
const version = z.number().int().min(1).max(2147483646);
const reviewAction = z.enum(["returned", "published", "withdrawn"]);

function requirePublication() {
  const enabled = supplierPublicationCategories();
  if (!enabled.length) throw new FoundationError("missing", "Listing publication is unavailable.");
  return enabled;
}

function reviewContent(category: CategoryId, value: unknown) {
  const parsed = supplierPublicationSchema(category).safeParse(value);
  if (!parsed.success) throw new FoundationError("invalid", "Complete the required service details, price, dates and images before submitting.");
  return parsed.data;
}

async function checkPublicContent(content: ReturnType<typeof reviewContent>) {
  if (!upcomingTourDates(content.dates).length) throw new FoundationError("invalid", "Add at least one upcoming date.");
  const files = await Promise.all(content.photos.map(({ src }) =>
    stat(join(process.cwd(), "public", src.slice(1))).catch(() => null)));
  if (files.some(file => !file?.isFile() || file.size < 1 || file.size > 5_000_000)) {
    throw new FoundationError("invalid", "Use the image paths provided by Ghumioo. Each image must be under 5 MB.");
  }
}

export function submitSupplierListing(headers: Headers, organization: unknown, listing: unknown, expected: unknown) {
  return withActor(headers, async (client, actor) => {
    const enabled = requirePublication();
    const orgId = organizationId(organization);
    const listingId = parse(z.uuid(), listing);
    const draftVersion = parse(version, expected);
    const scope = await supplierListingAccess(client, actor, orgId);
    await requireVerifiedContacts(client, actor);
    const { rows: [draft] } = await client.query<{ content: unknown; category: CategoryId }>(
      `SELECT content, category_id AS category FROM supplier_listing
       WHERE id = $1 AND organization_id = $2 AND category_id = ANY($3::text[]) AND version = $4 FOR UPDATE`,
      [listingId, orgId, enabled, draftVersion],
    );
    if (!draft) throw new FoundationError("conflict", "Reopen the listing to submit its latest saved draft.");
    const content = reviewContent(draft.category, draft.content);
    if (!scope || !withinListingCoverage(scope.coverage.get(draft.category), content)) {
      throw new FoundationError("forbidden", "Choose a destination within your approved category coverage.");
    }
    await checkPublicContent(content);
    const { rows: [current] } = await client.query<{ version: number; state: ListingReviewState }>(
      "SELECT version, state FROM supplier_tour_revision WHERE listing_id = $1 ORDER BY version DESC LIMIT 1",
      [listingId],
    );
    if (current?.version === draftVersion && current.state === "submitted") return;
    if (current && (current.version >= draftVersion || current.state === "submitted" || current.state === "published")) {
      throw new FoundationError("conflict", "Resolve the current review or withdraw the published listing before submitting again.");
    }
    await limitAccountOperation(client, actor.id, "supplier_listing_draft_write", 20, "Too many changes. Try again in a minute.");
    await client.query(
      `INSERT INTO supplier_tour_revision (listing_id, version, application_id, application_version, content)
       VALUES ($1, $2, $3, $4, $5)`,
      [listingId, draftVersion, scope.application.id, scope.application.version, content],
    );
    await audit(client, actor, { type: "supplier_listing", action: "submitted", id: listingId, organizationId: orgId,
      metadata: { version: draftVersion } });
  });
}

type ReviewRow = {
  id: string; title: string; supplier: string; category: CategoryId; state: ListingReviewState; eligible: boolean;
};

export function readListingReviewQueue(headers: Headers, selection: unknown, requestedCategory: unknown, historical = false) {
  return withActor(headers, async (client, actor) => {
    const enabled = requirePublication();
    await requirePlatformAccess(client, actor, {
      factor: selection === undefined ? "webauthn-or-totp" : "webauthn",
    });
    await requireUnconflictedOperator(client, actor);
    const listing = selection === undefined ? null : parse(z.uuid(), selection);
    const category = requestedCategory === undefined ? null : parse(supplierCategoryId, requestedCategory);
    const fields = `l.id, r.content->>'title' AS title, p.business_name AS supplier,
      l.category_id AS category, r.state, (o.status = 'active' AND p.verification_status = 'verified'
        AND p.eligibility_status = 'eligible' AND a.status = 'approved' AND a.organization_id = o.id
        AND a.version = r.application_version AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(
          CASE WHEN jsonb_typeof(r.content->'dates') = 'array' THEN r.content->'dates' ELSE '[]' END
        ) AS dates(value) WHERE dates.value COLLATE "C" >= $5)) AS eligible`;
    const source = `FROM supplier_tour_revision r JOIN supplier_listing l ON l.id = r.listing_id
      JOIN supplier_profile p ON p.organization_id = l.organization_id
      JOIN organization o ON o.id = l.organization_id
      JOIN supplier_application a ON a.id = r.application_id
      WHERE l.category_id = ANY($1::text[]) AND CASE WHEN $4::boolean THEN r.state IN ('returned', 'withdrawn')
        AND NOT EXISTS (SELECT 1 FROM supplier_tour_revision newer WHERE newer.listing_id = r.listing_id AND newer.version > r.version)
        ELSE r.state IN ('submitted', 'published') END
      AND NOT EXISTS (SELECT 1 FROM organization_membership m WHERE m.user_id = $2 AND m.organization_id = l.organization_id)`;
    const today = supplierCatalogueToday();
    const { rows } = await client.query<ReviewRow>(
      `SELECT ${fields} ${source} AND ($3::text IS NULL OR l.category_id = $3)
       ORDER BY (r.state = 'submitted') DESC, l.updated_at DESC, l.id LIMIT 100`, [enabled, actor.id, category, historical, today],
    );
    const selected = listing ? (await client.query<ReviewRow & { version: number; content: unknown }>(
      `SELECT ${fields}, r.version, r.content ${source} AND l.id = $3`, [enabled, actor.id, listing, historical, today],
    )).rows[0] : undefined;
    if (listing && !selected) throw new FoundationError("missing", "This listing review is unavailable.");
    return { rows, enabled, category, selected: selected && { ...selected, content: reviewContent(selected.category, selected.content) } };
  });
}

export function reviewSupplierListing(headers: Headers, listing: unknown, expected: unknown, decision: unknown, input: unknown) {
  return withActor(headers, async (client, actor) => {
    const enabled = requirePublication();
    await requirePlatformAccess(client, actor, { assurance: "recent", factor: "webauthn" });
    const listingId = parse(z.uuid(), listing);
    const reviewVersion = parse(version, expected);
    const action = parse(reviewAction, decision);
    const feedback = parse(z.string().trim().max(500), input ?? "");
    if (action === "returned" && !feedback) throw new FoundationError("invalid", "Tell the supplier what to update.");

    const { rows: [listingRow] } = await client.query<{ organization_id: string; category: CategoryId }>(
      "SELECT organization_id, category_id AS category FROM supplier_listing WHERE id = $1 AND category_id = ANY($2::text[])",
      [listingId, enabled],
    );
    if (!listingRow) throw new FoundationError("missing", "This listing review is unavailable.");
    const orgId = listingRow.organization_id;
    await requireUnconflictedOperator(client, actor, orgId);
    const scope = action === "published" ? await approvedListingScope(client, orgId) : null;
    const { rows: [revision] } = await client.query<{
      state: ListingReviewState; feedback: string; application_id: string; application_version: number; content: unknown;
    }>(`SELECT state, feedback, application_id, application_version, content
        FROM supplier_tour_revision WHERE listing_id = $1 AND version = $2 FOR UPDATE`, [listingId, reviewVersion]);
    if (revision?.state === action && revision.feedback === feedback) return;
    if (!revision || revision.state !== (action === "withdrawn" ? "published" : "submitted")) {
      throw new FoundationError("conflict", "Reopen the queue to review the current version.");
    }
    if (action === "published") {
      const content = reviewContent(listingRow.category, revision.content);
      if (!scope || scope.application.id !== revision.application_id || scope.application.version !== revision.application_version ||
        !withinListingCoverage(scope.coverage.get(listingRow.category), content)) {
        throw new FoundationError("forbidden", "The supplier’s approved category coverage has changed. Return the listing for correction.");
      }
      await checkPublicContent(content);
    }
    await client.query("UPDATE supplier_tour_revision SET state = $3, feedback = $4 WHERE listing_id = $1 AND version = $2",
      [listingId, reviewVersion, action, feedback]);
    await audit(client, actor, { type: "supplier_listing", action, id: listingId, organizationId: orgId,
      metadata: { version: reviewVersion } });
  });
}
