import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, expect, test, vi } from "vitest";
import { blankDraft, blankService } from "@/features/travel-requests/draft";
import * as environment from "@/server/database/environment";
import { safeReturnPath } from "@/server/auth/return-path";
import { createTravelRequest, listTravelRequests, readLatestTravelDraft, readTravelRequest, saveTravelRequest, transitionTravelRequest } from "@/server/travel-requests/requests";
import { startFoundation } from "../support/foundation";

let app: Awaited<ReturnType<typeof startFoundation>>;

beforeAll(async () => {
  app = await startFoundation(3103, true, true);
  for (const [key, value] of Object.entries(app.env)) if (value) vi.stubEnv(key, value);
});

afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});

function readyDraft() {
  return {
    ...blankDraft(), destination: { known: "pokhara", custom: "" }, startingLocation: { known: "kathmandu", custom: "" },
    duration: 3, services: [blankService("hotels-stays")], budgetMinor: 2_300_050,
  };
}

test("idempotent creation, private reads and writes, validated source and durable recovery", async () => {
  const owner = await app.provision();
  const other = await app.provision(undefined, "Another account");
  await app.admin.query('INSERT INTO platform_administrator (user_id) SELECT id FROM "user" WHERE email = $1', [other.email]);
  const creation = randomUUID();
  const query = {
    source: "bus-rentals", origin: "kathmandu", destination: "pokhara", passengers: "36", fromDate: "2090-02-12",
    fromTime: "09:30", bags: "9", vehicle: "coach", itinerary: "multiple-stops", listing: "forged", notes: "forged private note",
  };
  const [id, duplicate] = await Promise.all([createTravelRequest(owner.session, creation, query), createTravelRequest(owner.session, creation, query)]);
  expect(id).toBe(duplicate);
  expect(await listTravelRequests(owner.session)).toHaveLength(1);
  expect(await listTravelRequests(other.session)).toHaveLength(0);
  expect(await readLatestTravelDraft(owner.session)).toMatchObject({ id, destination: { known: "pokhara" } });
  expect(await readLatestTravelDraft(other.session)).toBeUndefined();
  const original = await readTravelRequest(owner.session, id);
  expect(original).toMatchObject({ source: "bus-rentals", sourceListingId: null, draft: {
    adults: 36, departure: "2090-02-12", departureTime: "09:30", luggage: 9, routeType: "multiple-stops", notes: "",
  } });
  expect(safeReturnPath("/account/travel-requests/new?plan=1&destination=pokhara&budget=250001.99&notes=hidden&email=spoof"))
    .toBe("/account/travel-requests/new?plan=1&destination=pokhara&budget=250001.99");
  expect(safeReturnPath("/account/travel-requests/new?plan=1&destination=pokhara&destination=mustang"))
    .toBe("/account/travel-requests/new?plan=1");

  const plan = { ...readyDraft(), notes: "Private itinerary instructions", step: 3, stops: [
    { location: { known: "", custom: "Quiet roadside lookout" }, day: 2, details: "Call on arrival" },
    { location: { known: "bandipur", custom: "" }, day: 3, details: "" },
  ] };
  await expect(saveTravelRequest(owner.session, id, plan, 1)).resolves.toMatchObject({ revision: 2 });
  await expect(readTravelRequest(other.session, id)).rejects.toMatchObject({ code: "missing" });
  await expect(saveTravelRequest(other.session, id, plan, 2)).rejects.toMatchObject({ code: "missing" });
  await expect(transitionTravelRequest(other.session, id, "cancel", 2)).rejects.toMatchObject({ code: "missing" });
  const browserRead = await fetch(`${app.baseURL}/account/travel-requests/${id}`, { headers: owner.session });
  expect(browserRead.status).toBe(200);
  expect(browserRead.headers.get("cache-control")).toContain("no-store");
  await app.restart();
  expect((await readTravelRequest(owner.session, id)).draft).toMatchObject(plan);
  const outsiderRead = await fetch(`${app.baseURL}/account/travel-requests/${id}`, { headers: other.session });
  expect(outsiderRead.status).toBe(404);
  expect(await outsiderRead.text()).not.toContain(plan.notes);

  await app.authPost("sign-out", {}, owner.ip, owner.session);
  await expect(readTravelRequest(owner.session, id)).rejects.toMatchObject({ code: "unauthenticated" });
  await expect(saveTravelRequest(owner.session, id, plan, 2)).rejects.toMatchObject({ code: "unauthenticated" });
});

