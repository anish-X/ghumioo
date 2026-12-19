import "server-only";
import { createHash } from "node:crypto";
import { cache } from "react";
import { connection } from "next/server";
import { z } from "zod";
import { categories, type CategoryId } from "@/config/categories";
import { destinations, getDestination, type Destination, type DestinationId } from "@/config/destinations";
import { supplierCatalogueIdentity, supplierPublicationSchema, tourCategory, type OtherSupplierCategory,
  type OtherSupplierContent } from "@/features/listings/supplier-listing";
import { supplierCatalogueToday, type SupplierTourContent } from "@/features/listings/supplier-tour";
import { database } from "@/server/database/connection";
import { supplierPublicationCategories } from "./supplier-drafts";

type PublishedBase = { id: string; slug: string; supplier: string; destination: Destination };
export type PublishedSupplierTour = PublishedBase & { category: typeof tourCategory; content: SupplierTourContent };
export type PublishedCategoryListing = PublishedBase & { category: OtherSupplierCategory; content: OtherSupplierContent };
export type PublishedSupplierListing = PublishedSupplierTour | PublishedCategoryListing;

export type PublicListingCriteria = {
  categories?: readonly CategoryId[];
  destination?: DestinationId;
  origin?: DestinationId;
  date?: string;
  words?: readonly string[];
  categoryMatches?: readonly CategoryId[];
  order?: "name" | "price-asc" | "price-desc" | "duration-asc";
  after?: string;
};

export type PublicListingPage = { listings: PublishedSupplierListing[]; next?: string; unavailable?: boolean; enabled?: boolean };
type SearchRow = { id: string; category: CategoryId; content: unknown; supplier: string; key: string; updated: string };
const empty: PublicListingPage = { listings: [] };
const pageSize = 24;
const numberKey = z.string().regex(/^-?\d{1,24}(\.\d{1,12})?$/u);
const cursorSchema = z.tuple([z.string().length(16), z.string().max(160), numberKey, z.uuid()]);
const labels = JSON.stringify(Object.fromEntries(destinations.map(({ id, label, region }) => [id, `${label} ${region}`])));
const categoryNames = JSON.stringify(Object.fromEntries(categories.map(({ id, name }) => [id, name])));

function decodeCursor(value: string | undefined, scope: string, nameOrder: boolean) {
  if (!value || !/^[A-Za-z0-9_-]{1,1200}$/u.test(value)) return;
  try {
    const cursor = cursorSchema.safeParse(JSON.parse(Buffer.from(value, "base64url").toString("utf8"))).data;
    if (cursor?.[0] === scope && (nameOrder || numberKey.safeParse(cursor[1]).success)) return cursor;
  } catch {
    // An invalid or out-of-scope cursor starts the current search at its first page.
  }
}

const numericField = (value: string) => `CASE WHEN jsonb_typeof(${value}) = 'number' THEN (${value})::numeric ELSE 0 END`;
const price = numericField("r.content->'priceNpr'");
const sortValues = {
  name: `lower(coalesce(r.content->>'title', '')) COLLATE "C"`,
  "price-asc": price,
  "price-desc": `-(${price})`,
  "duration-asc": numericField("coalesce(r.content->'durationMinutes', r.content #> '{details,duration}')"),
};

