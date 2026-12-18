import { describe, expect, it } from "vitest";
import { categories } from "@/config/categories";
import { getDestination } from "@/config/destinations";
import {
  otherSupplierDraft, otherSupplierPublication, supplierListingTemplates, tourCategory, type OtherSupplierCategory,
} from "@/features/listings/supplier-listing";
import { findCategorySupplierListings } from "@/features/listings/supplier-listing-search";
import type { PublishedCategoryListing } from "@/server/listings/public-supplier-listings";

const shared = {
  title: "Sample for validation", destination: "pokhara", description: "Synthetic service used by the test.",
  priceNpr: "1500", dates: ["2099-05-02", "2099-05-03"],
  photos: [{ src: "/images/supplier-listings/example.webp", alt: "Fixture photo" }],
};

function draftDetails(category: OtherSupplierCategory) {
  return Object.fromEntries(supplierListingTemplates[category].fields.map(field => [field.key,
    field.kind === "number" ? String(field.min) : field.kind === "choice" ? Object.keys(field.options)[0]
      : field.kind === "time" ? field.key === "end" ? "13:00" : "10:00"
        : field.kind === "destination" ? "kathmandu" : "Service detail",
  ]));
}

describe("supplier listing categories", () => {
  it("covers every non-Tour category", () => {
    expect(Object.keys(supplierListingTemplates).sort()).toEqual(categories.map(({ id }) => id).filter(id => id !== tourCategory).sort());
  });

  it.each(Object.keys(supplierListingTemplates) as OtherSupplierCategory[])("validates a %s draft and published snapshot", category => {
    const draft = otherSupplierDraft(category);
    const publish = otherSupplierPublication(category);
    const partial = draft.parse({ title: shared.title, destination: shared.destination, details: {} });
    expect(publish.safeParse(partial).success).toBe(false);
    const details = draftDetails(category);
    const full = draft.parse({ ...shared, details });
    expect(publish.safeParse(full).success).toBe(true);
    expect(draft.safeParse({ ...shared, details: { ...details, unapprovedField: "unexpected" } }).success).toBe(false);
    const field = supplierListingTemplates[category].fields[0]!.key;
    const missing = { ...full.details };
    delete missing[field];
    expect(publish.safeParse({ ...full, details: missing }).success).toBe(false);
    expect(publish.safeParse({ ...full, priceNpr: -1 }).success).toBe(false);
    expect(publish.safeParse({ ...full, dates: ["2099-02-30"] }).success).toBe(false);
    expect(publish.safeParse({ ...full, photos: [{ src: "https://external.test/unreviewed.webp", alt: "Fixture" }] }).success).toBe(false);
  });

  it("rejects reversed pool sessions and identical transport endpoints", () => {
    const pool = otherSupplierDraft("swimming-pools").parse({ ...shared, details: { ...draftDetails("swimming-pools"), end: "09:00" } });
    const ride = otherSupplierDraft("transport").parse({ ...shared, details: { ...draftDetails("transport"), origin: "pokhara" } });
    expect(otherSupplierPublication("swimming-pools").safeParse(pool).success).toBe(false);
    expect(otherSupplierPublication("transport").safeParse(ride).success).toBe(false);
  });

  it("matches only supported stay dates, room capacity and filters", () => {
    const category = "hotels-stays";
    const content = otherSupplierPublication(category).parse(otherSupplierDraft(category).parse({
      ...shared, details: { ...draftDetails(category), occupancy: "2" },
    }));
    const listing: PublishedCategoryListing = {
      id: "stay", slug: "stay", supplier: "Fixture", category, destination: getDestination("pokhara")!, content,
    };
    const search = { destination: "pokhara", fromDate: "2099-05-02", toDate: "2099-05-04", adults: "2" };
    expect(findCategorySupplierListings([listing], search)).toEqual([listing]);
    const singleRoom = { ...listing, content: { ...content, details: { ...content.details, occupancy: 1 } } };
    expect(findCategorySupplierListings([singleRoom], { destination: "pokhara" })).toEqual([]);
    expect(findCategorySupplierListings([singleRoom], { destination: "pokhara", adults: "1" })).toEqual([singleRoom]);
    expect(findCategorySupplierListings([listing], { ...search, toDate: "2099-05-05" })).toEqual([]);
    expect(findCategorySupplierListings([listing], { ...search, adults: "3" })).toEqual([]);
    expect(findCategorySupplierListings([listing], { ...search, filter: "guesthouse" })).toEqual([]);
  });
});