test("rejects malformed requests and prevents stale concurrent edits", async () => {
  const { session } = await app.provision();
  const id = await createTravelRequest(session, randomUUID(), {});
  const plan = readyDraft();
  for (const invalid of [
    { ...plan, ownerId: "somebody-else" },
    { ...plan, budgetMinor: -500 },
    { ...plan, budgetMinor: 100_000_000_001 },
    { ...plan, budgetMinor: 2500.5 },
    { ...plan, dateMode: "exact", departure: "2090-02-12", returnDate: "2090-02-10" },
    { ...plan, dateMode: "exact", departure: "2090-02-30" },
    { ...plan, destination: { known: "unknown-id", custom: "" } },
    { ...plan, services: [{ ...blankService("transport"), category: "invalid" }] },
    { ...plan, services: [blankService("transport"), blankService("transport")] },
  ]) await expect(saveTravelRequest(session, id, invalid, 1)).rejects.toMatchObject({ code: "invalid" });
  const results = await Promise.allSettled([
    saveTravelRequest(session, id, { ...plan, notes: "First editor" }, 1),
    saveTravelRequest(session, id, { ...plan, notes: "Second editor" }, 1),
  ]);
  expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  expect(results.find(({ status }) => status === "rejected")).toMatchObject({ reason: { code: "conflict" } });
  expect((await readTravelRequest(session, id)).revision).toBe(2);
});

test("gates submission, rolls back an audit failure, and transitions once across retries", async () => {
  const { session } = await app.provision();
  const id = await createTravelRequest(session, randomUUID(), {});
  await expect(transitionTravelRequest(session, id, "submit", 1)).rejects.toMatchObject({ code: "invalid" });
  await saveTravelRequest(session, id, readyDraft(), 1);
  vi.stubEnv("TRAVEL_REQUEST_SUBMISSION_ENABLED", "false");
  await expect(transitionTravelRequest(session, id, "submit", 2)).rejects.toMatchObject({ code: "forbidden" });
  vi.stubEnv("TRAVEL_REQUEST_SUBMISSION_ENABLED", "true");
  await expect(transitionTravelRequest(session, id, "submit", 1)).rejects.toMatchObject({ code: "conflict" });

  // A constraint on this test request alone simulates an audit write failure.
  await app.admin.query(`ALTER TABLE audit_event ADD CONSTRAINT bidding_test_reject_event CHECK (resource_id <> '${id}') NOT VALID`);
  try {
    await expect(transitionTravelRequest(session, id, "submit", 2)).rejects.toMatchObject({ code: "23514" });
    expect((await readTravelRequest(session, id)).status).toBe("draft");
  } finally {
    await app.admin.query("ALTER TABLE audit_event DROP CONSTRAINT bidding_test_reject_event");
  }

  expect(await Promise.all([
    transitionTravelRequest(session, id, "submit", 2), transitionTravelRequest(session, id, "submit", 2),
  ])).toEqual([id, id]);
  expect((await readTravelRequest(session, id)).status).toBe("submitted");
  await expect(saveTravelRequest(session, id, readyDraft(), 2)).rejects.toMatchObject({ code: "conflict" });
  await transitionTravelRequest(session, id, "cancel", 2);
  await transitionTravelRequest(session, id, "cancel", 2);
  expect((await readTravelRequest(session, id)).status).toBe("cancelled");
  await expect(transitionTravelRequest(session, id, "submit", 2)).rejects.toMatchObject({ code: "conflict" });
  const events = await app.admin.query("SELECT action, metadata FROM audit_event WHERE resource_id = $1 ORDER BY id", [id]);
  expect(events.rows).toEqual([
    { action: "travel_request.submitted", metadata: { from: "draft", to: "submitted", revision: 2 } },
    { action: "travel_request.cancelled", metadata: { from: "submitted", to: "cancelled", revision: 2 } },
  ]);
});

