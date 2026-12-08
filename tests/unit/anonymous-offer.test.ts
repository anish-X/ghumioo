import { afterEach, expect, test, vi } from "vitest";
import type { OpportunityProjection } from "@/features/opportunities/contract";
import { quotationPrice } from "@/features/quotations/contract";
import { anonymousTerms } from "@/server/quotations/anonymous-terms";
import { anonymousOfferPilotEnabled } from "@/server/opportunities/policy";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());

const projection = {
  category: "transport", quantity: 1, destinations: ["pokhara"], travellers: 4,
  dates: { mode: "flexible", durationDays: 3 },
} satisfies OpportunityProjection;
const offer = {
  details: { subtype: "Van", seats: 6, route: "One way", driver: "Included", fuel: "Included" },
  availability: { mode: "conditional", conditions: "Subject to reconfirmation when dates are selected." },
  chargeLabel: "Parking fee", inclusions: "Driver and fuel included.", exclusions: "Meals excluded.",
  terms: "Pickup time to be agreed.",
};
const price = quotationPrice(1, 800_025, 25_025)!;
const today = "2026-12-07";

test("the pilot uses exact structured service terms and integer customer price components", () => {
  expect(anonymousTerms(projection, offer, price, today)).toEqual(offer);
  expect(price.totalMinor).toBe(825_050);
  expect(anonymousTerms({ ...projection, category: "bus-rentals" },
    { ...offer, details: { ...offer.details, subtype: "Coach", seats: 24 } }, price, today)).toBeDefined();
  expect(anonymousTerms({ ...projection, category: "hotels-stays" }, offer, price, today)).toBeUndefined();
});

test("an unreviewable material clause or inconsistent service holds the whole offer", () => {
  for (const unsafe of [
    { ...offer, terms: "Collect from House 118 on a named private lane." },
    { ...offer, inclusions: "Message an external provider for pickup." },
    { ...offer, availability: { ...offer.availability, conditions: "Call our reservations number." } },
    { ...offer, details: { ...offer.details, licence: "Private registration" } },
    { ...offer, details: { ...offer.details, seats: 2 } },
    { ...offer, details: { ...offer.details, driver: "Excluded" } },
    { ...offer, chargeLabel: "Platform fee" },
  ]) expect(anonymousTerms(projection, unsafe, price, today)).toBeUndefined();
  expect(anonymousTerms(projection, offer, { ...price, quantity: 2 }, today)).toBeUndefined();
});

test("the production fixture switch requires a validated isolated database and SMTP sink", () => {
  for (const [name, value] of Object.entries({
    NODE_ENV: "production", GHUMIOO_ANONYMOUS_OFFER_FIXTURES: "true", GHUMIOO_LOCAL_DEMO: "false",
    AUTH_LOCAL_TEST_MODE: "true", OPPORTUNITY_ISOLATED_TEST_ENABLED: "true",
    DATABASE_URL: "postgres://fixture@127.0.0.1:55432/ghumioo_test",
    BETTER_AUTH_URL: "http://127.0.0.1:3197", BETTER_AUTH_SECRET: "x".repeat(64),
    SMTP_URL: "smtp://127.0.0.1:1025", AUTH_FROM_EMAIL: "accounts@example.test",
  })) vi.stubEnv(name, value);
  expect(anonymousOfferPilotEnabled()).toBe(true);
  vi.stubEnv("GHUMIOO_ANONYMOUS_OFFER_FIXTURES", "false");
  expect(anonymousOfferPilotEnabled()).toBe(false);
  vi.stubEnv("GHUMIOO_ANONYMOUS_OFFER_FIXTURES", "true");
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("DATABASE_URL", "postgres://fixture@127.0.0.1:55432/ghumioo_dev");
  expect(anonymousOfferPilotEnabled()).toBe(false);
});
