import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { checkDraftScope, draftSchema, emptyQuotation, maxQuotationVersions, offerSchema, quotationRevisionStatus, reviseQuotation, validateQuotation, type QuotationPrice } from "@/features/quotations/contract";
import { isPilotOfferCategory } from "@/features/quotations/customer-comparison";
import { initialTourTerms, tourReconfirmation, tourStandardTerms } from "@/features/quotations/tour";
import { hotelReconfirmation, hotelStandardTerms, initialHotelDraft } from "@/features/quotations/hotel";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import { FoundationError, withActor } from "@/server/auth/authorization";
import { requireVerifiedContacts } from "@/server/auth/contact-authorization";
import { audit } from "@/server/database/audit";
import { requireOpportunityOrigin } from "@/server/opportunities/policy";
import { unavailable } from "@/server/opportunities/requests";
import { parse } from "@/server/organizations/policy";
import { quotationScope } from "./authorization";
import { evaluateSubmittedQuotation, submissionAuthority, type PublicationState } from "./automatic-publication";
import { automaticQuotationPublicationEnabled, hotelQuotationPublicationEnabled } from "./publication-policy";

const identifiers = z.strictObject({ organizationId: z.uuid(), opportunityId: z.uuid() });
const editVersion = z.number().int().min(1).max(2_147_483_646);
const revisionVersion = z.number().int().min(1).max(maxQuotationVersions);
const editCommand = { ...identifiers.shape, editVersion };
const commandSchema = z.discriminatedUnion("intent", [
  identifiers.extend({ intent: z.literal("start") }),
  z.strictObject({ ...editCommand, intent: z.enum(["save", "review"]), draft: draftSchema }),
  z.strictObject({ ...editCommand, intent: z.literal("submit") }),
  z.strictObject({ ...editCommand, intent: z.enum(["revise", "withdraw"]), version: revisionVersion }),
]);

type QuotationRow = { id: string; editVersion: number; draft: unknown; reviewExpiresAt: Date | null; updatedAt: Date };
type RevisionRow = {
  version: number; sourceEditVersion: number; offer: unknown; quantity: number;
  unitPrice: string; charge: string; subtotal: string; total: string;
  submittedAt: Date; validUntil: Date; withdrawnAt: Date | null;
  publication: "publish" | "hold" | "reject" | "unpublish" | null;
  automaticPublication: PublicationState | null;
  submissionLive: boolean;
};

async function quotationRow(client: PoolClient, opportunityId: string, organizationId: string, lock: "edit" | "read") {
  const { rows: [quote] } = await client.query<QuotationRow>(
    `SELECT id, edit_version AS "editVersion", draft, review_expires_at AS "reviewExpiresAt", updated_at AS "updatedAt"
     FROM supplier_quotation WHERE opportunity_id = $1 AND organization_id = $2 ${lock === "edit" ? "FOR UPDATE" : "FOR SHARE"}`, [opportunityId, organizationId],
  );
  return quote;
}

async function revisionRows(client: PoolClient, quotationId: string) {
  const { rows } = await client.query<RevisionRow>(
    `SELECT r.version, r.source_edit_version AS "sourceEditVersion", r.offer, r.quantity,
       r.unit_price_minor AS "unitPrice", r.charge_minor AS charge, r.subtotal_minor AS subtotal, r.total_minor AS total,
       r.submitted_at AS "submittedAt", r.valid_until AS "validUntil", w.withdrawn_at AS "withdrawnAt",
       (SELECT decision FROM anonymous_offer_review d WHERE (d.source_quotation_id, d.source_version) = (r.quotation_id, r.version)
         ORDER BY (decision = 'unpublish') DESC LIMIT 1) AS publication,
       (SELECT d.state FROM quotation_publication_event d WHERE (d.quotation_id,d.version) = (r.quotation_id,r.version)
         ORDER BY d.sequence DESC LIMIT 1) AS "automaticPublication",
       EXISTS (
         SELECT 1 FROM supplier_quotation q JOIN organization_membership m ON m.organization_id = q.organization_id
         JOIN "user" u ON u.id = m.user_id
         WHERE q.id = r.quotation_id AND u.id = r.submitted_by AND u.status = 'active' AND u."emailVerified"
           AND m.status = 'active' AND m.role IN ('owner','admin')
           AND (u.decision_auth_generation,m.decision_auth_generation) =
               (r.submission_auth_generation,r.submission_membership_generation)
       ) AS "submissionLive"
     FROM supplier_quotation_revision r LEFT JOIN supplier_quotation_withdrawal w USING (quotation_id, version)
     WHERE r.quotation_id = $1 ORDER BY r.version DESC`, [quotationId],
  );
  return rows;
}

function revisionPrice(row: RevisionRow): QuotationPrice {
  // Migration bounds make each bigint safe to convert for presentation.
  return { quantity: row.quantity, unitPriceMinor: Number(row.unitPrice), chargeMinor: Number(row.charge),
    subtotalMinor: Number(row.subtotal), totalMinor: Number(row.total) };
}

