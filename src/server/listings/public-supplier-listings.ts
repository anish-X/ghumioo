import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { z } from "zod";
import type { CategoryId } from "@/config/categories";
import { getDestination, type Destination } from "@/config/destinations";
import { supplierCatalogueIdentity, supplierPublicationSchema, tourCategory, type OtherSupplierCategory,
  type OtherSupplierContent } from "@/features/listings/supplier-listing";
import type { SupplierTourContent } from "@/features/listings/supplier-tour";
import { database } from "@/server/database/connection";
import { supplierPublicationCategories } from "./supplier-drafts";

type PublishedBase = { id: string; slug: string; supplier: string; destination: Destination };
export type PublishedSupplierTour = PublishedBase & { category: typeof tourCategory; content: SupplierTourContent };
export type PublishedCategoryListing = PublishedBase & { category: OtherSupplierCategory; content: OtherSupplierContent };
export type PublishedSupplierListing = PublishedSupplierTour | PublishedCategoryListing;

const readPublished = cache(async (category?: CategoryId, id?: string): Promise<PublishedSupplierListing[]> => {
  // Catalogue pages must evaluate the publication policy on each request, even after a closed build.
  await connection();
  const enabled = supplierPublicationCategories().filter(candidate => !category || category === candidate);
  if (!enabled.length) return [];
  try {
    const { rows } = await database().query<{ id: string; category: CategoryId; content: unknown; supplier: string }>(
      `SELECT l.id, l.category_id AS category, r.content, p.business_name AS supplier
         FROM supplier_tour_revision r
         JOIN supplier_listing l ON l.id = r.listing_id
         JOIN organization o ON o.id = l.organization_id AND o.status = 'active'
         JOIN supplier_profile p ON p.organization_id = o.id
           AND p.verification_status = 'verified' AND p.eligibility_status = 'eligible'
         JOIN supplier_application a ON a.id = r.application_id AND a.version = r.application_version
           AND a.organization_id = o.id AND a.status = 'approved'
        WHERE r.state = 'published' AND l.category_id = ANY($1::text[]) AND ($2::uuid IS NULL OR l.id = $2)
        ORDER BY l.updated_at DESC, l.id`, [enabled, id ?? null],
    );
    const listings: PublishedSupplierListing[] = [];
    for (const row of rows) {
      const parsed = supplierPublicationSchema(row.category).safeParse(row.content);
      if (!parsed.success) continue;
      const destination = getDestination(parsed.data.destination);
      if (!destination) continue;
      const identity = supplierCatalogueIdentity(row.category, row.id, parsed.data.title);
      const base = { ...identity, supplier: row.supplier, destination };
      if (row.category === tourCategory && !("details" in parsed.data)) {
        listings.push({ ...base, category: row.category, content: parsed.data });
      } else if (row.category !== tourCategory && "details" in parsed.data) {
        listings.push({ ...base, category: row.category, content: parsed.data });
      }
    }
    return listings;
  } catch {
    console.error("Published supplier listings could not be loaded.");
    return [];
  }
});

export function readPublishedSupplierListings(category?: CategoryId) {
  return readPublished(category);
}

export async function findPublishedSupplierListing(publicId: string) {
  const parts = /^(supplier-tour|supplier-listing)-(.+)$/.exec(publicId);
  if (!parts || !z.uuid().safeParse(parts[2]).success) return;
  const rows = await readPublished(parts[1] === "supplier-tour" ? tourCategory : undefined, parts[2]);
  return rows.find(({ id }) => id === publicId);
}

export function isPublishedSupplierTour(listing: PublishedSupplierListing): listing is PublishedSupplierTour {
  return listing.category === tourCategory;
}