const readPublished = cache(async (raw: string, id?: string): Promise<PublicListingPage> => {
  // Closed production builds must still evaluate the publication gate at request time.
  await connection();
  const criteria: PublicListingCriteria = JSON.parse(raw);
  const enabled = supplierPublicationCategories().filter(category => !criteria.categories || criteria.categories.includes(category));
  if (!enabled.length) return empty;
  const filters = [enabled, criteria.destination ?? null, criteria.origin ?? null, criteria.date ?? null,
    criteria.words ?? [], criteria.categoryMatches ?? []];
  const scope = createHash("sha256").update(JSON.stringify([...filters, criteria.order])).digest("hex").slice(0, 16);
  const cursor = decodeCursor(criteria.after, scope, criteria.order === "name");
  const order = criteria.order ? sortValues[criteria.order] : "0::numeric";
  const cursorKey = criteria.order === "name" ? '$12::text COLLATE "C"' : "$12::numeric";
  try {
    const { rows } = await database().query<SearchRow>(
      `SELECT l.id, l.category_id AS category, r.content, p.business_name AS supplier,
              (${order})::text AS key, (-extract(epoch FROM l.updated_at))::text AS updated
         FROM supplier_tour_revision r
         JOIN supplier_listing l ON l.id = r.listing_id
         JOIN organization o ON o.id = l.organization_id AND o.type = 'supplier' AND o.status = 'active'
         JOIN supplier_profile p ON p.organization_id = o.id
           AND p.verification_status = 'verified' AND p.eligibility_status = 'eligible'
         JOIN supplier_application a ON a.id = r.application_id AND a.version = r.application_version
           AND a.organization_id = o.id AND a.status = 'approved'
         JOIN supplier_application_revision ar ON (ar.application_id, ar.revision) = (a.id, a.revision)
         JOIN supplier_application_scope s ON (s.application_id, s.revision, s.kind, s.value) =
           (a.id, a.revision, 'category', l.category_id)
         CROSS JOIN LATERAL (SELECT r.content->>'destination' AS destination,
           r.content #>> '{details,origin}' AS origin) AS service
        WHERE r.state = 'published' AND l.category_id = ANY($1::text[])
          AND ($2::text IS NULL OR service.destination = $2)
          AND ($3::text IS NULL OR coalesce(service.origin, service.destination) = $3)
          AND ($4::text IS NULL OR ($4 COLLATE "C" >= $7 AND r.content->'dates' ? $4))
          AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(
            CASE WHEN jsonb_typeof(r.content->'dates') = 'array' THEN r.content->'dates' ELSE '[]' END
          ) AS dates(value) WHERE dates.value COLLATE "C" >= $7)
          AND CASE WHEN ar.content->'profiles' IS NULL OR ar.content->'profiles' = 'null'::jsonb THEN
            (SELECT count(*) FROM supplier_application_scope legacy WHERE (legacy.application_id, legacy.revision, legacy.kind) =
              (a.id, a.revision, 'category')) = 1
            AND EXISTS (SELECT 1 FROM supplier_application_scope d WHERE (d.application_id, d.revision, d.kind, d.value) =
              (a.id, a.revision, 'destination', service.destination))
            AND (service.origin IS NULL OR EXISTS (SELECT 1 FROM supplier_application_scope d
              WHERE (d.application_id, d.revision, d.kind, d.value) = (a.id, a.revision, 'destination', service.origin)))
          ELSE EXISTS (SELECT 1 FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(ar.content->'profiles') = 'array' THEN ar.content->'profiles' ELSE '[]' END
          ) AS profiles(profile) WHERE profile->>'category' = l.category_id
            AND jsonb_typeof(profile->'destinations') = 'array'
            AND profile->'destinations' ? service.destination
            AND (service.origin IS NULL OR profile->'destinations' ? service.origin)) END
          AND (l.category_id = ANY($6::text[]) OR NOT EXISTS (SELECT 1 FROM unnest($5::text[]) AS terms(word)
            WHERE strpos(lower(concat_ws(' ', r.content->>'title', r.content->>'description', p.business_name,
              ($8::jsonb)->>service.destination, ($8::jsonb)->>service.origin, ($9::jsonb)->>l.category_id,
              r.content->'details')), terms.word) = 0))
          AND ($10::uuid IS NULL OR l.id = $10)
          AND ($11::uuid IS NULL OR (${order}, -extract(epoch FROM l.updated_at), l.id) > (${cursorKey}, $13::numeric, $11))
        ORDER BY ${order}, -extract(epoch FROM l.updated_at), l.id LIMIT $14`,
      [...filters, supplierCatalogueToday(), labels, categoryNames, id ?? null, cursor?.[3] ?? null,
        cursor?.[1] ?? null, cursor?.[2] ?? null, id ? 1 : pageSize + 1],
    );
    const listings = rows.slice(0, pageSize).flatMap((row): PublishedSupplierListing[] => {
      const parsed = supplierPublicationSchema(row.category).safeParse(row.content);
      if (!parsed.success) return [];
      const destination = getDestination(parsed.data.destination);
      if (!destination) return [];
      const base = { ...supplierCatalogueIdentity(row.category, row.id, parsed.data.title), supplier: row.supplier, destination };
      if (row.category === tourCategory && !("details" in parsed.data)) return [{ ...base, category: row.category, content: parsed.data }];
      if (row.category !== tourCategory && "details" in parsed.data) return [{ ...base, category: row.category, content: parsed.data }];
      return [];
    });
    const last = rows.length > pageSize ? rows[pageSize - 1] : undefined;
    const next = last && Buffer.from(JSON.stringify([scope, last.key, last.updated, last.id])).toString("base64url");
    return { listings, next, enabled: true };
  } catch {
    console.error("Published supplier listings could not be loaded.");
    return { ...empty, unavailable: true, enabled: true };
  }
});

export function readPublishedSupplierListings(criteria: PublicListingCriteria = {}) {
  return readPublished(JSON.stringify(criteria));
}

export async function findPublishedSupplierListing(publicId: string) {
  const parts = /^(supplier-tour|supplier-listing)-(.+)$/.exec(publicId);
  if (!parts || !z.uuid().safeParse(parts[2]).success) return;
  const { listings } = await readPublished(JSON.stringify(parts[1] === "supplier-tour" ? { categories: [tourCategory] } : {}), parts[2]);
  return listings.find(({ id }) => id === publicId);
}

export function isPublishedSupplierTour(listing: PublishedSupplierListing): listing is PublishedSupplierTour {
  return listing.category === tourCategory;
}