test("bounds repeated draft creation and submission per customer", async () => {
  const { session } = await app.provision();
  const ids = [];
  for (let index = 0; index < 6; index++) ids.push(await createTravelRequest(session, randomUUID(), {}));
  await expect(createTravelRequest(session, randomUUID(), {})).rejects.toMatchObject({ code: "limited" });
  for (const id of ids.slice(0, 5)) await saveTravelRequest(session, id, readyDraft(), 1);
  for (const id of ids.slice(0, 4)) await transitionTravelRequest(session, id, "submit", 2);
  await expect(transitionTravelRequest(session, ids[4]!, "submit", 2)).rejects.toMatchObject({ code: "limited" });
  // A submitted request can be newer than the last draft and must not replace it on the account overview.
  expect(await readLatestTravelDraft(session)).toMatchObject({ id: ids[4] });
});

test("non-fixture intake keeps Tour and package selections as drafts", async () => {
  const { session } = await app.provision();
  const independentlyRoutable = await createTravelRequest(session, randomUUID(), {});
  await saveTravelRequest(session, independentlyRoutable, { ...readyDraft(), services: [blankService("hotels-stays"), blankService("transport")] }, 1);
  const selections = [
    ["hotels-stays", "bus-rentals", "tours-experiences"],
    ["bus-rentals", "tours-experiences"],
    ["tours-experiences"],
  ] as const;
  const drafts = await Promise.all(selections.map(async categories => {
    const id = await createTravelRequest(session, randomUUID(), {});
    await saveTravelRequest(session, id, { ...readyDraft(), services: categories.map(blankService) }, 1);
    return id;
  }));

  // Exercise the hosted policy branch while keeping all infrastructure local.
  const settings = environment.foundationConfig()!;
  const configured = vi.spyOn(environment, "foundationConfig").mockReturnValue({ ...settings, local: false });
  try {
    await expect(transitionTravelRequest(session, independentlyRoutable, "submit", 2)).resolves.toBe(independentlyRoutable);
    for (const id of drafts) {
      await expect(transitionTravelRequest(session, id, "submit", 2)).rejects.toMatchObject({
        code: "invalid", message: expect.stringContaining("private draft"),
      });
      expect((await readTravelRequest(session, id)).status).toBe("draft");
    }
    expect((await app.admin.query("SELECT 1 FROM geographic_match_job WHERE request_id = ANY($1::uuid[])", [[independentlyRoutable, ...drafts]])).rowCount).toBe(0);
  } finally {
    configured.mockRestore();
  }
  await expect(transitionTravelRequest(session, drafts[0]!, "submit", 2)).resolves.toBe(drafts[0]);
});

test("persists incomplete plans and keeps invalid allocations and unknown attributes out of submission", async () => {
  const { session } = await app.provision();
  const id = await createTravelRequest(session, randomUUID(), {});
  const hotel = { ...blankService("hotels-stays"), attributes: { subtype: "Guesthouse", capacity: 2, facilities: ["Breakfast"] }, budgetMinor: 2_400_050 };
  const plan = {
    ...readyDraft(), step: 4, itineraryMode: "planned",
    stops: [{ location: { known: "", custom: "" }, day: 2, details: "" }],
    services: [hotel, { ...blankService("bus-rentals"), attributes: { capacity: 34 }, locations: [{ known: "pokhara", custom: "" }] }],
  };
  await expect(saveTravelRequest(session, id, {
    ...plan, services: [{ ...hotel, attributes: { transmission: "Automatic" } }],
  }, 1)).rejects.toMatchObject({ code: "invalid" });
  await saveTravelRequest(session, id, plan, 1);
  expect((await readTravelRequest(session, id)).draft).toMatchObject(plan);
  await expect(transitionTravelRequest(session, id, "submit", 2)).rejects.toMatchObject({ code: "invalid", message: expect.stringContaining("stop a location") });

  const stops = [{ location: { known: "bandipur", custom: "" }, day: 2, details: "" }];
  await saveTravelRequest(session, id, { ...plan, stops }, 2);
  await expect(transitionTravelRequest(session, id, "submit", 3)).rejects.toMatchObject({ code: "invalid", message: expect.stringContaining("exceed") });
  await saveTravelRequest(session, id, { ...plan, stops, services: [{ ...hotel, budgetMinor: 1_200_050 }] }, 3);
  await expect(transitionTravelRequest(session, id, "submit", 4)).resolves.toBe(id);
});
