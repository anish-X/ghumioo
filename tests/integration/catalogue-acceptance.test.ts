import { randomUUID } from "node:crypto";
import { copyFile, mkdir, rm } from "node:fs/promises";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { categories, type CategoryId } from "@/config/categories";
import { supplierCatalogueIdentity, supplierListingTemplates, tourCategory } from "@/features/listings/supplier-listing";
import { supplierCatalogueToday } from "@/features/listings/supplier-tour";
import { findPublishedSupplierListing, readPublishedSupplierListings } from "@/server/listings/public-supplier-listings";
import { readSupplierListingDrafts, saveSupplierListingDraft } from "@/server/listings/supplier-drafts";
import { readListingReviewQueue, reviewSupplierListing, submitSupplierListing } from "@/server/listings/supplier-listing-review";
import { startFoundation } from "../support/foundation";
import { approveFixtureSupplier, fixtureUserId } from "../support/opportunities";

vi.mock("next/server", async importOriginal => ({ ...await importOriginal<typeof import("next/server")>(), connection: async () => {} }));

let app: Awaited<ReturnType<typeof startFoundation>>;
type Identity = Awaited<ReturnType<typeof app.provision>>;
let operator: Identity;
const photo = "/images/supplier-tours/phase4f-fixture.webp";
const file = `public${photo}`;
const date = supplierCatalogueToday();
const future = new Date(Date.now() + 72 * 3_600_000).toISOString().slice(0, 10);
const completed = new Map<CategoryId, { id: string; publicId: string; title: string; path: string; organization: string; owner: Identity }>();
const isRide = (id: CategoryId) => id === "transport" || id === "bus-rentals";

beforeAll(async () => {
  vi.stubEnv("GHUMIOO_SUPPLIER_LISTINGS_ENABLED", "true");
  await mkdir("public/images/supplier-tours", { recursive: true });
  await copyFile("src/data/fixtures/listings/bhaktapur-pottery.webp", file);
  app = await startFoundation(3275, true);
  for (const [key, value] of Object.entries(app.env)) if (value) vi.stubEnv(key, value);
  operator = await app.provision();
  await app.admin.query('INSERT INTO platform_administrator (user_id) SELECT id FROM "user" WHERE email = $1', [operator.email]);
});
afterAll(async () => { await app?.close(); await rm(file, { force: true }); vi.unstubAllEnvs(); });

function listingInput(id: CategoryId, title: string, dates = [date, future]) {
  const basic = { title, destination: isRide(id) ? "kathmandu" : "pokhara",
    description: "Synthetic catalogue acceptance fixture.", priceNpr: "1500", dates, photos: [{ src: photo, alt: "Fixture photograph" }] };
  if (id === tourCategory) return { ...basic, durationMinutes: "120", maxGuests: "5", activity: "scenic",
    meetingPoint: "Public trail entrance", itinerary: "Guided walk", inclusions: "Local guide", exclusions: "Meals" };
  return { ...basic, details: Object.fromEntries(supplierListingTemplates[id].fields.map(field => [field.key,
    field.kind === "number" ? String(Math.max(field.min, 2)) : field.kind === "choice" ? Object.keys(field.options)[0]
      : field.kind === "time" ? field.key === "end" ? "13:00" : "10:00"
        : field.kind === "destination" ? "pokhara" : "Synthetic service detail",
  ])) };
}

async function publicBody(path: string) {
  const response = await fetch(app.baseURL + path);
  expect(response.status, path).toBe(200);
  return response.text();
}

