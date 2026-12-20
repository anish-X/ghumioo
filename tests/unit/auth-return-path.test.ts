import { expect, test, vi } from "vitest";
import { authLink, operatorSecurityLink, safeOperatorReturnPath, safeReturnPath } from "@/server/auth/return-path";

vi.mock("server-only", () => ({}));

const id = "c735bd4d-7bef-46b1-b5c7-e99a596ba52d";
const offer = "d4c4e62a-7721-457a-b540-63fc2924db15";
const request = `/account/travel-requests/${id}`;
const comparison = `${request}/quotations`;
const packagePath = `${request}/package-quotations`;

test.each([
  "/account", "/account/organizations", "/account/security", request, comparison, packagePath,
  "/operations/foundation/quotations/packages",
  `${packagePath}?view=review`, `${comparison}/${offer}/1`, `${comparison}/${offer}/20`,
  `/account/travel-requests/${id.toUpperCase()}/quotations/${offer}/1`,
])("preserves the authorized route shape %s", path => {
  expect(safeReturnPath(path)).toBe(path);
  if (path !== "/account") expect(new URL(authLink("/login", path), "https://example.test").searchParams.get("next")).toBe(path);
});

test.each([
  "https://example.test/account", "//example.test/account", "/%2Fexample.test/account", "/%5cexample.test/account",
  "/%252fexample.test/account", "/bad/../account/security", "/%2e%2e/account/security", "/account\\security",
  `${comparison}/${offer}/0`, `${comparison}/${offer}/01`, `${comparison}/${offer}/21`,
  `${comparison}/${offer}/1/extra`, `${comparison}/invalid/1`, `${comparison}/1`,
  "/account/travel-requests/invalid/package-quotations",
])("rejects an unrecognized or malformed return path %s", path => {
  expect(safeReturnPath(path)).toBe("/account");
});

test("removes unexpected and ambiguous quotation parameters", () => {
  expect(safeReturnPath(`${comparison}/${offer}/1?next=https://example.test/#foreign`)).toBe(`${comparison}/${offer}/1`);
  expect(safeReturnPath(`${packagePath}?view=review&view=other`)).toBe(packagePath);
  expect(safeReturnPath(`${packagePath}?view=review&next=//example.test`)).toBe(packagePath);
});

test.each([
  null, undefined, "", "https://evil.example/operations/foundation",
  "//evil.example/operations/foundation", "/\\evil.example",
  "/operations/foundation\nSet-Cookie: a=1", "/%2Fexample.test/operations/foundation",
  "/account", "/account/security", "/account/security?operator=1",
])("rejects unsafe or looping operator return destinations %s", path => {
  expect(safeOperatorReturnPath(path)).toBeNull();
  expect(operatorSecurityLink(path)).toBe("/account/security?operator=1");
  expect(operatorSecurityLink(path, "recent")).toBe("/account/security?operator=recent");
});

test.each(["/operations/foundation", "/operations/foundation/supplier-organizations"])(
  "preserves a valid operator return destination %s", path => {
    expect(safeOperatorReturnPath(path)).toBe(path);
    expect(new URL(operatorSecurityLink(path), "https://example.test").searchParams.get("next")).toBe(path);
  },
);

test("preserves a validated listing selection when authenticator verification returns to the review page", () => {
  const review = "/operations/foundation/tour-listings";
  const next = `${review}?view=history&category=tours-experiences&listing=${id}`;
  expect(safeReturnPath(next + "&next=//other.example")).toBe(next);
  expect(safeReturnPath(review + "?view=foreign&category=wrong&listing=wrong")).toBe(review);
  expect(safeReturnPath(next + `&listing=${offer}`)).toBe(`${review}?view=history&category=tours-experiences`);
  const restricted = new URL(operatorSecurityLink(next, "recent"), "https://example.test");
  expect(restricted.searchParams.get("next")).toBe(next);
  expect(restricted.searchParams.has("factor")).toBe(false);
});
