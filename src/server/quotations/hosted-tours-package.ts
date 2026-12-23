import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { consumerQuotationCategories } from "@/config/category-capabilities";
import { maxQuotationMinor, maxQuotationVersions, quotationRevisionStatus } from "@/features/quotations/contract";
import { coversPackage, packageDraft, reviewPackage, type PackageDraft, type PackageTerms } from "@/features/quotations/package";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import { FoundationConfigError } from "@/server/database/environment-config";
import { actorSessionMeta, FoundationError, requirePlatformAccess, withActor, type Actor } from "@/server/auth/authorization";
import { hostedToursAuthorityParameters, hostedToursIssuancePilot, hostedToursSupplierBindings,
  revalidateHostedToursCandidate, type CandidateBinding, type IssuancePilot } from "@/server/opportunities/hosted-tours-issuance";
import { projectPackage } from "@/server/opportunities/packages";
import { requireOpportunityOrigin } from "@/server/opportunities/policy";
import { unavailable } from "@/server/opportunities/requests";
import { lockOrganization, type Organization } from "@/server/organizations/policy";
import { hostedToursQuotationPublicationEnabled } from "./publication-policy";

export function hostedToursQuotationPilot() {
  if (process.env.GHUMIOO_HOSTED_TOURS_QUOTATION_ENABLED !== "true") return;
  try {
    return hostedToursIssuancePilot();
  } catch (error) {
    if (!(error instanceof FoundationConfigError)) throw error;
  }
}

export function quotationAuthority(client: PoolClient, actor: Actor, pilot: IssuancePilot) {
  const session = actorSessionMeta(client, actor);
  if (!session) throw unavailable();
  return [session.sessionId, ...hostedToursAuthorityParameters(pilot)];
}

function assertPilotCurrent(pilot: IssuancePilot) {
  if (hostedToursQuotationPilot()?.fingerprint !== pilot.fingerprint) throw unavailable();
}

type StoredVersion = PackageTerms & {
  version: number; sourceEditVersion: number; submittedAt: string; validUntil: string; withdrawnAt: string | null;
  submissionLive: boolean; publication: "published" | "held" | "released" | "rejected";
};
type StoredQuotation = {
  draft: PackageDraft | null; review: PackageTerms | null; editVersion: number; reviewExpiresAt: string | null;
  updatedAt: string; publicationLive: boolean; versions: StoredVersion[];
};

async function loadQuotation(client: PoolClient, org: string, opportunity: string, authority: unknown[], preparingWrite: boolean) {
  const { rows: [row] } = await client.query<{ result: Partial<StoredQuotation> }>(
    "SELECT result FROM public.read_hosted_tours_package_quotation($1,$2,$3,$4,$5,$6,$7)",
    [org,opportunity,...authority,preparingWrite],
  );
  return row?.result;
}

export async function hostedToursPackageQuotation(client: PoolClient, actor: Actor, org: Organization, pilot: IssuancePilot, id: string, preparingWrite = false) {
  const [binding] = await hostedToursSupplierBindings(client,actor,org,pilot,id);
  if (!binding) return;
  const scope = await revalidateHostedToursCandidate(client,org,pilot,binding,binding.location_id);
  if (!scope) return;
  const authority = quotationAuthority(client,actor,pilot);
  const record = await loadQuotation(client,org.id,id,authority,preparingWrite);
  if (!record) return;
  const { rows: [clock] } = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
  assertPilotCurrent(pilot);
  const expiresAt = binding.expires_at;
  if (!clock || expiresAt <= clock.now) return;
  const { now } = clock;
  const services = (terms: PackageTerms) => scope.services.map(({ id,category }) => ({
    category, availability: terms.availability[id], allocation: terms.allocations?.[id],
  }));
  const reviewExpiry = record.reviewExpiresAt && new Date(record.reviewExpiresAt);
  return {
    scope, record, authority,
    quote: {
      hosted: true as const, expiresAt, package: projectPackage(scope), closed:false, accepted:null, response:null,
      editVersion:record.editVersion, draft:record.draft, updatedAt:record.updatedAt ? new Date(record.updatedAt) : undefined,
      review: record.review && reviewExpiry && reviewExpiry > now && reviewExpiry <= expiresAt
        ? { totalMinor:record.review.totalMinor, services:services(record.review), validUntil:reviewExpiry } : null,
      versions:(record.versions ?? []).map((row,index) => {
        const validUntil = new Date(row.validUntil);
        const withdrawnAt = row.withdrawnAt ? new Date(row.withdrawnAt) : null;
        const status = quotationRevisionStatus({ validUntil,withdrawnAt },now,index===0);
        return { version:row.version,totalMinor:row.totalMinor,services:services(row),validUntil,withdrawnAt,
          submittedAt:new Date(row.submittedAt),status,publication:row.publication,
          published:index===0 && status==="Submitted" && row.submissionLive && Boolean(record.publicationLive) && hostedToursQuotationPublicationEnabled()
            && (row.publication==="published" || row.publication==="released") };
      }),
    },
  };
}