test("publishes a moderated synthetic revision in each of the 14 canonical categories", async () => {
  const owners = await Promise.all([app.provision(), app.provision()]);
  const memberships = await Promise.all(owners.map(async (owner, index) => {
    const assigned = categories.slice(index * 7, (index + 1) * 7);
    const organization = await approveFixtureSupplier(app.admin, await fixtureUserId(app.admin, owner.email),
      `Synthetic catalogue supplier ${index + 1}`, assigned.map(({ id }) => ({
        category: id, destinations: isRide(id) ? ["pokhara", "kathmandu"] : ["pokhara"],
      })));
    return { owner, assigned, organization };
  }));
  for (const { owner, assigned, organization } of memberships) {
    const drafts = await readSupplierListingDrafts(owner.session, organization, undefined, undefined, undefined);
    expect(drafts.available).toEqual(assigned.map(({ id }) => id));
    for (const category of assigned) {
      const id = randomUUID();
      const title = `Catalogue fixture ${category.id}`;
      const identity = supplierCatalogueIdentity(category.id, id, title);
      const path = `/listings/${identity.id}/${identity.slug}`;
      const input = listingInput(category.id, title);
      await saveSupplierListingDraft(owner.session, organization, id, 0, category.id, input);
      expect(await findPublishedSupplierListing(identity.id), category.id).toBeUndefined();
      await submitSupplierListing(owner.session, organization, id, 1);
      expect(await findPublishedSupplierListing(identity.id), category.id).toBeUndefined();
      await expect(reviewSupplierListing(owner.session, id, 1, "published", "")).rejects.toMatchObject({ code: "forbidden" });
      await reviewSupplierListing(operator.session, id, 1, "published", "");
      const published = await findPublishedSupplierListing(identity.id);
      expect(published, category.id).toMatchObject({ category: category.id, destination: { id: input.destination }, content: { title } });
      const results = await readPublishedSupplierListings({ categories: [category.id], origin: "pokhara", date });
      expect(results.listings.map(listing => listing.id), category.id).toEqual([identity.id]);
      const wrong = await readPublishedSupplierListings({ categories: [category.id], origin: "bhaktapur" });
      expect(wrong.listings, category.id).toEqual([]);
      completed.set(category.id, { id, publicId: identity.id, title, path, organization, owner });
    }
  }
  expect(completed.size).toBe(14);
  for (const { id, route, searchRoute } of categories) {
    const item = completed.get(id)!;
    const location = isRide(id) ? "origin=pokhara&destination=kathmandu" : "destination=pokhara";
    const [landing, results, detail] = await Promise.all([publicBody(route), publicBody(`${searchRoute}?${location}`), publicBody(item.path)]);
    expect(landing, id).toContain(item.path);
    expect(results, id).toContain(item.path);
    expect(detail, id).toContain(item.title);
  }
  const dest = await publicBody("/destinations/pokhara");
  const global = await publicBody("/search?q=Catalogue%20fixture");
  for (const { path } of completed.values()) {
    expect(dest).toContain(path);
    expect(global).toContain(path);
  }
  expect(await publicBody("/destinations/kathmandu?q=Catalogue%20fixture")).not.toContain(completed.get("transport")!.path);
  const transport = completed.get("transport")!;
  const arrival = await readPublishedSupplierListings({ categories: ["transport"], destination: "kathmandu" });
  expect(arrival.listings.map(({ id }) => id)).toEqual([transport.publicId]);
  await expect(readSupplierListingDrafts(owners[0]!.session, transport.organization, undefined, undefined, "swimming-pools"))
    .rejects.toMatchObject({ code: "missing" });
  const other = completed.get("spa-wellness")!;
  await expect(submitSupplierListing(other.owner.session, transport.organization, transport.id, 1)).rejects.toBeDefined();
}, 90_000);

test("withdrawal, suspension, lost eligibility, version mismatch and expired snapshots disappear without deleting history", async () => {
  const ticket = completed.get("attraction-tickets")!;
  const stay = completed.get("hotels-stays")!;
  const ride = completed.get("transport")!;
  const unavailable = async (item: typeof ticket) => expect(await findPublishedSupplierListing(item.publicId)).toBeUndefined();
  await app.admin.query("UPDATE organization SET status='suspended' WHERE id=$1", [ride.organization]);
  await unavailable(ride);
  expect((await readListingReviewQueue(operator.session, ride.id, "transport")).selected?.eligible).toBe(false);
  expect((await fetch(app.baseURL + ride.path)).status).toBe(404);
  await app.admin.query("UPDATE organization SET status='active' WHERE id=$1", [ride.organization]);

  await app.admin.query("UPDATE supplier_profile SET eligibility_status='ineligible' WHERE organization_id=$1", [stay.organization]);
  await unavailable(stay);
  await app.admin.query("UPDATE supplier_profile SET eligibility_status='eligible' WHERE organization_id=$1", [stay.organization]);

  await app.admin.query("UPDATE supplier_tour_revision SET application_version=application_version+1 WHERE listing_id=$1", [stay.id]);
  await unavailable(stay);
  await app.admin.query("UPDATE supplier_tour_revision SET application_version=application_version-1 WHERE listing_id=$1", [stay.id]);

  // Age the immutable fixture through the database owner; application runtime grants cannot change this content.
  await app.admin.query(`UPDATE supplier_tour_revision SET content=jsonb_set(content,'{dates}',$2) WHERE listing_id=$1`,
    [stay.id, JSON.stringify(["2000-01-01", date])]);
  expect(await findPublishedSupplierListing(stay.publicId)).toBeDefined();
  expect((await readPublishedSupplierListings({ categories: ["hotels-stays"], date: "2000-01-01" })).listings).toEqual([]);
  expect((await readPublishedSupplierListings({ categories: ["hotels-stays"], date })).listings.map(({ id }) => id)).toEqual([stay.publicId]);

  await app.admin.query(`UPDATE supplier_tour_revision SET content=jsonb_set(content,'{dates}','["2000-01-01"]') WHERE listing_id=$1`, [stay.id]);
  await unavailable(stay);
  expect((await readListingReviewQueue(operator.session, stay.id, "hotels-stays")).selected?.eligible).toBe(false);
  expect((await readSupplierListingDrafts(stay.owner.session, stay.organization, stay.id, undefined, "hotels-stays")).review?.visible).toBe(false);
  expect(await publicBody("/destinations/pokhara")).not.toContain(stay.path);
  expect(await publicBody("/categories/hotels-stays")).not.toContain(stay.path);
  expect(await publicBody("/search?q=Catalogue%20fixture")).not.toContain(stay.path);
  expect((await fetch(app.baseURL + stay.path)).status).toBe(404);

  await reviewSupplierListing(operator.session, ticket.id, 1, "withdrawn", "Synthetic withdrawal");
  await unavailable(ticket);
  const history = await readListingReviewQueue(operator.session, ticket.id, "attraction-tickets", true);
  expect(history.selected).toMatchObject({ id: ticket.id, state: "withdrawn", version: 1 });
  expect((await app.admin.query("SELECT state FROM supplier_tour_revision WHERE listing_id=$1", [ticket.id])).rows).toEqual([{ state: "withdrawn" }]);
  expect((await app.admin.query("SELECT action FROM audit_event WHERE resource_type='supplier_listing' AND resource_id=$1 ORDER BY id", [ticket.id])).rows)
    .toEqual(["draft_created", "submitted", "published", "withdrawn"].map(action => ({ action: `supplier_listing.${action}` })));
});

