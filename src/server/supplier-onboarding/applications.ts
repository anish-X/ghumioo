import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import {
  applicantActions, applicationLabels, applicationSchema, applicationSubmissionIssue, blankApplication, canEditApplication,
  reviewActions, type ApplicationAction, type ApplicationDraft, type ApplicationStatus,
} from "@/features/supplier-onboarding/application";
import { limitAccountOperation } from "@/server/accounts/operation-limit";
import {
  FoundationError, requirePlatformAccess, requireUnconflictedOperator, withActor, type Actor, type PlatformAccessOptions,
} from "@/server/auth/authorization";
import { requireVerifiedContacts } from "@/server/auth/contact-authorization";
import { audit } from "@/server/database/audit";
import { insertSupplierOrganization } from "@/server/organizations/administration";
import { parse } from "@/server/organizations/policy";
import { supplierSubmissionEnabled } from "./config";

const idSchema = z.uuid();
const versionSchema = z.number().int().min(1).max(2_147_483_646);
const reviewInput = z.strictObject({
  action: z.enum(reviewActions),
  version: versionSchema,
  feedback: z.string().trim().max(1000).refine((value) => !value.includes("\0")),
});
const emailSafeQueuePage = z.strictObject({
  search: z.string().trim().max(100).refine((value) => !value.includes("\0")),
  status: z.union([z.literal(""), z.enum(Object.keys(applicationLabels).filter((status) => status !== "draft"))]),
  offset: z.number().int().min(0).max(10_000),
});

const transitions = {
  submit: { from: ["draft", "action_required"], to: "submitted" },
  withdraw: { from: ["draft", "submitted", "under_review", "action_required"], to: "withdrawn" },
  begin_review: { from: ["submitted"], to: "under_review" },
  request_corrections: { from: ["under_review"], to: "action_required" },
  approve: { from: ["under_review"], to: "approved" },
  reject: { from: ["under_review"], to: "rejected" },
} satisfies Record<ApplicationAction, { from: ApplicationStatus[]; to: ApplicationStatus }>;

type ApplicationRecord = {
  id: string;
  applicantId: string;
  organizationId: string | null;
  status: ApplicationStatus;
  revision: number;
  version: number;
  updatedAt: Date;
};
type HistoryEntry = {
  version: number;
  action: ApplicationAction;
  feedback: string;
  occurredAt: Date;
};
export type ApplicationSnapshot = ApplicationRecord & { draft: ApplicationDraft; history: HistoryEntry[] };

const missing = () => new FoundationError("missing", "This supplier application is unavailable.");
const stale = () => new FoundationError("conflict", "This application changed. Reload to see the latest revision before continuing.");
const names = `a.id, a.applicant_id AS "applicantId", a.organization_id AS "organizationId",
  a.status, a.revision, a.version, a.updated_at AS "updatedAt"`;

async function applicationRecord(
  client: PoolClient,
  id: string,
  actor: Actor,
  review: boolean,
  lock: boolean,
  access?: PlatformAccessOptions,
) {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw missing();
  if (review) {
    await requirePlatformAccess(client, actor, access);
    await requireUnconflictedOperator(client, actor);
  }
  const { rows: [app] } = await client.query<ApplicationRecord>(
    `SELECT ${names} FROM supplier_application a
     WHERE a.id = $1 AND ${review ? "a.applicant_id <> $2 AND a.status <> 'draft' AND EXISTS (SELECT 1 FROM supplier_application_event WHERE application_id = a.id AND action = 'submit')" : "a.applicant_id = $2"}
     ${lock ? "FOR UPDATE" : "FOR SHARE"}`,
    [parsed.data, actor.id],
  );
  if (!app) throw missing();
  if (review && app.organizationId) await requireUnconflictedOperator(client, actor, app.organizationId);
  return app;
}

export async function applicationRevision(client: PoolClient, id: string, revision: number) {
  const { rows: [row] } = await client.query<{ draft: ApplicationDraft }>(
    `SELECT r.content || jsonb_build_object(
        'legalName', r.business_name,
        'categories', coalesce((SELECT jsonb_agg(s.value ORDER BY s.value) FROM supplier_application_scope s
          WHERE (s.application_id, s.revision) = (r.application_id, r.revision) AND s.kind = 'category'), '[]'),
        'destinations', coalesce((SELECT jsonb_agg(s.value ORDER BY s.value) FROM supplier_application_scope s
          WHERE (s.application_id, s.revision) = (r.application_id, r.revision) AND s.kind = 'destination'), '[]')
      ) AS draft FROM supplier_application_revision r WHERE r.application_id = $1 AND r.revision = $2`,
    [id, revision],
  );
  if (!row) throw missing();
  return row.draft;
}

