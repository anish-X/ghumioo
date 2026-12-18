import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import type { PoolClient } from "pg";
import { z } from "zod";
import { contentSchema, editablePage, type EditorialTarget } from "@/features/editorial/contract";
import { FoundationError, requirePlatformAccess, requireUnconflictedOperator, withActor } from "@/server/auth/authorization";
import { audit } from "@/server/database/audit";
import { database } from "@/server/database/connection";
import { editorialFixturesEnabled } from "./environment";

type Revision = { version: number; content: unknown; createdAt: Date };
type Publication = { version: number; selectedVersion: number; action: "published" | "restored"; createdAt: Date };

const sequence = z.number().int().min(0).max(2_147_483_646);
const publishCommand = z.strictObject({
  version: sequence.min(1),
  expected: sequence,
  action: z.enum(["published", "restored"]),
});

const missing = () => new FoundationError("missing", "This website content is unavailable.");
const stale = () => new FoundationError("conflict", "Website content changed. Reload and check the latest revision before continuing.");

async function withEditor<T>(headers: Headers, recent: boolean, run: Parameters<typeof withActor<T>>[1]) {
  if (!editorialFixturesEnabled()) throw missing();
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    await requirePlatformAccess(client, actor, { assurance: recent ? "recent" : "current" });
    await requireUnconflictedOperator(client, actor);
    return run(client, actor, assertSessionCurrent);
  });
}

function pageFor(target: unknown) {
  const page = editablePage(target);
  if (!page) throw missing();
  return page;
}

function parseContent(target: EditorialTarget, input: unknown) {
  const parsed = contentSchema(target).safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path.join(".");
    throw new FoundationError("invalid", field
      ? `Check ${field.replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll(".", " ").toLowerCase()}. ${issue?.message}`
      : "Save only the supported fields for this page.");
  }
  return parsed.data;
}

async function latestVersion(client: PoolClient, target: EditorialTarget) {
  const { rows: [row] } = await client.query<{ version: number }>(
    "SELECT version FROM website_content_revision WHERE target = $1 ORDER BY version DESC LIMIT 1", [target],
  );
  return row?.version ?? 0;
}

async function draftAt(client: PoolClient, target: EditorialTarget, version?: number) {
  const { rows: [draft] } = await client.query<Revision>(
    `SELECT version, content, created_at AS "createdAt" FROM website_content_revision
     WHERE target = $1 AND action = 'draft_saved' AND ($2::int IS NULL OR version = $2)
     ORDER BY version DESC LIMIT 1`, [target, version ?? null],
  );
  return draft;
}

export function editorialIndex(headers: Headers) {
  return withEditor(headers, false, async client => {
    const { rows } = await client.query<{ target: string; draft: number | null; published: number | null }>(
      `SELECT target, MAX(version) FILTER (WHERE action = 'draft_saved') AS draft,
        (array_agg(selected_version ORDER BY version DESC) FILTER (WHERE action IN ('published', 'restored')))[1] AS published
       FROM website_content_revision GROUP BY target`,
    );
    return rows;
  });
}

export function editorialEntry(headers: Headers, target: unknown) {
  return withEditor(headers, false, async client => {
    const page = pageFor(target);
    // Use a single snapshot across reads so a concurrent save cannot pair stale text with a newer version token.
    const { rows: [state] } = await client.query<{ version: number; draft: Revision | null; history: Publication[] }>(
      `SELECT COALESCE((SELECT max(version) FROM website_content_revision WHERE target = $1), 0)::int AS version,
       (SELECT jsonb_build_object('version',version,'content',content,'createdAt',created_at) FROM website_content_revision
        WHERE target = $1 AND action = 'draft_saved' ORDER BY version DESC LIMIT 1) AS draft,
       ARRAY(SELECT jsonb_build_object('version',version,'selectedVersion',selected_version,'action',action,'createdAt',created_at)
        FROM website_content_revision WHERE target = $1 AND action IN ('published','restored') ORDER BY version DESC LIMIT 20) AS history`, [page.id],
    );
    return { page, ...state! };
  });
}

