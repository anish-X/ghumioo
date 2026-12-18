import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { z } from "zod";
import { getDestination, type Destination } from "@/config/destinations";
import { supplierTourContent, supplierTourId, supplierTourSlug, type SupplierTourContent } from "@/features/listings/supplier-tour";
import { database } from "@/server/database/connection";
import { supplierTourPublicationEnabled, tourCategory } from "./supplier-drafts";

export type PublishedSupplierTour = {
  id: string; slug: string; supplier: string; destination: Destination; content: SupplierTourContent;
};

export const readPublishedSupplierTours = cache(async (id?: string): Promise<PublishedSupplierTour[]> => {
  const rawId = id?.startsWith("supplier-tour-") ? id.slice("supplier-tour-".length) : undefined;
  if (id !== undefined && !z.uuid().safeParse(rawId).success) return [];
  if (!supplierTourPublicationEnabled()) return [];
  await connection();
  try {
    const { rows } = await database().query<{ id: string; content: unknown; supplier: string }>(
      `SELECT l.id, r.content, p.business_name AS supplier
         FROM supplier_tour_revision r
         JOIN supplier_listing l ON l.id = r.listing_id
         JOIN organization o ON o.id = l.organization_id AND o.status = 'active'
         JOIN supplier_profile p ON p.organization_id = o.id
           AND p.verification_status = 'verified' AND p.eligibility_status = 'eligible'
         JOIN supplier_application a ON a.id = r.application_id AND a.version = r.application_version
           AND a.organization_id = o.id AND a.status = 'approved'
        WHERE r.state = 'published' AND l.category_id = $1 AND ($2::uuid IS NULL OR l.id = $2)
        ORDER BY l.updated_at DESC, l.id LIMIT 100`, [tourCategory, rawId ?? null],
    );
    return rows.flatMap(row => {
      const parsed = supplierTourContent.safeParse(row.content);
      if (!parsed.success) return [];
      const destination = getDestination(parsed.data.destination);
      return destination ? [{ id: supplierTourId(row.id), slug: supplierTourSlug(parsed.data.title),
        supplier: row.supplier, destination, content: parsed.data }] : [];
    });
  } catch {
    console.error("Published supplier tours could not be loaded.");
    return [];
  }
});
