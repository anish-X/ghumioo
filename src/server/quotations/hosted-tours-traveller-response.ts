import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { consumerQuotationCategories } from "@/config/category-capabilities";
import { serviceDate } from "@/features/travel-requests/service-schedule";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import { FoundationError, withActor, type Actor } from "@/server/auth/authorization";
import type { IssuancePilot } from "@/server/opportunities/hosted-tours-issuance";
import { packageScope, projectPackage } from "@/server/opportunities/packages";
import { requireOpportunityOrigin } from "@/server/opportunities/policy";
import { opportunityRevision, requestScope, unavailable } from "@/server/opportunities/requests";
import { parse } from "@/server/organizations/policy";
import {
  hostedToursOfferSchema, hostedToursQuotationPilot, quotationAuthority, verifyHostedToursQuotationBinding, type ScopedRow,
} from "./hosted-tours-package";
import { hostedToursQuotationPublicationEnabled } from "./publication-policy";

function comparisonPilot() {
  if (process.env.GHUMIOO_HOSTED_TOURS_QUOTATION_COMPARISON_ENABLED === "true" && hostedToursQuotationPublicationEnabled()) {
    return hostedToursQuotationPilot();
  }
}

function responsePilot() {
  if (process.env.GHUMIOO_HOSTED_TOURS_QUOTATION_RESPONSE_ENABLED === "true") return comparisonPilot();
}

function assertCurrent(pilot: IssuancePilot, response = false) {
  if ((response ? responsePilot() : comparisonPilot())?.fingerprint !== pilot.fingerprint) throw unavailable();
}

const key = { requestId:z.uuid(), revision:opportunityRevision, reference:z.uuid(), version:hostedToursOfferSchema.shape.version };
const exactKey = z.strictObject(key);
const kind = z.enum(["follow_up","reconfirmation"]);
const outcome = z.enum(["acknowledged","confirmed","declined"]);
const dates = z.partialRecord(z.enum(consumerQuotationCategories),z.strictObject({ start:serviceDate,end:serviceDate }));
const responseSchema = z.strictObject({
  kind,
  status:z.enum(["pending","acknowledged","confirmed","declined","confirmation_unavailable"]),
  requestedAt:z.coerce.date(), schedules:dates.nullable(),
});
export type HostedToursResponse = z.infer<typeof responseSchema>;
type Offer = z.infer<typeof hostedToursOfferSchema>;
type OfferRow = ScopedRow & { offer:unknown; expires_at:Date };
type ResponseRow = OfferRow & { response:unknown };

async function checkedOffer(client: PoolClient, pilot: IssuancePilot, row: OfferRow) {
  const offer = hostedToursOfferSchema.safeParse(row.offer);
  if (!offer.success) throw unavailable();
  const scope = await verifyHostedToursQuotationBinding(client,pilot,row);
  if (!scope) return;
  if (scope.services.length !== offer.data.services.length ||
    scope.services.some(({ category },index) => offer.data.services[index]?.category !== category)) throw unavailable();
  return offer.data;
}

async function currentClock(client: PoolClient) {
  const { rows: [clock] } = await client.query<{ now:Date }>("SELECT clock_timestamp() AS now");
  if (!clock) throw unavailable();
  return clock.now;
}

export function readHostedToursPackageComparison(headers: Headers, requestId: string, expectedRevision?: unknown) {
  const pilot = comparisonPilot();
  if (!pilot) return Promise.resolve(null);
  return withActor(headers,async (client,actor,assertSessionCurrent) => {
    const id = z.uuid().safeParse(requestId);
    const revision = expectedRevision === undefined ? undefined
      : z.string().regex(/^[1-9]\d{0,3}$/).transform(Number).pipe(opportunityRevision).safeParse(expectedRevision);
    if (!id.success || revision?.success === false || !pilot.travellerIds.includes(actor.id)) return null;
    const request = await requestScope(client,id.data,false,actor.id).catch(error => {
      if (error instanceof FoundationError && error.code === "missing") return null;
      throw error;
    });
    if (!request?.open || request.consent !== "granted" || (revision && request.revision !== revision.data)) return null;
    const { rows:[scopeRow,...rows] } = await client.query<OfferRow>(
      "SELECT * FROM public.discover_hosted_tours_package_offers($1,$2,$3,$4,$5,$6)",
      [id.data,request.revision,...quotationAuthority(client,actor,pilot)],
    );
    if (!scopeRow || scopeRow.offer !== null) return null;
    const scope = await packageScope(client,id.data,request);
    if (!scope) return null;
    const checked: { offer:Offer; expiresAt:Date }[] = [];
    for (const row of rows) {
      const offer = await checkedOffer(client,pilot,row);
      if (offer) checked.push({ offer,expiresAt:row.expires_at });
    }
    await assertSessionCurrent();
    assertCurrent(pilot);
    const now = await currentClock(client);
    if (scopeRow.expires_at <= now || request.deadline <= now) return null;
    const offers = checked.filter(row => row.expiresAt > now).map(row => row.offer);
    offers.sort((a,b) => a.totalMinor - b.totalMinor || a.reference.localeCompare(b.reference));
    return { itinerary:projectPackage(scope), offers, revision:request.revision };
  });
}

