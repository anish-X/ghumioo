import "server-only";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { supplierTourContent, upcomingTourDates, type SupplierTourContent } from "@/features/listings/supplier-tour";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import { FoundationError, requirePlatformAccess, requireUnconflictedOperator, withActor } from "@/server/auth/authorization";
import { requireVerifiedContacts } from "@/server/auth/contact-authorization";
import { audit } from "@/server/database/audit";
import { organizationId, parse } from "@/server/organizations/policy";
import { approvedTourScope, supplierTourAccess, supplierTourPublicationEnabled, tourCategory, type TourReviewState } from "./supplier-drafts";

export const tourReviewPath = "/operations/foundation/tour-listings";
const version = z.number().int().min(1).max(2147483646);
const reviewAction = z.enum(["returned", "published", "withdrawn"]);

function requirePublication() {
  if (!supplierTourPublicationEnabled()) throw new FoundationError("missing", "Tour publication is unavailable.");
}

async function checkPublicContent(content: SupplierTourContent) {
  if (!upcomingTourDates(content.dates).length) throw new FoundationError("invalid", "Add at least one upcoming departure date.");
  const files = await Promise.all(content.photos.map(({ src }) =>
    stat(join(process.cwd(), "public", src.slice(1))).catch(() => null)));
  if (files.some(file => !file?.isFile() || file.size < 1 || file.size > 5_000_000)) {
    throw new FoundationError("invalid", "Use prepared tour images under /images/supplier-tours/. Each image must be under 5 MB.");
  }
}

export function submitSupplierTour(headers: Headers, organization: unknown, listing: unknown, expected: unknown) {
  return withActor(headers, async (client, actor) => {
    requirePublication();
    const orgId = organizationId(organization);
    const listingId = parse(z.uuid(), listing);
    const draftVersion = parse(version, expected);
    const scope = await supplierTourAccess(client, actor, orgId);
    await requireVerifiedContacts(client, actor);
    const { rows: [draft] } = await client.query<{ content: unknown }>(
      `SELECT content FROM supplier_listing
       WHERE id = $1 AND organization_id = $2 AND category_id = $3 AND version = $4 FOR UPDATE`,
      [listingId, orgId, tourCategory, draftVersion],
    );
    if (!draft) throw new FoundationError("conflict", "Reopen the listing to submit its latest saved draft.");
    const content = parse(supplierTourContent, draft.content, "Complete the price, description, exclusions, dates and images before submitting.");
    if (!scope?.destinations.some(destination => destination.id === content.destination)) {
      throw new FoundationError("forbidden", "Choose a destination within your approved tour coverage.");
    }
    await checkPublicContent(content);
    const { rows: [current] } = await client.query<{ version: number; state: TourReviewState }>(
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
  id: string; version: number; title: string; supplier: string; organizationId: string; state: TourReviewState;
};

export function readTourReviewQueue(headers: Headers, selection: unknown) {
  return withActor(headers, async (client, actor) => {
    requirePublication();
    await requirePlatformAccess(client, actor);
    await requireUnconflictedOperator(client, actor);
    const listing = selection === undefined ? null : parse(z.uuid(), selection);
    const fields = `l.id, r.version, r.content->>'title' AS title, p.business_name AS supplier,
      l.organization_id AS "organizationId", r.state`;
    const source = `FROM supplier_tour_revision r JOIN supplier_listing l ON l.id = r.listing_id
      JOIN supplier_profile p ON p.organization_id = l.organization_id WHERE l.category_id = $1
      AND r.state IN ('submitted', 'published')`;
    const { rows } = await client.query<ReviewRow>(
      `SELECT ${fields} ${source} ORDER BY r.state DESC, l.updated_at DESC, l.id LIMIT 100`, [tourCategory],
    );
    const selected = listing ? (await client.query<ReviewRow & { content: SupplierTourContent }>(
      `SELECT ${fields}, r.content ${source} AND l.id = $2`, [tourCategory, listing],
    )).rows[0] : undefined;
    if (listing && !selected) throw new FoundationError("missing", "This listing review is unavailable.");
    return { rows, selected };
  });
}

export function reviewSupplierTour(headers: Headers, listing: unknown, expected: unknown, decision: unknown, input: unknown) {
  return withActor(headers, async (client, actor) => {
    requirePublication();
    await requirePlatformAccess(client, actor, { assurance: "recent" });
    const listingId = parse(z.uuid(), listing);
    const reviewVersion = parse(version, expected);
    const action = parse(reviewAction, decision);
    const feedback = parse(z.string().trim().max(500), input ?? "");
    if (action === "returned" && !feedback) throw new FoundationError("invalid", "Tell the supplier what to update.");

    const { rows: [listingRow] } = await client.query<{ organization_id: string }>(
      "SELECT organization_id FROM supplier_listing WHERE id = $1 AND category_id = $2", [listingId, tourCategory],
    );
    if (!listingRow) throw new FoundationError("missing", "This listing review is unavailable.");
    const orgId = listingRow.organization_id;
    await requireUnconflictedOperator(client, actor, orgId);
    const scope = action === "published" ? await approvedTourScope(client, orgId) : null;
    const { rows: [revision] } = await client.query<{
      state: TourReviewState; feedback: string; application_id: string; application_version: number; content: unknown;
    }>(`SELECT state, feedback, application_id, application_version, content
        FROM supplier_tour_revision WHERE listing_id = $1 AND version = $2 FOR UPDATE`, [listingId, reviewVersion]);
    if (revision?.state === action && revision.feedback === feedback) return;
    if (!revision || revision.state !== (action === "withdrawn" ? "published" : "submitted")) {
      throw new FoundationError("conflict", "Reopen the queue to review the current version.");
    }
    if (action === "published") {
      const content = parse(supplierTourContent, revision.content);
      if (!scope || scope.application.id !== revision.application_id || scope.application.version !== revision.application_version ||
        !scope.destinations.some(destination => destination.id === content.destination)) {
        throw new FoundationError("forbidden", "The supplier’s approved tour coverage has changed. Return the listing for correction.");
      }
      await checkPublicContent(content);
    }
    await client.query("UPDATE supplier_tour_revision SET state = $3, feedback = $4 WHERE listing_id = $1 AND version = $2",
      [listingId, reviewVersion, action, feedback]);
    await audit(client, actor, { type: "supplier_listing", action, id: listingId, organizationId: orgId,
      metadata: { version: reviewVersion } });
  });
}