async function writeRevision(client: PoolClient, id: string, revision: number, draft: ApplicationDraft) {
  const { legalName, categories, destinations, ...content } = draft;
  await client.query(
    "INSERT INTO supplier_application_revision (application_id, revision, business_name, content) VALUES ($1, $2, $3, $4)",
    [id, revision, legalName, content],
  );
  await client.query(
    `INSERT INTO supplier_application_scope (application_id, revision, kind, value)
     SELECT $1::uuid, $2::integer, 'category', value FROM unnest($3::text[]) AS value
     UNION ALL SELECT $1::uuid, $2::integer, 'destination', value FROM unnest($4::text[]) AS value`,
    [id, revision, categories, destinations],
  );
}

async function snapshot(client: PoolClient, app: ApplicationRecord, revision = app.revision) {
  const draft = await applicationRevision(client, app.id, revision);
  const { rows: history } = await client.query<HistoryEntry>(
    `SELECT version, action, feedback, occurred_at AS "occurredAt" FROM supplier_application_event
     WHERE application_id = $1 ORDER BY version DESC`, [app.id],
  );
  return { ...app, draft, history };
}

export function listApplicantApplications(headers: Headers) {
  return withActor(headers, async (client, actor) => {
    const { rows } = await client.query<ApplicationRecord & { businessName: string }>(
      `SELECT ${names}, r.business_name AS "businessName" FROM supplier_application a
       JOIN supplier_application_revision r ON (r.application_id, r.revision) = (a.id, a.revision)
       WHERE a.applicant_id = $1
       ORDER BY (a.status IN ('draft', 'submitted', 'under_review', 'action_required')) DESC, a.updated_at DESC, a.id LIMIT 100`,
      [actor.id],
    );
    return rows;
  });
}

export function readApplicantApplication(headers: Headers, id: string) {
  return withActor(headers, async (client, actor) => snapshot(client, await applicationRecord(client, id, actor, false, false)));
}

export function createApplication(headers: Headers) {
  return withActor(headers, async (client, actor) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`supplier-applicant:${actor.id}`]);
    const { rows: [existing] } = await client.query<{ id: string }>(
      "SELECT id FROM supplier_application WHERE applicant_id = $1 AND status IN ('draft', 'submitted', 'under_review', 'action_required')",
      [actor.id],
    );
    if (existing) return existing.id;
    await limitAccountOperation(client, actor.id, "supplier_application_create", 4, "Too many applications were started. Try again in a minute.");
    const { rows: [created] } = await client.query<{ id: string }>(
      "INSERT INTO supplier_application (applicant_id) VALUES ($1) RETURNING id", [actor.id],
    );
    if (!created) throw new Error("Supplier application insert returned no row.");
    await writeRevision(client, created.id, 1, blankApplication());
    return created.id;
  });
}

export function saveApplication(headers: Headers, id: string, version: unknown, value: unknown) {
  return withActor(headers, async (client, actor) => {
    const app = await applicationRecord(client, id, actor, false, true);
    if (app.version !== parse(versionSchema, version)) throw stale();
    if (!canEditApplication(app.status)) throw new FoundationError("conflict", "This application is currently read-only.");
    if (app.revision === 1000) throw new FoundationError("limited", "This application reached its revision limit.");
    const validation = applicationSchema.safeParse(value);
    if (!validation.success) throw new FoundationError("invalid", validation.error.issues[0]?.message ?? "Check the application fields.");
    const draft = validation.data;
    await limitAccountOperation(client, actor.id, "supplier_application_save", 40, "Too many changes. Try again in a minute.");
    const revision = app.revision + 1;
    await writeRevision(client, app.id, revision, draft);
    await client.query(`UPDATE supplier_application SET revision = $2, version = version + 1, updated_at = clock_timestamp() WHERE id = $1`, [app.id, revision]);
    return { version: app.version + 1, draft };
  });
}

export function listReviewApplications(headers: Headers, input: unknown) {
  return withActor(headers, async (client, actor) => {
    await requirePlatformAccess(client, actor, { factor: "webauthn-or-totp" });
    await requireUnconflictedOperator(client, actor);
    const { search, status, offset } = parse(emailSafeQueuePage, input);
    const { rows } = await client.query<Pick<ApplicationRecord, "id" | "status" | "updatedAt"> & { businessName: string }>(
      `SELECT a.id, a.status, a.updated_at AS "updatedAt", r.business_name AS "businessName" FROM supplier_application a
       JOIN supplier_application_revision r ON r.application_id = a.id AND r.revision = (
         SELECT revision FROM supplier_application_event WHERE application_id = a.id AND action = 'submit' ORDER BY version DESC LIMIT 1
       )
       WHERE a.applicant_id <> $1
         AND NOT EXISTS (SELECT 1 FROM organization_membership m WHERE m.user_id = $1 AND m.organization_id = a.organization_id)
         AND ($2 = '' OR a.status = $2) AND ($3 = '' OR strpos(lower(r.business_name), lower($3)) > 0)
       ORDER BY a.updated_at DESC, a.id LIMIT 26 OFFSET $4`, [actor.id, status, search, offset],
    );
    return { rows: rows.slice(0, 25), hasNext: rows.length > 25 && offset < 10_000 };
  });
}