async function responseResult(client: PoolClient, pilot: IssuancePilot, row: ResponseRow | undefined, assertSessionCurrent?: () => Promise<void>) {
  if (!row || !await checkedOffer(client,pilot,row)) return;
  const response = responseSchema.nullable().safeParse(row.response);
  if (!response.success) throw unavailable();
  await assertSessionCurrent?.();
  assertCurrent(pilot,true);
  if (row.expires_at <= await currentClock(client)) return;
  return { response:response.data };
}

export function readTravellerHostedToursResponse(headers: Headers, raw: { requestId:string; reference:string; version:number }) {
  const pilot = responsePilot();
  if (!pilot) return Promise.resolve(null);
  return withActor(headers,async (client,actor,assertSessionCurrent) => {
    const input = parse(z.strictObject({ requestId:key.requestId,reference:key.reference,version:key.version }),raw);
    if (!pilot.travellerIds.includes(actor.id)) return null;
    const scope = await requestScope(client,input.requestId,false,actor.id);
    const result = await travellerResponse(client,actor,pilot,{ ...input,revision:scope.revision },"read",assertSessionCurrent);
    return result ? { ...result,revision:scope.revision } : null;
  });
}

async function travellerResponse(client: PoolClient, actor: Actor, pilot: IssuancePilot, input: z.infer<typeof exactKey>,
  command: "read" | z.infer<typeof kind>, assertSessionCurrent: () => Promise<void>) {
  const { requestId,revision,reference,version } = input;
  const { rows:[row] } = await client.query<ResponseRow>(
    "SELECT * FROM public.traveller_hosted_tours_package_response($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [requestId,revision,reference,version,...quotationAuthority(client,actor,pilot),command],
  );
  return responseResult(client,pilot,row,assertSessionCurrent);
}

export function requestHostedToursResponse(headers: Headers, raw: unknown) {
  requireOpportunityOrigin(headers);
  const pilot = responsePilot();
  if (!pilot) throw unavailable();
  const input = parse(exactKey.extend({ kind }),raw);
  return withActor(headers,async (client,actor,assertSessionCurrent) => {
    if (!pilot.travellerIds.includes(actor.id)) throw unavailable();
    await limitAccountOperation(client,actor.id,"customer_selection_write",40,"Too many offer changes. Try again in a minute.");
    const result = await travellerResponse(client,actor,pilot,input,input.kind,assertSessionCurrent);
    if (!result?.response) throw unavailable();
    return result.response;
  });
}

const supplierKey = { organizationId:z.uuid(), opportunityId:z.uuid(), version:key.version };

async function supplierResponse(client: PoolClient, actor: Actor, pilot: IssuancePilot, input: {
  organizationId:string; opportunityId:string; version:number;
}, command: "read" | z.infer<typeof outcome>, schedules: z.infer<typeof dates>, assertSessionCurrent?: () => Promise<void>) {
  const { rows:[row] } = await client.query<ResponseRow>(
    "SELECT * FROM public.supplier_hosted_tours_package_response($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [input.organizationId,input.opportunityId,input.version,...quotationAuthority(client,actor,pilot),command,schedules],
  );
  return responseResult(client,pilot,row,assertSessionCurrent);
}

export async function readSupplierHostedToursResponse(client: PoolClient, actor: Actor, pilot: IssuancePilot,
  organizationId: string, opportunityId: string, version: number) {
  if (responsePilot()?.fingerprint !== pilot.fingerprint) return null;
  const result = await supplierResponse(client,actor,pilot,{ organizationId,opportunityId,version },"read",{});
  return result?.response ?? null;
}

export function handleHostedToursResponse(headers: Headers, raw: unknown) {
  requireOpportunityOrigin(headers);
  const pilot = responsePilot();
  if (!pilot) throw unavailable();
  const input = parse(z.strictObject({ ...supplierKey,outcome,schedules:dates }),raw,"Check the complete package availability fields.");
  return withActor(headers,async (client,actor,assertSessionCurrent) => {
    await limitAccountOperation(client,actor.id,"supplier_quotation_write",40,"Too many quotation changes. Try again in a minute.");
    const result = await supplierResponse(client,actor,pilot,input,input.outcome,input.schedules,assertSessionCurrent);
    if (!result?.response) throw unavailable();
    return result.response;
  });
}