type Command = { intent: "start" } |
  { intent: "save" | "review"; editVersion: number; draft: PackageDraft } |
  { intent: "submit"; editVersion: number; complete: true } |
  { intent: "revise" | "withdraw"; editVersion: number; version: number };

export async function writeHostedToursPackageQuotation(
  client: PoolClient, actor: Actor, org: Organization, pilot: IssuancePilot, id: string, command: Command,
) {
  const current = await hostedToursPackageQuotation(client,actor,org,pilot,id,true);
  if (!current) throw unavailable();
  await limitAccountOperation(client,actor.id,"supplier_quotation_write",40,"Too many quotation changes. Try again in a minute.");
  const { scope,record,authority } = current;
  let draft: PackageDraft | undefined;
  if ("draft" in command) {
    draft = command.draft;
    if (!coversPackage(draft,scope.services)) throw new FoundationError("invalid","Include every service from the granted package exactly once.");
    if (command.intent === "review") {
      const review = reviewPackage(draft,scope.services);
      if (typeof review === "string") throw new FoundationError("invalid",review);
    }
  } else if (command.intent === "start" || command.intent === "revise") {
    draft = packageDraft(scope.services,command.intent === "revise" ? record.versions?.[0] : undefined);
  }
  const allowPublication = hostedToursQuotationPublicationEnabled();
  const { rows: [row] } = await client.query<{ result: string }>(
    "SELECT public.write_hosted_tours_package_quotation($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS result",
    [org.id,id,...authority,command.intent,"editVersion" in command ? command.editVersion : null,
      "version" in command ? command.version : null,draft ?? null,allowPublication],
  );
  assertPilotCurrent(pilot);
  if (command.intent === "submit" && allowPublication !== hostedToursQuotationPublicationEnabled()) throw unavailable();
  if (row?.result === "ok") return;
  if (row?.result === "invalid") throw new FoundationError("invalid","Check the package quotation fields.");
  if (row?.result === "conflict") throw new FoundationError("conflict","This quotation changed or its review expired. Reload to continue from the saved version.");
  throw unavailable();
}

const packageProjection = z.strictObject({
  currency:z.literal("NPR"), totalMinor:z.number().int().min(1).max(maxQuotationMinor),
  services:z.array(z.strictObject({
    category:z.enum(consumerQuotationCategories), availability:z.enum(["confirmed","conditional"]),
    allocation:z.number().int().min(0).max(maxQuotationMinor).optional(),
  })).min(1).max(4),
});
export const hostedToursOfferSchema = packageProjection.extend({
  reference:z.uuid(), version:z.number().int().min(1).max(maxQuotationVersions), validUntil:z.coerce.date(),
});
const exactOffer = z.strictObject({ request:z.uuid(), reference:z.uuid(), version:z.string().regex(/^[1-9]\d?$/).transform(Number).pipe(hostedToursOfferSchema.shape.version) });