function draftValue(quote: QuotationRow) {
  return quote.draft === null ? null : parse(draftSchema, quote.draft, "This quotation draft is unavailable.");
}

async function quotationClock(client: PoolClient, deadline: Date) {
  const { rows: [clock] } = await client.query<{ now: Date; today: string }>(
    `SELECT statement_timestamp() AS now, to_char(statement_timestamp() AT TIME ZONE 'Asia/Kathmandu', 'YYYY-MM-DD') AS today`,
  );
  if (!clock || clock.now >= deadline) throw unavailable();
  return clock;
}

export function readQuotation(headers: Headers, org: unknown, opportunity: unknown) {
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const { organizationId, opportunityId } = parse(identifiers, { organizationId: org, opportunityId: opportunity });
    const { organization, projection, matchingLocation, expiresAt, hotel, tour } = await quotationScope(client, actor, organizationId, opportunityId);
    // Read the header and revisions under a shared quote lock to render one state.
    const quote = await quotationRow(client, opportunityId, organizationId, "read");
    const { now, today } = await quotationClock(client, expiresAt);
    const draft = quote ? draftValue(quote) : null;
    const review = draft && quote?.reviewExpiresAt && quote.reviewExpiresAt > now && quote.reviewExpiresAt <= expiresAt
      ? validateQuotation(projection, draft, today, hotel?.guests) : null;
    const rows = quote ? await revisionRows(client, quote.id) : [];
    await assertSessionCurrent();
    return {
      organization, projection, matchingLocation, expiresAt, today, draft, hotel, tour,
      editVersion: quote?.editVersion, updatedAt: quote?.updatedAt,
      review: review?.offer && quote?.reviewExpiresAt ? { offer: review.offer, price: review.price, validUntil: quote.reviewExpiresAt } : null,
      revisions: rows.map((row, index) => ({
        version: row.version, offer: parse(offerSchema, row.offer, "This quotation version is unavailable."), price: revisionPrice(row),
        status: quotationRevisionStatus(row, now, index === 0),
        publication: !isPilotOfferCategory(projection.category) && !hotel && !tour ? null : row.automaticPublication
          ? index !== 0 || row.withdrawnAt || row.validUntil <= now || !row.submissionLive || !automaticQuotationPublicationEnabled() ? "Publication closed"
            : row.automaticPublication === "held" ? "Submitted and under review"
            : row.automaticPublication === "rejected" ? "Correction required"
              : ["published","released"].includes(row.automaticPublication)
                ? "Submitted and available to customer" : "Publication closed"
          : row.publication === "publish" ? (index === 0 && !row.withdrawnAt && row.validUntil > now ? "Published" : "Publication closed")
          : row.publication ? "Not published" : automaticQuotationPublicationEnabled() ? "Private submission" : "Awaiting Ghumioo review",
        submittedAt: row.submittedAt, validUntil: row.validUntil, withdrawnAt: row.withdrawnAt,
      })),
    };
  });
}

function startDraft(grant: Awaited<ReturnType<typeof quotationScope>>) {
  const draft = emptyQuotation(grant.projection);
  if (grant.tour && automaticQuotationPublicationEnabled()) return { ...draft, tour: initialTourTerms, terms: tourStandardTerms,
    availabilityConditions: grant.projection.dates.mode === "flexible" ? tourReconfirmation : "" };
  if (!grant.hotel || !hotelQuotationPublicationEnabled()) return draft;
  return { ...draft, hotel: initialHotelDraft, terms: hotelStandardTerms,
    availabilityConditions: grant.projection.dates.mode === "flexible" ? hotelReconfirmation : "" };
}

const stale = () => new FoundationError("conflict", "This quotation changed in another session. Reload to continue from the saved version.");

async function updateDraft(client: PoolClient, id: string, draft: unknown, expiry: Date | null = null) {
  await client.query(
    `UPDATE supplier_quotation SET draft = $2, review_expires_at = $3, edit_version = edit_version + 1, updated_at = clock_timestamp() WHERE id = $1`,
    [id, draft, expiry],
  );
}