test("bounds and continues supplier search with stable ties and exact scope", async () => {
  const base = completed.get("spa-wellness")!;
  // Populate a bounded local workload with equal prices and timestamps to exercise the unique tiebreaker.
  await app.admin.query(`WITH seed AS (
    SELECT gen_random_uuid() AS id, l.organization_id, l.category_id, r.application_id, r.application_version,
      jsonb_set(r.content,'{title}',to_jsonb('Pagination test ' || n),false) AS content
    FROM supplier_listing l JOIN supplier_tour_revision r ON r.listing_id=l.id CROSS JOIN generate_series(1,31) n WHERE l.id=$1
  ), drafts AS (
    INSERT INTO supplier_listing (id,organization_id,category_id,content,updated_at)
    SELECT id,organization_id,category_id,content, '2000-01-01T00:00:00Z' FROM seed RETURNING id
  ) INSERT INTO supplier_tour_revision (listing_id,version,application_id,application_version,content,state)
    SELECT id,1,application_id,application_version,content,'published' FROM seed JOIN drafts USING(id)`, [base.id]);
  const criteria = { categories: ["spa-wellness"], words: ["pagination", "test"], origin: "pokhara", order: "price-asc" } as const;
  const first = await readPublishedSupplierListings(criteria);
  expect(first.listings).toHaveLength(24);
  expect(first.next).toBeDefined();
  const second = await readPublishedSupplierListings({ ...criteria, after: first.next });
  expect(second.listings).toHaveLength(7);
  expect(second.next).toBeUndefined();
  const ids = [...first.listings, ...second.listings].map(({ id }) => id);
  expect(ids).toEqual([...ids].sort());
  expect(new Set(ids).size).toBe(31);
  expect(await findPublishedSupplierListing(ids.at(-1)!)).toBeDefined();
  const wrongLocation = await readPublishedSupplierListings({ ...criteria, origin: "kathmandu", after: first.next });
  expect(wrongLocation.listings).toEqual([]);
  const byName = { ...criteria, order: "name" } as const;
  const firstByName = await readPublishedSupplierListings(byName);
  const secondByName = await readPublishedSupplierListings({ ...byName, after: firstByName.next });
  const titles = [...firstByName.listings, ...secondByName.listings].map(({ content }) => content.title);
  expect(titles).toHaveLength(31);
  expect(titles).toEqual([...titles].sort());
  const global = await publicBody("/search?q=Pagination%20test&kind=wellness");
  expect(global).toContain("More supplier listings");
  vi.stubEnv("GHUMIOO_SUPPLIER_LISTINGS_ENABLED", "false");
  expect((await readPublishedSupplierListings(criteria)).listings).toEqual([]);
  vi.stubEnv("GHUMIOO_SUPPLIER_LISTINGS_ENABLED", "true");
});