export type ScopedRow = { binding: Omit<CandidateBinding,"expires_at"> & { expires_at:string; location_id:string }; tenant: string };
export async function verifyHostedToursQuotationBinding(client: PoolClient, pilot: IssuancePilot, { binding,tenant }: ScopedRow) {
  const org = await lockOrganization(client,tenant,"read");
  const scope = await revalidateHostedToursCandidate(client,org,pilot,{ ...binding,expires_at:new Date(binding.expires_at) },binding.location_id);
  assertPilotCurrent(pilot);
  return scope;
}

export function readHostedToursPackageOffer(headers: Headers, request: unknown, reference: unknown, version: unknown) {
  const pilot = hostedToursQuotationPilot();
  if (!pilot || !hostedToursQuotationPublicationEnabled()) return null;
  return withActor(headers,async (client,actor,assertSessionCurrent) => {
    const input = exactOffer.safeParse({ request,reference,version });
    if (!input.success || !pilot.travellerIds.includes(actor.id)) throw unavailable();
    const key = input.data;
    const { rows: [row] } = await client.query<ScopedRow & { offer:unknown }>(
      "SELECT * FROM public.read_hosted_tours_package_offer($1,$2,$3,$4,$5,$6,$7)",
      [key.request,key.reference,key.version,...quotationAuthority(client,actor,pilot)],
    );
    if (!row || !await verifyHostedToursQuotationBinding(client,pilot,row) || !hostedToursQuotationPublicationEnabled()) throw unavailable();
    const offer = hostedToursOfferSchema.safeParse(row.offer);
    if (!offer.success || offer.data.validUntil <= new Date()) throw unavailable();
    await assertSessionCurrent();
    return offer.data;
  });
}

const exceptionInput = z.strictObject({ reference:z.uuid(),version:hostedToursOfferSchema.shape.version,command:z.enum(["release","reject"]) });
const exceptionResult = z.strictObject({
  reference:z.uuid(),version:hostedToursOfferSchema.shape.version,validUntil:z.coerce.date(),terms:packageProjection.nullable(),state:z.literal("held"),
});

export async function canReviewHostedToursPackages(client: PoolClient, actor: Actor) {
  const pilot = hostedToursQuotationPilot();
  const session = actorSessionMeta(client,actor);
  if (!pilot || !session) return false;
  const { rows:[row] } = await client.query<{ allowed:boolean }>(
    "SELECT public.hosted_tours_quote_exception_actor($1,$2)=$3 AS allowed",
    [session.sessionId,pilot.generation,actor.id],
  );
  return row?.allowed === true;
}

export function hostedToursPackageExceptions(headers: Headers, input?: unknown) {
  const pilot = hostedToursQuotationPilot();
  if (!pilot) throw unavailable();
  if (input !== undefined) requireOpportunityOrigin(headers);
  return withActor(headers,async (client,actor,assertSessionCurrent) => {
    const command = input === undefined ? undefined : exceptionInput.safeParse(input);
    if (command && !command.success) throw unavailable();
    const target = command?.data;
    await requirePlatformAccess(client,actor,{ assurance:"recent" });
    const allowPublication = hostedToursQuotationPublicationEnabled();
    const { rows } = await client.query<ScopedRow & { result:unknown }>(
      "SELECT * FROM public.hosted_tours_package_exception($1,$2,$3,$4,$5,$6,$7,$8)",
      [target?.reference ?? null,target?.version ?? null,...quotationAuthority(client,actor,pilot),
        target?.command ?? "list",allowPublication],
    );
    if (!rows.length) throw unavailable();
    const results = [];
    for (const row of rows) {
      const result = exceptionResult.safeParse(row.result);
      if (result.success && await verifyHostedToursQuotationBinding(client,pilot,row)) results.push(result.data);
    }
    if (target && (!results.length || (target.command === "release" && !hostedToursQuotationPublicationEnabled()))) throw unavailable();
    await requirePlatformAccess(client,actor,{ assurance:"recent" });
    await assertSessionCurrent();
    return results;
  });
}
