import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import type { CategoryId } from "@/config/categories";
import { getDestination } from "@/config/destinations";
import { supplierTourDraft } from "@/features/listings/supplier-tour";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import { FoundationError, withActor, type Actor } from "@/server/auth/authorization";
import { audit } from "@/server/database/audit";
import { foundationConfig } from "@/server/database/environment";
import { organizationContext, organizationId, parse } from "@/server/organizations/policy";
import { applicationRevision } from "@/server/supplier-onboarding/applications";

export const tourCategory = "tours-experiences" satisfies CategoryId;
const uuid = z.uuid();
const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);
type Draft = { id: string; version: number; content: z.output<typeof supplierTourDraft> };
export type TourReviewState = "submitted" | "published" | "returned" | "withdrawn";

export function supplierTourPublicationEnabled() {
  if (process.env.GHUMIOO_SUPPLIER_TOURS_ENABLED !== "true") return false;
  const settings = foundationConfig();
  return Boolean(settings && (settings.local && !settings.vercel && loopback.has(settings.database.hostname) ||
    settings.vercel && !settings.staging && process.env.VERCEL_TARGET_ENV === "production" &&
    settings.origin.origin === "https://ghumioo.com"));
}

export function supplierListingDraftsEnabled() {
  const settings = foundationConfig();
  return Boolean(settings?.local && !settings.vercel && loopback.has(settings.database.hostname)) || supplierTourPublicationEnabled();
}

export async function supplierTourAccess(client: PoolClient, actor: Actor, id: string) {
  if (!supplierListingDraftsEnabled()) throw new FoundationError("missing", "Listing drafts are unavailable.");
  const { org, role } = await organizationContext(client, actor, id, "read");
  if (org.type !== "supplier" || role === "member") throw new FoundationError("missing", "Listing drafts are unavailable.");
  return approvedTourScope(client, id);
}

export async function approvedTourScope(client: PoolClient, id: string) {
  const { rows: [approved] } = await client.query<{ id: string; revision: number; version: number }>(
    `SELECT a.id, a.revision, a.version
       FROM supplier_profile p
       JOIN organization o ON o.id = p.organization_id AND o.status = 'active'
       JOIN supplier_application a ON a.organization_id = p.organization_id
      WHERE p.organization_id = $1 AND p.verification_status = 'verified' AND p.eligibility_status = 'eligible'
        AND a.status = 'approved'
      FOR SHARE OF o, p, a`,
    [id],
  );
  if (!approved) return null;
  const application = await applicationRevision(client, approved.id, approved.revision);
  if (!application?.categories.includes(tourCategory)) return null;
  const tour = application.profiles?.find(({ category }) => category === tourCategory);
  const approvedDestinations = tour?.destinations ??
    (!application.profiles && application.categories.length === 1 ? application.destinations : []);
  return { application: approved, destinations: approvedDestinations.flatMap(destination => getDestination(destination) ?? []) };
}

export function readSupplierTourDrafts(headers: Headers, organization: unknown, edit: unknown, page: unknown) {
  return withActor(headers, async (client, actor) => {
    const id = organizationId(organization);
    const destinations = (await supplierTourAccess(client, actor, id))?.destinations ?? [];
    const publication = supplierTourPublicationEnabled();
    if (destinations.length === 0) return { destinations, drafts: [], selected: null, review: null, publication, page: 1, hasNext: false };
    const pageNumber = typeof page === "string" && /^[1-9]\d{0,3}$/.test(page) ? Number(page) : 1;
    const pageSize = 20;
    const { rows } = await client.query<{ id: string; title: string }>(
      `SELECT id, content->>'title' AS title FROM supplier_listing
        WHERE organization_id = $1 AND category_id = $2
        ORDER BY updated_at DESC, id LIMIT $3 OFFSET $4`,
      [id, tourCategory, pageSize + 1, (pageNumber - 1) * pageSize],
    );
    let selected: Draft | null = null;
    if (edit !== undefined) {
      const listingId = parse(uuid, edit, "This listing draft is unavailable.");
      const result = await client.query<Draft>(
        `SELECT id, version, content FROM supplier_listing WHERE organization_id = $1 AND category_id = $2 AND id = $3`,
        [id, tourCategory, listingId],
      );
      selected = result.rows[0] ?? null;
      if (!selected) throw new FoundationError("missing", "This listing draft is unavailable.");
    }
    const review = selected && publication ? (await client.query<{ state: TourReviewState; feedback: string; version: number; title: string }>(
      `SELECT state, feedback, version, content->>'title' AS title
       FROM supplier_tour_revision WHERE listing_id = $1 ORDER BY version DESC LIMIT 1`, [selected.id],
    )).rows[0] ?? null : null;
    return { destinations, drafts: rows.slice(0, pageSize), selected, review, publication, page: pageNumber, hasNext: rows.length > pageSize };
  });
}

export function saveSupplierTourDraft(headers: Headers, organization: unknown, listing: unknown, version: unknown, input: unknown) {
  return withActor(headers, async (client, actor) => {
    const id = organizationId(organization);
    const listingId = parse(uuid, listing);
    const expectedVersion = parse(z.number().int().min(0).max(2147483646), version);
    const destinations = (await supplierTourAccess(client, actor, id))?.destinations ?? [];
    if (!destinations.length) throw new FoundationError("forbidden", "This organization has no approved tour coverage.");
    const content = parse(supplierTourDraft, input, "Check the tour details and enter values within the stated limits.");
    if (!destinations.some(({ id }) => id === content.destination)) {
      throw new FoundationError("invalid", "Choose a destination within your approved service coverage.");
    }
    await limitAccountOperation(client, actor.id, "supplier_listing_draft_write", 20, "Too many changes. Try again in a minute.");
    const result = expectedVersion === 0
      ? await client.query(
        `INSERT INTO supplier_listing (id, organization_id, category_id, content) VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO NOTHING`,
        [listingId, id, tourCategory, content],
      )
      : await client.query(
        `UPDATE supplier_listing SET content = $4, version = version + 1, updated_at = clock_timestamp()
          WHERE id = $1 AND organization_id = $2 AND category_id = $3 AND version = $5`,
        [listingId, id, tourCategory, content, expectedVersion],
      );
    if (!result.rowCount) {
      const { rowCount } = await client.query(
        `SELECT 1 FROM supplier_listing WHERE id = $1 AND organization_id = $2 AND category_id = $3
          AND version = 1 AND content = $4::jsonb`,
        [listingId, id, tourCategory, content],
      );
      if (expectedVersion === 0 && rowCount) return listingId;
      throw new FoundationError("conflict", "This draft could not be saved. Reopen it to load the latest version.");
    }
    await audit(client, actor, { type: "supplier_listing", action: expectedVersion ? "draft_saved" : "draft_created",
      id: listingId, organizationId: id, metadata: { version: expectedVersion + 1 } });
    return listingId;
  });
}
