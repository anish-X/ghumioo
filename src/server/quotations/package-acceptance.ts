import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { consumerQuotationCategories } from "@/config/category-capabilities";
import { packageOpportunityPolicy } from "@/features/opportunities/contract";
import { packageAvailability } from "@/features/quotations/package";
import { maxQuotationVersions } from "@/features/quotations/contract";
import { serviceDate } from "@/features/travel-requests/service-schedule";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import { FoundationError, withActor } from "@/server/auth/authorization";
import { requireVerifiedContacts } from "@/server/auth/contact-authorization";
import { lockLivePackage, packageSupplier } from "@/server/opportunities/packages";
import { requireOpportunityOrigin } from "@/server/opportunities/policy";
import { opportunityRevision, requestScope, unavailable } from "@/server/opportunities/requests";
import { lockOrganization, parse } from "@/server/organizations/policy";
import { packageAward, packageResponse, packageSelection } from "./package-decision-state";
import { databaseClock, lockPackageQuotationHeader, packageQuotationVersions } from "./package-quotations";
import { packageQuotationEnabled } from "./publication-policy";

const version = z.number().int().min(1).max(maxQuotationVersions);
const customerKeys = { requestId:z.uuid(), reference:z.uuid(), revision:opportunityRevision, version };
const customerCommand = z.discriminatedUnion("intent",[
  z.strictObject({ ...customerKeys, intent:z.enum(["select","request_availability"]) }),
  z.strictObject({ ...customerKeys, intent:z.literal("accept"), complete:z.literal(true) }),
]);
const supplierCommand = z.strictObject({
  organizationId:z.uuid(), opportunityId:z.uuid(), version,
  outcome:z.enum(["confirmed","declined"]),
  schedules:z.partialRecord(z.enum(consumerQuotationCategories),z.strictObject({ start:serviceDate,end:serviceDate })),
});
const conflict = (message: string) => new FoundationError("conflict",message);
const changed = () => conflict("This offer changed or is unavailable. Return to the comparison to select a current offer.");
const alreadyAwarded = () => conflict("A package has already been accepted for this trip. Open the accepted terms.");

async function currentVersion(client: PoolClient, opportunity: string, version: number, expires: Date) {
  await lockPackageQuotationHeader(client,opportunity);
  const [quote] = await packageQuotationVersions(client,opportunity);
  if (!quote || quote.version !== version || quote.withdrawnAt || !quote.submissionLive) throw changed();
  const now = await databaseClock(client);
  if (quote.validUntil <= now || expires <= now) throw conflict("This package offer has expired. Return to the comparison to see current offers.");
  return { quote,now };
}

function isDecisionConstraint(error: unknown): error is { code: "23514"; message: string } {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23514" &&
    "message" in error && typeof error.message === "string";
}

