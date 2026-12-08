import { expect, test, vi } from "vitest";
import { categories } from "@/config/categories";
import { categoryCapabilities, consumerQuotationCategories } from "@/config/category-capabilities";
import type { OpportunityProjection } from "@/features/opportunities/contract";
import { emptyQuotation, validateQuotation } from "@/features/quotations/contract";
import { initialTourTerms, tourReconfirmation, tourStandardTerms } from "@/features/quotations/tour";
import { blankDraft, blankService, quotationScopeIssue } from "@/features/travel-requests/draft";
import { readPublicPlan } from "@/features/travel-requests/planning";
import { anonymousTerms } from "@/server/quotations/anonymous-terms";

vi.mock("server-only", () => ({}));

const trip = {category:"tours-experiences",quantity:3,travellers:3,destinations:["pokhara"],
  dates:{mode:"flexible",durationDays:4}} satisfies OpportunityProjection;
const draft = { ...emptyQuotation(trip), details:{subtype:"Guided sightseeing",hours:"4",group:"Private group",guide:"Included",capacity:"6"},
  confirmed:true,availabilityConditions:tourReconfirmation,unitPrice:"4000.25",charge:"100.05",terms:tourStandardTerms,
  tour:{...initialTourTerms,basis:"Per group" as const,entry:"Excluded" as const,feeType:"Entry fee" as const,feeUnit:"Per person" as const} };
const today = "2026-12-07";

test("all fourteen catalogue categories have exactly four consumer capabilities", () => {
  expect(categories).toHaveLength(14);
  const eligible = Object.entries(categoryCapabilities).filter(([,entry]) => entry.consumerQuotation).map(([id]) => id);
  expect(new Set(eligible)).toEqual(new Set(consumerQuotationCategories));
  for (const {id} of categories) {
    expect(readPublicPlan({plan:"1",service:id}).service).toBe(categoryCapabilities[id].consumerQuotation ? id : undefined);
  }
  expect(quotationScopeIssue({...blankDraft(),services:[blankService("wildlife")]})).toBeDefined();
});

test("tour price bases keep the party count separate from the number of billed units", () => {
  for (const [basis,subtotal] of [["Per group",400025],["Per tour",400025],["Per person",1200075]] as const) {
    const result = validateQuotation(trip,{...draft,tour:{...draft.tour,basis}},today);
    expect(result.price).toMatchObject({quantity:3,subtotalMinor:subtotal,chargeMinor:30015,totalMinor:subtotal+30015});
    expect(anonymousTerms(trip,result.offer,result.price!,today,undefined,{locality:"pokhara",children:0})).toEqual(result.offer);
  }
  expect(validateQuotation(trip,{...draft,details:{...draft.details,capacity:"2"}},today).errors).toHaveProperty("detail-capacity");
  expect(validateQuotation(trip,{...draft,unitPrice:"9999999999.99"},today).errors).toHaveProperty("unitPrice");
});

test("tour disclosure withholds identifying terms and requirements a public tour cannot meet", () => {
  const {offer,price} = validateQuotation(trip,draft,today);
  const scope = {locality:"pokhara",children:1};
  for (const guarded of [
    {...offer,terms:"Meet at the named supplier office."},
    {...offer,tour:{...draft.tour,qualification:"Licensed guide"}},
    {...offer,tour:{...draft.tour,accessibility:"Accessibility requires confirmation"}},
    {...offer,tour:{...draft.tour,eligibility:"Adults only"}},
    {...offer,availability:{mode:"conditional",conditions:"Call a named operator first."}},
    {...offer,tour:{...draft.tour,entry:"Excluded",permit:"Excluded"}},
  ]) expect(anonymousTerms(trip,guarded,price!,today,undefined,scope)).toBeUndefined();
  expect(anonymousTerms(trip,offer,price!,today,undefined,{...scope,requirements:{accessibility:"Step-free route"}})).toBeUndefined();
  expect(anonymousTerms(trip,offer,price!,today,undefined,{...scope,locality:"kathmandu"})).toBeUndefined();
});
