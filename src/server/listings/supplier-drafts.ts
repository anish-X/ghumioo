import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { categories, type CategoryId } from "@/config/categories";
import { getDestination } from "@/config/destinations";
import { supplierCategoryId, supplierDraftSchema, supplierPublicationSchema, tourCategory } from "@/features/listings/supplier-listing";
import { upcomingTourDates } from "@/features/listings/supplier-tour";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import { FoundationError, withActor, type Actor } from "@/server/auth/authorization";
import { audit } from "@/server/database/audit";
import { foundationConfig } from "@/server/database/environment";
import { organizationContext, organizationId, parse } from "@/server/organizations/policy";
import { applicationRevision } from "@/server/supplier-onboarding/applications";

const uuid = z.uuid();
const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);
type Draft = { id: string; category: CategoryId; version: number; content: z.output<ReturnType<typeof supplierDraftSchema>> };
export type ListingReviewState = "submitted" | "published" | "returned" | "withdrawn";

function localListingEnvironment(settings: ReturnType<typeof foundationConfig>) {
  return Boolean(settings?.local && !settings.vercel && loopback.has(settings.database.hostname));
}

export function supplierPublicationCategories(): CategoryId[] {
  const all = process.env.GHUMIOO_SUPPLIER_LISTINGS_ENABLED === "true";
  const tours = process.env.GHUMIOO_SUPPLIER_TOURS_ENABLED === "true";
  if (!all && !tours) return [];
  const settings = foundationConfig();
  const production = settings?.vercel && !settings.staging && process.env.VERCEL_TARGET_ENV === "production" &&
    settings.origin.origin === "https://ghumioo.com";
  if (!production && !localListingEnvironment(settings)) return [];
  return all ? categories.map(({ id }) => id) : [tourCategory];
}

function draftCategories(): CategoryId[] {
  const enabled = supplierPublicationCategories();
  return localListingEnvironment(foundationConfig()) && !enabled.includes(tourCategory) ? [...enabled, tourCategory] : enabled;
}

export function supplierListingDraftsEnabled(approved: readonly string[]) {
  return draftCategories().some(category => approved.includes(category));
}

export async function approvedListingScope(client: PoolClient, id: string) {
  const { rows: [approved] } = await client.query<{ id: string; revision: number; version: number }>(
    `SELECT a.id, a.revision, a.version
       FROM supplier_profile p
       JOIN organization o ON o.id = p.organization_id AND o.status = 'active'
       JOIN supplier_application a ON a.organization_id = p.organization_id
      WHERE p.organization_id = $1 AND p.verification_status = 'verified' AND p.eligibility_status = 'eligible'
        AND a.status = 'approved'
      FOR SHARE OF o, p, a`, [id],
  );
  if (!approved) return null;
  const application = await applicationRevision(client, approved.id, approved.revision);
  if (!application) return null;
  const coverage = new Map<CategoryId, NonNullable<ReturnType<typeof getDestination>>[]>();
  for (const category of application.categories) {
    const profile = application.profiles?.find(item => item.category === category);
    const destinations = profile?.destinations ??
      (!application.profiles && application.categories.length === 1 ? application.destinations : []);
    coverage.set(category, destinations.flatMap(destination => getDestination(destination) ?? []));
  }
  return { application: approved, coverage };
}

export async function supplierListingAccess(client: PoolClient, actor: Actor, id: string) {
  if (!draftCategories().length) throw new FoundationError("missing", "Listing drafts are unavailable.");
  const { org, role } = await organizationContext(client, actor, id, "read");
  if (org.type !== "supplier" || role === "member") throw new FoundationError("missing", "Listing drafts are unavailable.");
  return approvedListingScope(client, id);
}