export function writeQuotation(headers: Headers, input: unknown) {
  requireOpportunityOrigin(headers);
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const command = parse(commandSchema, input, "Check the quotation fields.");
    const { organizationId, opportunityId, intent } = command;
    const grant = await quotationScope(client, actor, organizationId, opportunityId);
    await limitAccountOperation(client, actor.id, "supplier_quotation_write", 40, "Too many quotation changes. Try again in a minute.");
    const quote = await quotationRow(client, opportunityId, organizationId, "edit");
    // A competing session can hold the quotation lock until after the grant expires.
    const clock = await quotationClock(client, grant.expiresAt);
    await assertSessionCurrent();
    const record = (id: string, action: "created" | "draft_saved" | "reviewed" | "submitted" | "revised" | "withdrawn", version?: number) =>
      audit(client, actor, { type: "supplier_quotation", action, id, organizationId, metadata: { category: grant.projection.category, ...(version ? { version } : {}) } });

    if (intent === "start") {
      if (quote) return {};
      const { rows: [created] } = await client.query<{ id: string }>(
        `INSERT INTO supplier_quotation (opportunity_id, organization_id, request_id, request_revision, category_id,
           application_id, application_revision, created_by, draft)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (opportunity_id) DO NOTHING RETURNING id`,
        [opportunityId, organizationId, grant.requestId, grant.revision, grant.category, grant.applicationId, grant.applicationRevision, actor.id, startDraft(grant)],
      );
      if (created) await record(created.id, "created");
      return {};
    }
    if (!quote) throw unavailable();
    const draft = draftValue(quote);

    if (intent === "save" || intent === "review") {
      if (!draft || quote.editVersion !== command.editVersion) throw stale();
      if (!checkDraftScope(grant.projection, command.draft)) throw new FoundationError("invalid", "The quotation must cover the granted service and quantity.");
      const checked = intent === "review" ? validateQuotation(grant.projection, command.draft, clock.today, grant.hotel?.guests) : null;
      if (checked?.errors) return { errors: checked.errors };
      const expiry = checked ? new Date(Math.min(+grant.expiresAt, +clock.now + Number(command.draft.validityHours) * 3_600_000)) : null;
      await updateDraft(client, quote.id, command.draft, expiry);
      await record(quote.id, intent === "review" ? "reviewed" : "draft_saved");
      return {};
    }

    const rows = await revisionRows(client, quote.id);
    const latest = rows[0];
    if (intent === "submit" && rows.some((row) => row.sourceEditVersion === command.editVersion)) return {};
    if (intent === "withdraw" && rows.some((row) => row.version === command.version && row.withdrawnAt)) return {};
    if (quote.editVersion !== command.editVersion) throw stale();

    if (intent === "submit") {
      await requireVerifiedContacts(client, actor);
      if (!draft || !quote.reviewExpiresAt || quote.reviewExpiresAt <= clock.now || quote.reviewExpiresAt > grant.expiresAt) {
        throw new FoundationError("conflict", "Review the draft again before submitting it.");
      }
      const checked = validateQuotation(grant.projection, draft, clock.today, grant.hotel?.guests);
      if (!checked.offer || !checkDraftScope(grant.projection, draft)) throw new FoundationError("invalid", "Review the quotation fields again before submission.");
      const version = (latest?.version ?? 0) + 1;
      if (version > maxQuotationVersions) throw new FoundationError("conflict", "This opportunity has reached its quotation version limit.");
      const automatic = automaticQuotationPublicationEnabled();
      const authority = automatic ? await submissionAuthority(client, organizationId, actor.id) : undefined;
      if (automatic && !authority) throw unavailable();
      await assertSessionCurrent();
      const { rowCount } = await client.query(
        `INSERT INTO supplier_quotation_revision (quotation_id, version, source_edit_version, offer, quantity,
           unit_price_minor, charge_minor, submitted_by, valid_until, submission_auth_generation, submission_membership_generation)
         SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz, $10, $11 WHERE $9 > statement_timestamp()`,
        [quote.id, version, quote.editVersion, checked.offer, checked.price.quantity, checked.price.unitPriceMinor,
          checked.price.chargeMinor, actor.id, quote.reviewExpiresAt, authority?.account ?? null, authority?.membership ?? null],
      );
      if (!rowCount) throw new FoundationError("conflict", "The review expired. Review the draft again.");
      if (authority) await evaluateSubmittedQuotation(client, { id: quote.id, version, serviceLineId: grant.serviceLineId },
        opportunityId, grant, authority, checked.offer, checked.price, quote.reviewExpiresAt, clock.today);
      await updateDraft(client, quote.id, null);
      await record(quote.id, "submitted", version);
      return {};
    }

    if (!("version" in command) || !latest || latest.version !== command.version) throw stale();
    if (intent === "revise") {
      await requireVerifiedContacts(client, actor);
      if (draft || latest.version === maxQuotationVersions) throw stale();
      const offer = parse(offerSchema, latest.offer);
      const revised = reviseQuotation(grant.projection, offer, revisionPrice(latest));
      const standard = startDraft(grant);
      // Historical whole-stay prices require explicit re-entry as nightly rates.
      if (standard.tour && !revised.tour) {
        await updateDraft(client, quote.id, { ...revised, tour: standard.tour, unitPrice: "", charge: "", chargeLabel: "" });
      } else await updateDraft(client, quote.id, standard.hotel && !revised.hotel
        ? { ...revised, hotel: standard.hotel, unitPrice: "", charge: "",
          terms: [revised.terms, revised.chargeLabel && `Previous charge: ${revised.chargeLabel}`].filter(Boolean).join("\n").slice(0, 1200), chargeLabel: "" } : revised);
      await record(quote.id, "revised", latest.version);
    } else {
      if (latest.validUntil <= clock.now) throw new FoundationError("conflict", "This quotation has expired.");
      await client.query("INSERT INTO supplier_quotation_withdrawal (quotation_id, version, withdrawn_by) VALUES ($1, $2, $3)", [quote.id, latest.version, actor.id]);
      await updateDraft(client, quote.id, draft);
      await record(quote.id, "withdrawn", latest.version);
    }
    return {};
  });
}
