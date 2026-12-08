import "server-only";
import type { PoolClient } from "pg";
import { FoundationError } from "@/server/auth/authorization";
import { anonymousOfferPolicy, automaticOfferPolicy, hotelOfferPolicy, tourOfferPolicy, type AutomaticOfferPolicy } from "@/features/quotations/customer-comparison";
import type { QuotationOffer, QuotationPrice } from "@/features/quotations/contract";
import type { lockLiveOpportunity } from "./authorization";
import { evaluateAnonymousTerms } from "./anonymous-terms";
import { hotelQuotationPublicationEnabled } from "./publication-policy";

export type PublicationState = "published" | "held" | "released" | "rejected" | "suspended";
export type PublicationKey = { id: string; version: number; serviceLineId: string };
export type SubmissionAuthority = { account: number; membership: number };
type Grant = NonNullable<Awaited<ReturnType<typeof lockLiveOpportunity>>>;
type PublicationReason = "unsupported_terms" | "inconsistent_terms" | "category_unavailable" | "policy_concern" | "identity_risk" | "material_terms";
export type PublicationDecision = {
  sequence: number;
  state: PublicationState;
  reason: PublicationReason | null;
  principal: "system" | "staff";
  staffId: string | null;
  policy: typeof anonymousOfferPolicy | AutomaticOfferPolicy;
  occurredAt: Date;
};

export async function submissionAuthority(client: PoolClient, org: string, actor: string) {
  const { rows: [authority] } = await client.query<SubmissionAuthority>(
    `SELECT u.decision_auth_generation AS account, m.decision_auth_generation AS membership
     FROM "user" u JOIN organization_membership m ON m.user_id = u.id
     WHERE u.id = $1 AND m.organization_id = $2 AND u.status = 'active' AND u."emailVerified"
       AND m.status = 'active' AND m.role IN ('owner','admin')
     FOR SHARE OF u,m`, [actor, org],
  );
  return authority;
}

export function recordPublicationDecision(client: PoolClient, key: PublicationKey, sequence: number, state: PublicationState,
  reason: PublicationReason | null, staff?: { id: string; generation: number },
  policy: PublicationDecision["policy"] = automaticOfferPolicy) {
  return client.query(
    `INSERT INTO quotation_publication_event
      (quotation_id,version,service_line_id,sequence,policy,state,reason,principal,staff_id,staff_auth_generation)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [key.id,key.version,key.serviceLineId,sequence,policy,state,reason,staff ? "staff" : "system",staff?.id ?? null,staff?.generation ?? null],
  );
}

export async function persistPublicOffer(client: PoolClient, key: PublicationKey, opportunityId: string, grant: Grant,
  authority: SubmissionAuthority, terms: QuotationOffer, price: QuotationPrice, validUntil: Date, sequence: number, state: "published" | "released",
  policy: AutomaticOfferPolicy) {
  if (validUntil <= new Date() || validUntil > grant.expiresAt) {
    throw new FoundationError("conflict", "This quotation expired. Review the draft or submitted version again.");
  }
  await client.query(
    `INSERT INTO anonymous_offer (opportunity_id,request_id,request_revision,category_id,source_quotation_id)
     VALUES ($1,$2,$3,$4,$5) ON CONFLICT (source_quotation_id) DO NOTHING`,
    [opportunityId,grant.requestId,grant.revision,grant.category,key.id],
  );
  const { rows: [result] } = await client.query<{ stored: boolean }>(
    `WITH stored AS (
      INSERT INTO anonymous_offer_version
        (offer_id,version,source_quotation_id,policy_version,terms,quantity,customer_unit_minor,customer_charge_minor,
         supplier_total_minor,submitter_auth_generation,membership_auth_generation,valid_until,publication_sequence,publication_state)
      SELECT id,$2,$1,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13 FROM anonymous_offer
      WHERE source_quotation_id = $1 AND $11::timestamptz > clock_timestamp()
      ON CONFLICT (offer_id,version) DO NOTHING RETURNING 1
     ) SELECT EXISTS (SELECT 1 FROM stored) OR (
       $13 = 'released' AND EXISTS (
         SELECT 1 FROM anonymous_offer_version WHERE (source_quotation_id,version,policy_version) = ($1,$2,$3)
           AND valid_until > clock_timestamp()
       )
     ) AS stored`,
    [key.id,key.version,policy,terms,price.quantity,price.unitPriceMinor,price.chargeMinor,price.totalMinor,
      authority.account,authority.membership,validUntil,sequence,state],
  );
  if (!result?.stored) throw new FoundationError("conflict", "The quotation expired before publication.");
}

export async function evaluateSubmittedQuotation(client: PoolClient, key: PublicationKey, opportunityId: string, grant: Grant,
  authority: SubmissionAuthority, offer: QuotationOffer, price: QuotationPrice, validUntil: Date, today: string) {
  const hotel = hotelQuotationPublicationEnabled() ? grant.hotel : undefined;
  const policy = hotel ? hotelOfferPolicy : grant.tour ? tourOfferPolicy : automaticOfferPolicy;
  const decision = evaluateAnonymousTerms(grant.projection, offer, price, today, hotel, grant.tour);
  if (!decision.offer) {
    await recordPublicationDecision(client, key, 1, "held", decision.reason, undefined, policy);
    return;
  }
  await recordPublicationDecision(client, key, 1, "published", null, undefined, policy);
  await persistPublicOffer(client, key, opportunityId, grant, authority, decision.offer, price, validUntil, 1, "published", policy);
}
