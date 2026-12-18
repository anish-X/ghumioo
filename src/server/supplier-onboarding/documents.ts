import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { documentCorrections, documentFixtureVariants, documentKinds, type DocumentCorrection, type DocumentKind } from "@/features/supplier-onboarding/documents";
import { canEditApplication } from "@/features/supplier-onboarding/application";
import { FoundationError, withActor, type Actor } from "@/server/auth/authorization";
import { requireVerifiedContacts } from "@/server/auth/contact-authorization";
import { audit } from "@/server/database/audit";
import { parse } from "@/server/organizations/policy";
import { documentApplicationScope } from "./applications";
import { documentDigest, fixtureDocument, fixtureDocumentMime, fixtureDocumentValid, scanFixtureDocument, supplierDocumentFixturesEnabled } from "./document-fixtures";

type Scope = Awaited<ReturnType<typeof documentApplicationScope>>;
type DocumentRow = {
  id: string;
  revision: number;
  kind: DocumentKind;
  category: string | null;
  version: number;
  objectId: string | null;
  mediaType: string;
  byteCount: number;
  digest: Buffer;
  scan: "pending" | "clean" | "blocked" | "failed";
  decision: "approved" | "corrections_requested" | null;
  correctionReason: DocumentCorrection | null;
  expiresAt: Date | null;
  retainUntil: Date;
  expired: boolean;
  retentionDue: boolean;
};

const uuid = z.uuid();
const submission = z.strictObject({
  revision: z.number().int().positive(),
  kind: z.enum(documentKinds),
  category: z.string().max(45).regex(/^[a-z0-9-]*$/u),
  variant: z.enum(documentFixtureVariants),
}).refine(({ kind, category }) => (kind === "operating_licence") === Boolean(category),
  "Choose a category only for an operating licence.");
const review = z.discriminatedUnion("decision", [
  z.strictObject({ decision: z.literal("approved") }),
  z.strictObject({ decision: z.literal("corrections_requested"), reason: z.enum(documentCorrections) }),
]);
const unavailable = () => new FoundationError("missing", "This verification document is unavailable.");
const staleDocument = () => new FoundationError("conflict", "This document or application revision changed. Reload before continuing.");

async function withDocumentScope<T>(headers: Headers, id: string, reviewer: boolean, write: boolean,
  run: (client: PoolClient, actor: Actor, scope: Scope) => Promise<T>) {
  if (!supplierDocumentFixturesEnabled()) throw unavailable();
  return withActor(headers, async (client, actor) => {
    const scope = await documentApplicationScope(client, actor, id, reviewer, write);
    return run(client, actor, scope);
  });
}

async function manifest(client: PoolClient, id: string) {
  return (await client.query<DocumentRow>(
    `SELECT id, application_revision AS revision, kind, category_id AS category, version, object_id AS "objectId",
       media_type AS "mediaType", byte_count AS "byteCount", sha256 AS digest, scan_state AS scan, decision,
       correction_reason AS "correctionReason", expires_at AS "expiresAt", retain_until AS "retainUntil",
       COALESCE(expires_at <= clock_timestamp(), false) AS expired,
       retain_until <= clock_timestamp() AS "retentionDue"
     FROM supplier_application_document WHERE application_id = $1 ORDER BY version DESC, id`,
    [id],
  )).rows;
}

const slot = ({ kind, category }: Pick<DocumentRow, "kind" | "category">) => `${kind}/${category ?? ""}`;

function currentDocuments(rows: DocumentRow[], revision: number) {
  const current = new Map<string, DocumentRow>();
  for (const row of rows) {
    if (row.revision === revision && !current.has(slot(row))) current.set(slot(row), row);
  }
  return current;
}

const live = (row: DocumentRow) => Boolean(row.objectId && !row.expired && !row.retentionDue);
const underReview = (scope: Scope) => scope.status === "under_review";
const applicantCanScan = (scope: Scope) => canEditApplication(scope.status) || scope.status === "submitted" || underReview(scope);
const needsReplacement = (row: DocumentRow) => !live(row) || row.scan === "blocked" || row.scan === "failed" || row.decision === "corrections_requested";

