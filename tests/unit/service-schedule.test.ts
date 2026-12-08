import { expect, test } from "vitest";
import { projectionSchema } from "@/features/opportunities/contract";
import { confirmationDateIssue } from "@/features/quotations/acceptance";
import { quotationPrice, validateQuotation } from "@/features/quotations/contract";
import type { CustomerQuotation } from "@/features/quotations/customer-comparison";
import { serviceScheduleIssue, serviceScheduleSchema } from "@/features/travel-requests/service-schedule";

test("service date overrides enforce ordered hotel nights, single tour day and participant limits", () => {
  const dates = {mode:"exact",start:"2099-01-12",end:"2099-01-15"} as const;
  expect(serviceScheduleIssue("hotels-stays",{dates},"2099-01-01")).toBeUndefined();
  expect(serviceScheduleIssue("tours-experiences",{dates},"2099-01-01")).toMatch(/one service day/);
  expect(serviceScheduleIssue("hotels-stays",{dates:{...dates,end:"2099-01-12"}},"2099-01-01")).toMatch(/check-out/);
  expect(serviceScheduleSchema.safeParse({party:{adults:199,children:2}}).success).toBe(false);
});

test("a dated mobility quote carries the exact service interval and seats for the requested group", () => {
  const scope=projectionSchema.parse({category:"transport",quantity:1,destinations:["kathmandu"],travellers:6,
    schedule:{dated:true,time:"08:15"},dates:{mode:"exact",start:"2099-01-12",end:"2099-01-14"}});
  const draft = {quantity:1,details:{subtype:"Van",seats:"6",route:"One way",driver:"Included",fuel:"Included"},
    serviceDate:"2099-01-12",availabilityConditions:"",confirmed:true,unitPrice:"2500.5",charge:"0",
    chargeLabel:"",inclusions:"",exclusions:"",terms:"Pickup time to be agreed.",validityHours:"24"} as const;
  expect(validateQuotation(scope,draft,"2099-01-01").offer?.availability).toEqual({mode:"dated",start:"2099-01-12",end:"2099-01-14"});
  expect(validateQuotation(scope,{...draft,details:{...draft.details,seats:"4"}},"2099-01-01").errors?.["detail-seats"]).toBeTruthy();
});

test("a flexible charter's availability proposal covers the whole published service duration", () => {
  const scope=projectionSchema.parse({category:"bus-rentals",quantity:1,destinations:["kathmandu"],travellers:20,
    schedule:{durationDays:3},dates:{mode:"flexible",durationDays:3}});
  const quotation:CustomerQuotation={id:"fixture",label:"Offer fixture",version:1,destinations:["kathmandu"],
    offer:{details:{},availability:{mode:"conditional",conditions:"Confirm dates."},chargeLabel:"",inclusions:"",exclusions:"",terms:"Fixture terms"},
    price:quotationPrice(1,5000,0)!,validUntil:new Date("2099-01-18")};
  expect(confirmationDateIssue({start:"2099-01-16",end:"2099-01-18"},scope,quotation,"2099-01-12")).toBeUndefined();
  expect(confirmationDateIssue({start:"2099-01-16",end:"2099-01-16"},scope,quotation,"2099-01-12")).toMatch(/full quoted duration/);
});
