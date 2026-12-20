import "server-only";
import { z } from "zod";
import { charterQuotationHref, readCharterQuotation } from "@/features/catalogue/charters/quotation";
import { charterPlaces, charterServices } from "@/server/listings/charters";
import { editablePage, websiteContentPath } from "@/features/editorial/contract";
import { supplierCategoryId } from "@/features/listings/supplier-listing";
import type { OperatorFactorRequirement } from "./authorization";

import { matchingPath } from "@/features/opportunities/contract";
import { maxQuotationVersions } from "@/features/quotations/contract";
import { applicationsPath, reviewPath } from "@/features/supplier-onboarding/application";
import { newRequestPath, publicPlanHref, readPublicPlan, requestsPath } from "@/features/travel-requests/planning";

const privatePaths = new Set(["/account", "/account/organizations", "/account/security", "/operations/foundation", requestsPath, applicationsPath, reviewPath, matchingPath, "/supplier"]);
const internalOrigin = "https://ghumioo.invalid";
const supplierPath = /^\/(?:partners\/application|operations\/foundation\/supplier-applications|supplier)\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}(?:\/team)?$/i;
const organizationPath = /^\/account\/organizations\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const uuidSegment = "[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}";
const operationsPaths = new RegExp(`^/operations/foundation/(?:travel-requests|grants|geographic-matching|notifications|supplier-organizations(?:/${uuidSegment})?|supplier-phone|tour-listings|users|activity|acceptance|payment-orders|quotations(?:/(?:${uuidSegment}|packages))?)$`, "i");
const supplierWorkspaceSection = new RegExp(`^/supplier/${uuidSegment}/(?:business|quotations|notifications|operating-locations|listings)$`, "i");
const requestPath = new RegExp(`^/account/travel-requests/${uuidSegment}(?:/edit|/revision|/review|/checkout(?:/${uuidSegment})?|/quotations)?$`, "i");
const quotationPath = new RegExp(`^/account/travel-requests/(${uuidSegment})/(?:package-quotations|quotations/(${uuidSegment})/([1-9]\\d?))$`);
const opportunityPath = new RegExp(`^/(?:supplier/${uuidSegment}/requests/customer(?:/${uuidSegment}(?:/quotation)?)?|operations/foundation/opportunities/${uuidSegment})$`, "i");

function internalUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 2048 || !value.startsWith("/") || value.startsWith("//") ||
      /[\\\u0000-\u0020\u007f]/u.test(value)) return null;
  const [path = ""] = value.split(/[?#]/u, 1);
  if (path.includes("%") || /(?:^|\/)\.{1,2}(?:\/|$)/u.test(path)) return null;
  const url = new URL(value, internalOrigin);
  return url.origin === internalOrigin ? url : null;
}

export function safeReturnPath(value: unknown) {
  const url = internalUrl(value);
  if (!url) return "/account";
  if (url.pathname === "/operations/foundation/tour-listings") {
    const query = new URLSearchParams();
    const category = supplierCategoryId.safeParse(url.searchParams.get("category"));
    const listing = z.uuid().safeParse(url.searchParams.get("listing"));
    if (url.searchParams.getAll("view").join(",") === "history") query.set("view", "history");
    if (category.success && url.searchParams.getAll("category").length === 1) query.set("category", category.data);
    if (listing.success && url.searchParams.getAll("listing").length === 1) query.set("listing", listing.data);
    return query.size ? `${url.pathname}?${query}` : url.pathname;
  }
  if (url.pathname === websiteContentPath) return url.pathname;
  if (url.pathname.startsWith(websiteContentPath + "/")) {
    const [target, preview, version, ...extra] = url.pathname.slice(websiteContentPath.length + 1).split("/");
    if (editablePage(target) && (preview === undefined ||
      (preview === "preview" && extra.length === 0 && (version === "baseline" || /^[1-9]\d{0,9}$/u.test(version ?? ""))))) {
      return url.pathname;
    }
    return "/account";
  }
  const quotation = quotationPath.exec(url.pathname);
  if (quotation) {
    const [, requestId, offerId, version] = quotation;
    if (!z.uuid().safeParse(requestId).success) return "/account";
    if (offerId) {
      return z.uuid().safeParse(offerId).success && Number(version) <= maxQuotationVersions ? url.pathname : "/account";
    }
    return url.search === "?view=review" ? `${url.pathname}?view=review` : url.pathname;
  }
  if (privatePaths.has(url.pathname) || organizationPath.test(url.pathname) || requestPath.test(url.pathname) || supplierPath.test(url.pathname)
    || supplierWorkspaceSection.test(url.pathname) || opportunityPath.test(url.pathname) || operationsPaths.test(url.pathname)) return url.pathname;
  if (url.pathname !== "/custom-trips" && url.pathname !== newRequestPath) return "/account";

  const fields = ["source", "origin", "destination", "fromDate", "fromTime", "passengers", "bags", "vehicle", "itinerary", "listing", "plan", "duration", "service", "budget"];
  const raw = Object.fromEntries(fields.map((key) => {
    const values = url.searchParams.getAll(key);
    return [key, values.length > 1 ? values : values[0]];
  }));
  const context = readCharterQuotation(raw, charterPlaces, charterServices);
  if (context) return charterQuotationHref(context).replace("/custom-trips", url.pathname);
  return raw.plan === "1" ? publicPlanHref(url.pathname, readPublicPlan(raw)) : url.pathname;
}

export function authLink(path: "/login" | "/register" | "/verify-email", next: unknown) {
  const destination = safeReturnPath(next);
  return destination === "/account" ? path : `${path}?${new URLSearchParams({ next: destination })}`;
}

export function verifyPhoneLink(next?: unknown) {
  const destination = safeReturnPath(next);
  return destination === "/account" ? "/verify-phone" : `/verify-phone?${new URLSearchParams({ next: destination })}`;
}

export function verificationCallback(next: unknown) {
  const params = new URLSearchParams({ verified: "1", next: safeReturnPath(next) });
  return `/login?${params}`;
}

export function recoveryLink(path: "/forgot-password" | "/reset-password", next: unknown) {
  return `${path}?${new URLSearchParams({ next: safeReturnPath(next) })}`;
}

export function safeOperatorReturnPath(value: unknown) {
  const destination = safeReturnPath(value);
  if (destination === "/account" || destination === "/account/security") return null;
  return destination;
}

export function operatorSecurityLink(
  next: unknown, reason: "required" | "recent" = "required", factor: OperatorFactorRequirement = "webauthn",
) {
  const params = new URLSearchParams({ operator: reason === "recent" ? "recent" : "1" });
  const destination = safeOperatorReturnPath(next);
  if (destination) params.set("next", destination);
  if (factor === "webauthn-or-totp") params.set("factor", "either");
  return `/account/security?${params}`;
}
