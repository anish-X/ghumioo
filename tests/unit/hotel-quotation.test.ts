import { expect, test, vi } from "vitest";
import type { OpportunityProjection } from "@/features/opportunities/contract";
import { emptyQuotation, hotelQuotationPrice, validateQuotation } from "@/features/quotations/contract";
import { chargeBases, hotelReconfirmation, hotelStandardTerms, initialHotelDraft } from "@/features/quotations/hotel";
import { anonymousTerms } from "@/server/quotations/anonymous-terms";

vi.mock("server-only", () => ({}));
const request = {category:"hotels-stays",quantity:2,travellers:3,destinations:["pokhara"],
  dates:{mode:"exact",start:"2028-02-28",end:"2028-03-02"}} satisfies OpportunityProjection;
const scope = {locality:"pokhara",guests:{adults:2,children:1}};
const draft = { ...emptyQuotation(request), details:{room:"Twin",occupancy:"3",nights:"3",meals:"Breakfast"},
  confirmed:true, serviceDate:"2028-02-28", unitPrice:"2500.05", charge:"100.25", terms:hotelStandardTerms,
  hotel:{...initialHotelDraft,adults:"2",children:"1",feeType:"Service charge" as const,feeBasis:"Per room per night" as const,
    taxMode:"Charged separately" as const,taxBasis:"Per night" as const,tax:"50.25"} };
const today = "2028-02-27";

test("hotel rates use exact room-night arithmetic and all four mandatory charge units", () => {
  expect(chargeBases.map(feeBasis => hotelQuotationPrice(2,3,{rateMinor:250000,feeMinor:10000,taxMinor:0,feeBasis,taxBasis:"Per booking"})))
    .toMatchObject([1560000,1520000,1530000,1510000].map(totalMinor => ({subtotalMinor:1500000,totalMinor})));
  const checked = validateQuotation(request,draft,today,scope.guests);
  expect(checked).toMatchObject({price:{subtotalMinor:1500030,chargeMinor:75225,totalMinor:1575255},
    offer:{availability:{mode:"dated",start:"2028-02-28",end:"2028-03-02"}}});
  expect(anonymousTerms(request,checked.offer,checked.price!,today,scope)).toEqual(checked.offer);
  expect(hotelQuotationPrice(200,365,{rateMinor:100000000000,feeMinor:0,taxMinor:0,feeBasis:"Per booking",taxBasis:"Per booking"})).toBeUndefined();
});

test("room counts, adults, children and the full exact stay must reconcile", () => {
  for (const candidate of [
    {...draft,quantity:1},
    {...draft,details:{...draft.details,occupancy:"1"}},
    {...draft,hotel:{...draft.hotel,children:"0"}},
    {...draft,details:{...draft.details,nights:"2"}},
    {...draft,serviceDate:"2028-02-29"},
    {...draft,unitPrice:"-1"},
    {...draft,hotel:{...draft.hotel,tax:""}},
    {...draft,chargeLabel:"Unspecified"},
  ]) expect(validateQuotation(request,candidate,today,scope.guests).errors).toBeDefined();
  expect(validateQuotation(request,draft,"2028-02-28",scope.guests).errors).toHaveProperty("serviceDate");
});

test("public hotel terms fail closed for unapproved combinations, identifying clauses and mismatched scope", () => {
  const flexible = {...request,dates:{mode:"flexible" as const,durationDays:4}};
  const conditional = {...draft,serviceDate:"",availabilityConditions:hotelReconfirmation};
  const checked = validateQuotation(flexible,conditional,today,scope.guests);
  const offer = checked.offer!;
  const price = checked.price!;
  expect(anonymousTerms(flexible,offer,price,today,scope)).toEqual(offer);
  for (const changed of [
    {...offer,terms:"Bookings are conditional on confirming Hotel Example with reception."},
    {...offer,hotel:{...offer.hotel,classification:"Lodge"}},
    {...offer,hotel:{...offer.hotel,schedule:"Check-in from 3 pm · Check-out by noon"}},
    {...offer,availability:{mode:"conditional",conditions:"Call the property for availability."}},
  ]) expect(anonymousTerms(flexible,changed,price,today,scope)).toBeUndefined();
  expect(anonymousTerms(flexible,offer,{...price,chargeMinor:0},today,scope)).toBeUndefined();
  expect(anonymousTerms(flexible,offer,price,today,{...scope,locality:"kathmandu"})).toBeUndefined();
  expect(anonymousTerms(flexible,offer,price,today)).toBeUndefined();
});