async function submittedApplicationRevision(client: PoolClient, id: string) {
  const { rows: [submitted] } = await client.query<{ revision: number }>(
    "SELECT revision FROM supplier_application_event WHERE application_id = $1 AND action = 'submit' ORDER BY version DESC LIMIT 1", [id],
  );
  if (!submitted) throw missing();
  return submitted.revision;
}

export async function documentApplicationScope(client: PoolClient, actor: Actor, id: string, reviewer: boolean, write: boolean) {
  const app = await applicationRecord(client, id, actor, reviewer, write, { assurance: "recent" });
  return { ...app, documentRevision: reviewer ? await submittedApplicationRevision(client, app.id) : app.revision };
}

export function readReviewApplication(headers: Headers, id: string) {
  return withActor(headers, async (client, actor) => {
    const app = await applicationRecord(client, id, actor, true, false);
    const { rows: [applicant] } = await client.query<{ email: string; name: string; status: string; verified: boolean }>(
      'SELECT email, name, status, "emailVerified" AS verified FROM "user" WHERE id = $1', [app.applicantId],
    );
    if (!applicant) throw missing();
    const reviewedRevision = await submittedApplicationRevision(client, app.id);
    return { ...await snapshot(client, app, reviewedRevision), applicant, reviewedRevision };
  });
}

async function applyTransition(client: PoolClient, actor: Actor, app: ApplicationRecord, action: ApplicationAction, expected: number, feedback: string) {
  if (app.version !== expected) {
    const { rowCount } = await client.query(
      "SELECT 1 FROM supplier_application_event WHERE application_id = $1 AND version = $2 AND actor_id = $3 AND action = $4 AND feedback = $5",
      [app.id, expected + 1, actor.id, action, feedback],
    );
    if (rowCount) return app.id;
    throw stale();
  }
  const transition = transitions[action];
  const allowed: readonly ApplicationStatus[] = transition.from;
  if (!allowed.includes(app.status)) throw new FoundationError("conflict", "This action is no longer available for the application’s current status.");

  if (action === "submit") {
    if (!supplierSubmissionEnabled(app.id)) throw new FoundationError("forbidden", "Supplier application submission is currently closed for this application.");
    await requireVerifiedContacts(client, actor);
    const issue = applicationSubmissionIssue(await applicationRevision(client, app.id, app.revision));
    if (issue) throw new FoundationError("invalid", issue);
    await limitAccountOperation(client, actor.id, "supplier_application_submit", 4, "Too many submissions. Try again in a minute.");
  }

  let organizationId: string | undefined;
  if (action === "approve") {
    const { rowCount } = await client.query(
      'SELECT 1 FROM "user" WHERE id = $1 AND status = \'active\' AND "emailVerified" FOR SHARE',
      [app.applicantId],
    );
    if (!rowCount) throw new FoundationError("invalid", "The applicant needs an active, verified account before approval.");
    const draft = await applicationRevision(client, app.id, app.revision);
    organizationId = await insertSupplierOrganization(client, actor, app.applicantId, {
      businessName: draft.legalName, displayName: draft.tradingName || draft.legalName,
    }, true);
  }
  await client.query(
    "UPDATE supplier_application SET status = $2, version = version + 1, organization_id = $3, updated_at = clock_timestamp() WHERE id = $1",
    [app.id, transition.to, organizationId ?? null],
  );
  await client.query(
    `INSERT INTO supplier_application_event (application_id, version, revision, actor_id, action, from_status, to_status, feedback)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [app.id, app.version + 1, app.revision, actor.id, action, app.status, transition.to, feedback],
  );
  await audit(client, actor, {
    type: "supplier_application", action, id: app.id, organizationId,
    metadata: { from: app.status, to: transition.to, revision: app.revision, version: app.version + 1 },
  });
  return app.id;
}

export function changeApplicantApplication(headers: Headers, id: string, operation: unknown, version: unknown) {
  return withActor(headers, async (client, actor) => {
    const app = await applicationRecord(client, id, actor, false, true);
    return applyTransition(client, actor, app, parse(z.enum(applicantActions), operation), parse(versionSchema, version), "");
  });
}

export function reviewApplication(headers: Headers, id: string, input: unknown) {
  return withActor(headers, async (client, actor) => {
    const { action, version, feedback } = parse(reviewInput, input, "Check the review action and feedback.");
    const highRisk = action === "approve" || action === "reject";
    const app = await applicationRecord(client, id, actor, true, true, highRisk ? { assurance: "recent" } : undefined);
    if (action !== "begin_review" && feedback.length < 8) throw new FoundationError("invalid", "Enter at least eight characters of feedback for the applicant.");
    await limitAccountOperation(client, actor.id, "supplier_application_review", 30, "Too many review actions. Try again in a minute.");
    return applyTransition(client, actor, app, action, version, feedback);
  });
}