export function readSupplierListingDrafts(headers: Headers, organization: unknown, edit: unknown, page: unknown, requested: unknown) {
  return withActor(headers, async (client, actor) => {
    const id = organizationId(organization);
    const scope = await supplierListingAccess(client, actor, id);
    const available = draftCategories().filter(category => scope?.coverage.get(category)?.length);
    const requestedCategory = requested === undefined ? undefined : parse(supplierCategoryId, requested);
    if (requestedCategory && !available.includes(requestedCategory)) {
      throw new FoundationError("missing", "This listing category is unavailable.");
    }
    let selected: Draft | null = null;
    if (edit !== undefined) {
      const listingId = parse(uuid, edit, "This listing draft is unavailable.");
      selected = (await client.query<Draft>(
        `SELECT id, category_id AS category, version, content FROM supplier_listing WHERE organization_id = $1 AND id = $2`,
        [id, listingId],
      )).rows[0] ?? null;
      if (!selected || !available.includes(selected.category) || requestedCategory && requestedCategory !== selected.category) {
        throw new FoundationError("missing", "This listing draft is unavailable.");
      }
    }
    const category = selected?.category ?? requestedCategory ?? (available.includes(tourCategory) ? tourCategory : available[0]);
    const destinations = category ? scope?.coverage.get(category) ?? [] : [];
    const publication = category !== undefined && supplierPublicationCategories().includes(category);
    if (!category) return { available, category, destinations, drafts: [], selected, review: null, publication, page: 1, hasNext: false };
    const pageNumber = typeof page === "string" && /^[1-9]\d{0,3}$/.test(page) ? Number(page) : 1;
    const pageSize = 20;
    const { rows } = await client.query<{ id: string; title: string }>(
      `SELECT id, content->>'title' AS title FROM supplier_listing
        WHERE organization_id = $1 AND category_id = $2
        ORDER BY updated_at DESC, id LIMIT $3 OFFSET $4`,
      [id, category, pageSize + 1, (pageNumber - 1) * pageSize],
    );
    const review = selected && publication ? (await client.query<{
      state: ListingReviewState; feedback: string; version: number; title: string; content: unknown; scope_current: boolean;
    }>(`SELECT state, feedback, version, content->>'title' AS title, content,
         application_id = $2 AND application_version = $3 AS scope_current
       FROM supplier_tour_revision WHERE listing_id = $1 ORDER BY version DESC LIMIT 1`,
    [selected.id, scope?.application.id, scope?.application.version])).rows[0] : undefined;
    const published = review?.state === "published" && review.scope_current
      ? supplierPublicationSchema(category).safeParse(review.content).data : undefined;
    return { available, category, destinations, drafts: rows.slice(0, pageSize), selected, publication,
      review: review && { state: review.state, feedback: review.feedback, version: review.version, title: review.title,
        visible: Boolean(published && withinListingCoverage(destinations, published) && upcomingTourDates(published.dates).length) },
      page: pageNumber, hasNext: rows.length > pageSize };
  });
}

export function readSupplierTourDrafts(headers: Headers, organization: unknown, edit: unknown, page: unknown) {
  return readSupplierListingDrafts(headers, organization, edit, page, tourCategory);
}

export function withinListingCoverage(
  destinations: readonly { id: string }[] | undefined,
  content: z.output<ReturnType<typeof supplierDraftSchema>>,
) {
  const permitted = (value: string) => destinations?.some(({ id }) => id === value);
  const origin = "details" in content ? content.details.origin : undefined;
  return Boolean(permitted(content.destination) && (typeof origin !== "string" || permitted(origin)));
}

export function saveSupplierListingDraft(headers: Headers, organization: unknown, listing: unknown, version: unknown, requested: unknown, input: unknown) {
  return withActor(headers, async (client, actor) => {
    const id = organizationId(organization);
    const listingId = parse(uuid, listing);
    const category = parse(supplierCategoryId, requested);
    const expectedVersion = parse(z.number().int().min(0).max(2147483646), version);
    const scope = await supplierListingAccess(client, actor, id);
    const destinations = scope?.coverage.get(category);
    if (!draftCategories().includes(category) || !destinations?.length) {
      throw new FoundationError("forbidden", "This organization has no approved coverage for the listing category.");
    }
    const parsed = supplierDraftSchema(category).safeParse(input);
    if (!parsed.success) throw new FoundationError("invalid", "Check the listing details and enter values within the stated limits.");
    const content = parsed.data;
    // Leave room for PostgreSQL’s JSONB separator whitespace.
    if (category !== tourCategory && Buffer.byteLength(JSON.stringify(content), "utf8") > 23_500) {
      throw new FoundationError("invalid", "Shorten the listing description and service notes before saving.");
    }
    if (!withinListingCoverage(destinations, content)) {
      throw new FoundationError("invalid", "Choose a destination within your approved service coverage.");
    }
    await limitAccountOperation(client, actor.id, "supplier_listing_draft_write", 20, "Too many changes. Try again in a minute.");
    const result = expectedVersion === 0
      ? await client.query(
        `INSERT INTO supplier_listing (id, organization_id, category_id, content) VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO NOTHING`, [listingId, id, category, content],
      )
      : await client.query(
        `UPDATE supplier_listing SET content = $4, version = version + 1, updated_at = clock_timestamp()
          WHERE id = $1 AND organization_id = $2 AND category_id = $3 AND version = $5`,
        [listingId, id, category, content, expectedVersion],
      );
    if (!result.rowCount) {
      const { rowCount } = await client.query(
        `SELECT 1 FROM supplier_listing WHERE id = $1 AND organization_id = $2 AND category_id = $3
          AND version = 1 AND content = $4::jsonb`, [listingId, id, category, content],
      );
      if (expectedVersion === 0 && rowCount) return listingId;
      throw new FoundationError("conflict", "This draft could not be saved. Reopen it to load the latest version.");
    }
    await audit(client, actor, { type: "supplier_listing", action: expectedVersion ? "draft_saved" : "draft_created",
      id: listingId, organizationId: id, metadata: { version: expectedVersion + 1 } });
    return listingId;
  });
}

export function saveSupplierTourDraft(headers: Headers, organization: unknown, listing: unknown, version: unknown, input: unknown) {
  return saveSupplierListingDraft(headers, organization, listing, version, tourCategory, input);
}