export function readSupplierDocuments(headers: Headers, id: string, reviewer: boolean) {
  return withDocumentScope(headers, id, reviewer, false, async (client, _actor, scope) => {
    const rows = await manifest(client, scope.id);
    const current = currentDocuments(rows, scope.documentRevision);
    return {
      revision: scope.documentRevision,
      canAttach: !reviewer && (canEditApplication(scope.status) ||
        (applicantCanScan(scope) && [...current.values()].some(needsReplacement))),
      canPurge: !reviewer && rows.some(row => row.objectId && row.retentionDue),
      documents: rows.filter(row => !reviewer || row.revision === scope.documentRevision).map(row => {
        const active = current.get(slot(row))?.id === row.id;
        return {
          id: row.id, revision: row.revision, kind: row.kind, category: row.category, version: row.version,
          current: active, scan: row.scan, decision: row.decision, correctionReason: row.correctionReason,
          expiresAt: row.expiresAt, retainUntil: row.retainUntil, purged: !row.objectId, expired: row.expired || row.retentionDue,
          canScan: !reviewer && active && live(row) && row.scan === "pending" && applicantCanScan(scope),
          canOpen: reviewer && active && live(row) && row.scan === "clean" && underReview(scope),
        };
      }),
    };
  });
}

type DocumentAudit = "submitted" | "scanned_clean" | "scanned_blocked" | "scanned_failed" | "opened" | "approved" | "corrections_requested" | "purged";

function record(client: PoolClient, actor: Actor, app: Scope, row: Pick<DocumentRow, "id" | "kind" | "version" | "revision">, action: DocumentAudit) {
  return audit(client, actor, {
    type: "supplier_document", action, id: row.id, organizationId: app.organizationId ?? undefined,
    metadata: { applicationId: app.id, revision: row.revision, kind: row.kind, version: row.version },
  });
}

export function submitSupplierDocument(headers: Headers, id: string, input: unknown) {
  return withDocumentScope(headers, id, false, true, async (client, actor, scope) => {
    const draft = parse(submission, input, "Choose an eligible document type, category and synthetic sample.");
    if (draft.revision !== scope.documentRevision) throw staleDocument();
    await requireVerifiedContacts(client, actor);
    if (draft.category && !(await client.query(
      "SELECT 1 FROM supplier_application_scope WHERE application_id = $1 AND revision = $2 AND kind = 'category' AND value = $3",
      [scope.id, draft.revision, draft.category],
    )).rowCount) throw new FoundationError("invalid", "Choose a category saved on this application revision.");

    const bytes = fixtureDocument(draft.variant);
    if (!fixtureDocumentValid(fixtureDocumentMime, bytes)) {
      throw new FoundationError("invalid", "Choose a valid synthetic PDF no larger than 5 MiB.");
    }

    const digest = documentDigest(bytes);
    const rows = await manifest(client, scope.id);
    const key = slot({ kind: draft.kind, category: draft.category || null });
    const current = currentDocuments(rows, scope.documentRevision);
    const previous = current.get(key);
    if (!canEditApplication(scope.status) && !(applicantCanScan(scope) && previous && needsReplacement(previous))) {
      throw new FoundationError("forbidden", "Only documents that need replacement can be submitted during application review.");
    }
    if (previous?.digest.equals(digest) && !needsReplacement(previous)) return previous.id;
    if (rows.length >= 48 || (!previous && current.size >= 8)) {
      throw new FoundationError("limited", "This application has reached the synthetic document limit.");
    }
    const version = (rows.find(row => slot(row) === key)?.version ?? 0) + 1;
    const { rows: [object] } = await client.query<{ id: string }>(
      "INSERT INTO supplier_document_fixture_object (payload) VALUES ($1) RETURNING id", [bytes],
    );
    const { rows: [document] } = await client.query<{ id: string }>(
      `INSERT INTO supplier_application_document
        (application_id, application_revision, kind, category_id, version, object_id, media_type, byte_count, sha256, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9,
         CASE WHEN $3 = 'operating_licence' THEN clock_timestamp() + interval '30 days' END) RETURNING id`,
      [scope.id, draft.revision, draft.kind, draft.category || null, version, object!.id, fixtureDocumentMime, bytes.length, digest],
    );
    await record(client, actor, scope, { id: document!.id, kind: draft.kind, version, revision: draft.revision }, "submitted");
    return document!.id;
  });
}