export async function writeCustomerPackageDecision(headers: Headers, input: unknown) {
  requireOpportunityOrigin(headers);
  if (!packageQuotationEnabled()) throw unavailable();
  const command = parse(customerCommand,input,"Check the package selection and confirmation.");
  const { requestId,reference,revision,version,intent } = command;
  try {
    return await withActor(headers,async (client,actor,assertSessionCurrent) => {
      const initial = await requestScope(client,requestId,false,actor.id);
      if (initial.revision !== revision || initial.policy !== packageOpportunityPolicy) throw changed();
      const existing = await packageAward(client,requestId);
      const sameAward = (award: NonNullable<typeof existing>) => award.reference === reference && award.version === version;
      if (existing) {
        await assertSessionCurrent();
        if (intent === "accept" && sameAward(existing)) return { acceptedAt:existing.acceptedAt };
        throw alreadyAwarded();
      }

      const { rows: [target] } = await client.query<{ id: string; organization: string }>(
        `SELECT h.opportunity_id AS id,h.organization_id AS organization FROM consumer_package_quotation h
         JOIN consumer_package_quotation_version v USING(opportunity_id)
         WHERE (h.request_id,h.request_revision,h.public_reference,v.version)=($1,$2,$3,$4)`,
        [requestId,revision,reference,version],
      );
      if (!target) throw changed();
      const org = await lockOrganization(client,target.organization,"read");
      const request = await requestScope(client,requestId,true,actor.id);
      const award = await packageAward(client,requestId);
      if (award) {
        await assertSessionCurrent();
        if (intent === "accept" && sameAward(award)) return { acceptedAt:award.acceptedAt };
        throw alreadyAwarded();
      }
      if (request.revision !== revision || !request.open || request.consent !== "granted") throw changed();
      const scope = await lockLivePackage(client,org,target.id);
      const { quote,now } = await currentVersion(client,target.id,version,scope.expiresAt);
      const chosen = await packageSelection(client,requestId,revision);
      const sameSelection = chosen?.opportunity === target.id && chosen.version === version;
      const params = [requestId,revision,target.id,version,actor.id];
      if (!sameSelection && intent !== "select") throw conflict("Select this exact package before continuing.");
      const response = await packageResponse(client,target.id,version);
      const conditional = Object.values(quote.availability).includes("conditional");
      const availability = packageAvailability(conditional,response,now);
      await assertSessionCurrent();

      if (intent === "select" && sameSelection) return null;
      if (intent === "request_availability" && response) return null;
      await limitAccountOperation(client,actor.id,"customer_selection_write",40,"Too many offer changes. Try again in a minute.");
      if (intent === "select") {
        await client.query(
          `INSERT INTO consumer_package_selection(request_id,request_revision,opportunity_id,version,customer_id)
           VALUES ($1,$2,$3,$4,$5) ON CONFLICT (request_id,request_revision)
           DO UPDATE SET opportunity_id=excluded.opportunity_id,version=excluded.version`, params,
        );
        return null;
      }
      if (intent === "request_availability") {
        if (!conditional) throw conflict("This package already has confirmed availability.");
        await client.query(
          `INSERT INTO consumer_package_reconfirmation(request_id,request_revision,opportunity_id,version,customer_id)
           VALUES ($1,$2,$3,$4,$5)`, params,
        );
        return null;
      }
      if (availability !== "ready") throw conflict("Current whole-package availability must be confirmed before acceptance.");
      await requireVerifiedContacts(client, actor);
      const { rows: [accepted] } = await client.query<{ acceptedAt: Date }>(
        `INSERT INTO consumer_package_acceptance(request_id,request_revision,opportunity_id,version,customer_id)
         VALUES ($1,$2,$3,$4,$5) RETURNING accepted_at AS "acceptedAt"`,params,
      );
      return accepted!;
    });
  } catch (error) {
    if (isDecisionConstraint(error) || (error instanceof FoundationError && error.code === "missing")) throw changed();
    throw error;
  }
}

export async function respondToPackageAvailability(headers: Headers, input: unknown) {
  requireOpportunityOrigin(headers);
  if (!packageQuotationEnabled()) throw unavailable();
  const { organizationId,opportunityId,version,outcome,schedules } = parse(supplierCommand,input,"Check the complete package availability fields.");
  try {
    return await withActor(headers,async (client,actor,assertSessionCurrent) => {
      const org = await packageSupplier(client,actor.id,organizationId);
      const { rows: [target] } = await client.query<{ requestId: string }>(
        `SELECT request_id AS "requestId" FROM consumer_package_quotation WHERE (opportunity_id,organization_id)=($1,$2)`,
        [opportunityId,organizationId],
      );
      if (!target) throw unavailable();
      await requestScope(client,target.requestId,true);
      const scope = await lockLivePackage(client,org,opportunityId);
      if (await packageAward(client,scope.requestId)) throw alreadyAwarded();
      await currentVersion(client,opportunityId,version,scope.expiresAt);
      const pending = await packageResponse(client,opportunityId,version);
      if (!pending) throw conflict("There is no availability request for this version.");
      await assertSessionCurrent();
      if (pending.outcome) {
        if (pending.outcome === outcome && Object.keys({ ...pending.schedules,...schedules }).every(category =>
          pending.schedules?.[category]?.start === schedules[category as keyof typeof schedules]?.start &&
          pending.schedules?.[category]?.end === schedules[category as keyof typeof schedules]?.end)) return;
        throw conflict("Availability has already been answered for this version.");
      }
      if (outcome === "declined" && Object.keys(schedules).length) throw conflict("Declining availability does not require dates.");
      if (outcome === "confirmed") {
        await requireVerifiedContacts(client, actor);
      }
      await limitAccountOperation(client,actor.id,"supplier_quotation_write",40,"Too many quotation changes. Try again in a minute.");
      await client.query(
        `INSERT INTO consumer_package_reconfirmation_response(opportunity_id,version,outcome,schedules,actor_id)
         VALUES ($1,$2,$3,$4,$5)`,[opportunityId,version,outcome,schedules,actor.id],
      );
    });
  } catch (error) {
    if (isDecisionConstraint(error)) {
      if (error.message.startsWith("Use future service dates")) throw new FoundationError("invalid",error.message + ".");
      throw changed();
    }
    throw error;
  }
}