export function editorialPreview(headers: Headers, target: unknown, rawVersion: string) {
  return withEditor(headers, false, async client => {
    const page = pageFor(target);
    if (rawVersion === "baseline") return { page, content: null };
    const version = /^[1-9]\d{0,9}$/u.test(rawVersion) && sequence.min(1).safeParse(Number(rawVersion)).data;
    if (!version) throw missing();
    const draft = await draftAt(client, page.id, version);
    if (!draft) throw missing();
    return { page, content: parseContent(page.id, draft.content) };
  });
}

export function saveEditorialDraft(headers: Headers, target: unknown, expected: unknown, input: unknown) {
  return withEditor(headers, false, async (client, actor, assertSessionCurrent) => {
    const page = pageFor(target);
    const content = parseContent(page.id, input);
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`website-content:${page.id}`]);
    const current = await latestVersion(client, page.id);
    if (sequence.safeParse(expected).data !== current) throw stale();
    await assertSessionCurrent();
    const version = current + 1;
    await client.query(
      "INSERT INTO website_content_revision (target, version, action, content) VALUES ($1, $2, 'draft_saved', $3)",
      [page.id, version, content],
    );
    await audit(client, actor, { type: "website_content", action: "draft_saved", id: page.id, metadata: { version } });
    return version;
  });
}

export function releaseEditorialRevision(headers: Headers, target: unknown, input: unknown) {
  return withEditor(headers, true, async (client, actor) => {
    const page = pageFor(target);
    const parsed = publishCommand.safeParse(input);
    if (!parsed.success) throw new FoundationError("invalid", "Choose a valid saved revision.");
    const { action, expected, version: selected } = parsed.data;
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`website-content:${page.id}`]);
    if (await latestVersion(client, page.id) !== expected) throw stale();
    const draft = await draftAt(client, page.id, action === "restored" ? selected : undefined);
    if (!draft || draft.version !== selected) throw stale();
    const { rows: [publication] } = await client.query<{ selected_version: number }>(
      `SELECT selected_version FROM website_content_revision
        WHERE target = $1 AND action IN ('published','restored') ORDER BY version DESC LIMIT 1`, [page.id],
    );
    if (publication?.selected_version === selected) throw stale();
    if (action === "restored" && !(await client.query(
      "SELECT 1 FROM website_content_revision WHERE target = $1 AND action = 'published' AND selected_version = $2 LIMIT 1", [page.id, selected],
    )).rowCount) throw missing();
    parseContent(page.id, draft.content);
    await requirePlatformAccess(client, actor, { assurance: "recent" });
    const version = expected + 1;
    await client.query(
      "INSERT INTO website_content_revision (target, version, action, selected_version) VALUES ($1, $2, $3, $4)",
      [page.id, version, action, selected],
    );
    await audit(client, actor, { type: "website_content", action, id: page.id, metadata: { version, selected } });
    return page;
  });
}

export const publishedEditorialContent = cache(async (target: EditorialTarget): Promise<unknown> => {
  // The build marker keeps normal deployments static and makes fixture builds request-time.
  if (process.env.GHUMIOO_WEBSITE_CONTENT_BUILD_ENABLED !== "true") return null;
  await connection();
  try {
    if (!editorialFixturesEnabled()) return null;
    const { rows: [row] } = await database().query<{ content: unknown }>(
      `SELECT d.content FROM website_content_revision p
       JOIN website_content_revision d ON (d.target, d.version) = (p.target, p.selected_version) AND d.action = 'draft_saved'
       WHERE p.target = $1 AND p.action IN ('published','restored') ORDER BY p.version DESC LIMIT 1`, [target],
    );
    return contentSchema(target).safeParse(row?.content).data ?? null;
  } catch {
    console.error("Published website content could not be read. Using built-in copy.");
    return null;
  }
});