async function currentDocument(client: PoolClient, scope: Scope, value: unknown) {
  const id = uuid.safeParse(value).data;
  if (!id) throw unavailable();
  const rows = await manifest(client, scope.id);
  const row = rows.find(document => document.id === id);
  if (!row || row.revision !== scope.documentRevision) throw unavailable();
  if (currentDocuments(rows, scope.documentRevision).get(slot(row))?.id !== id) throw staleDocument();
  if (!live(row)) throw unavailable();
  return row;
}

async function verifiedBytes(client: PoolClient, row: DocumentRow) {
  const { rows: [object] } = await client.query<{ payload: Buffer }>(
    "SELECT payload FROM supplier_document_fixture_object WHERE id = $1", [row.objectId],
  );
  const bytes = object?.payload;
  if (!bytes || bytes.length !== row.byteCount || !fixtureDocumentValid(row.mediaType, bytes) ||
      !documentDigest(bytes).equals(row.digest)) return null;
  return bytes;
}

export function scanSupplierDocument(headers: Headers, id: string, documentId: string) {
  return withDocumentScope(headers, id, false, true, async (client, actor, scope) => {
    if (!applicantCanScan(scope)) throw unavailable();
    const row = await currentDocument(client, scope, documentId);
    if (row.scan !== "pending") return;
    const bytes = await verifiedBytes(client, row);
    const verdict = bytes ? scanFixtureDocument(bytes) : "failed";
    await client.query(
      "UPDATE supplier_application_document SET scan_state = $2, scanned_at = clock_timestamp() WHERE id = $1", [row.id, verdict],
    );
    await record(client, actor, scope, row, `scanned_${verdict}`);
  });
}

export function reviewSupplierDocument(headers: Headers, id: string, documentId: string, input: unknown) {
  return withDocumentScope(headers, id, true, true, async (client, actor, scope) => {
    if (!underReview(scope)) throw unavailable();
    const row = await currentDocument(client, scope, documentId);
    if (row.scan !== "clean" || !await verifiedBytes(client, row)) throw unavailable();
    const result = parse(review, input, "Choose a valid document decision and correction reason.");
    const reason = result.decision === "corrections_requested" ? result.reason : null;
    if (row.decision === result.decision && row.correctionReason === reason) return;
    if (row.decision) throw staleDocument();
    await client.query(
      "UPDATE supplier_application_document SET decision = $2, correction_reason = $3, decided_at = clock_timestamp() WHERE id = $1",
      [row.id, result.decision, reason],
    );
    await record(client, actor, scope, row, result.decision);
  });
}

export function openSupplierDocument(headers: Headers, id: string, documentId: string) {
  return withDocumentScope(headers, id, true, false, async (client, actor, scope) => {
    if (!underReview(scope)) throw unavailable();
    const row = await currentDocument(client, scope, documentId);
    const bytes = row.scan === "clean" ? await verifiedBytes(client, row) : null;
    if (!bytes) throw unavailable();
    await record(client, actor, scope, row, "opened");
    return bytes;
  });
}

export function purgeSupplierDocuments(headers: Headers, id: string) {
  return withDocumentScope(headers, id, false, true, async (client, actor, scope) => {
    const due = (await manifest(client, scope.id)).filter(row => row.objectId && row.retentionDue);
    if (!due.length) return 0;
    await client.query(
      "UPDATE supplier_application_document SET object_id = NULL, purged_at = clock_timestamp() WHERE id = ANY($1::uuid[])",
      [due.map(row => row.id)],
    );
    await client.query("DELETE FROM supplier_document_fixture_object WHERE id = ANY($1::uuid[])", [due.map(row => row.objectId)]);
    for (const row of due) await record(client, actor, scope, row, "purged");
    return due.length;
  });
}
