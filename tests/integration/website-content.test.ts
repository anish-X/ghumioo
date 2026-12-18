import { beforeAll, afterAll, expect, test, vi } from "vitest";
import { homeDefaults, helpDefaults, websiteContentPath } from "@/features/editorial/contract";
import { editorialEntry, editorialPreview, releaseEditorialRevision, saveEditorialDraft } from "@/server/editorial/content";
import { startFoundation } from "../support/foundation";

let app: Awaited<ReturnType<typeof startFoundation>>;
type Account = Awaited<ReturnType<typeof app.provision>>;
let editor: Account;
let customer: Account;
let supplier: Account;
let agency: Account;

beforeAll(async () => {
  vi.stubEnv("GHUMIOO_WEBSITE_CONTENT_FIXTURES", "true");
  vi.stubEnv("GHUMIOO_WEBSITE_CONTENT_BUILD_ENABLED", "true");
  app = await startFoundation(3268, true);
  for (const [key, value] of Object.entries(app.env)) if (value) vi.stubEnv(key, value);
  [editor, customer, supplier, agency] = await Promise.all([app.provision(), app.provision(), app.provision(), app.provision()]);
  await app.admin.query(`INSERT INTO platform_administrator (user_id) SELECT id FROM "user" WHERE email = ANY($1)`, [[editor.email, supplier.email, agency.email]]);
  for (const [type, account] of [["supplier", supplier], ["agency", agency]] as const) {
    await app.admin.query(`WITH org AS (
      INSERT INTO organization (type, display_name) VALUES ($1, 'Editorial boundary fixture') RETURNING id
    ) INSERT INTO organization_membership (organization_id, user_id, role)
      SELECT org.id, u.id, 'member' FROM org CROSS JOIN "user" u WHERE u.email = $2`, [type, account.email]);
  }
});
afterAll(async () => { await app?.close(); vi.unstubAllEnvs(); });

const release = (target: string, expected: number, version: number, action = "published") =>
  releaseEditorialRevision(editor.session, target, { action, expected, version });

test("keeps defaults and drafts separate, rejects stale work and restores only published revisions", async () => {
  const publicHome = () => fetch(app.baseURL + "/").then(response => response.text());
  const first = { ...homeDefaults, heading: "साझा नेपाल यात्रा" };
  expect(await publicHome()).toContain(homeDefaults.heading);
  expect(await saveEditorialDraft(editor.session, "home", 0, first)).toBe(1);
  expect((await editorialPreview(editor.session, "home", "1")).content).toEqual(first);
  expect(await publicHome()).not.toContain(first.heading);
  const denied = await fetch(app.baseURL + websiteContentPath + "/home/preview/1", { headers: customer.session, redirect: "manual" });
  expect(denied.status).toBe(404);
  expect(await denied.text()).not.toContain(first.heading);
  const publicQuery = await fetch(app.baseURL + "/?preview=1");
  expect(publicQuery.status).toBe(200);
  expect(await publicQuery.text()).not.toContain(first.heading);
  const preview = await fetch(app.baseURL + websiteContentPath + "/home/preview/1", { headers: editor.session });
  expect(preview.status).toBe(200);
  expect(preview.headers.get("cache-control")).toContain("no-store");
  expect(await preview.text()).toContain(first.heading);

  await release("home", 1, 1);
  expect(await publicHome()).toContain(first.heading);
  const attempts = await Promise.allSettled([
    saveEditorialDraft(editor.session, "home", 2, { ...first, heading: "Second local headline" }),
    saveEditorialDraft(editor.session, "home", 2, { ...first, heading: "Another local headline" }),
  ]);
  expect(attempts.filter(result => result.status === "fulfilled")).toHaveLength(1);
  expect(attempts.find(result => result.status === "rejected")).toMatchObject({ reason: { code: "conflict" } });
  await expect(release("home", 3, 3, "restored")).rejects.toMatchObject({ code: "missing" });
  await expect(release("home", 1, 1)).rejects.toMatchObject({ code: "conflict" });
  await expect(release("home", 3, 1)).rejects.toMatchObject({ code: "conflict" });
  const state = await editorialEntry(editor.session, "home");
  expect(state).toMatchObject({ version: 3, draft: { version: 3 }, history: [{ selectedVersion: 1 }] });
  const draft = state.draft!.content as typeof first;
  expect(await publicHome()).not.toContain(draft.heading);
  await release("home", 3, 3);
  expect(await publicHome()).toContain(draft.heading);
  await release("home", 4, 1, "restored");
  expect(await publicHome()).toContain(first.heading);
  const { rows } = await app.admin.query(
    "SELECT action, metadata FROM audit_event WHERE resource_type='website_content' AND resource_id='home' ORDER BY id",
  );
  expect(rows).toEqual([
    { action: "website_content.draft_saved", metadata: { version: 1 } },
    { action: "website_content.published", metadata: { version: 2, selected: 1 } },
    { action: "website_content.draft_saved", metadata: { version: 3 } },
    { action: "website_content.published", metadata: { version: 4, selected: 3 } },
    { action: "website_content.restored", metadata: { version: 5, selected: 1 } },
  ]);
});

test("requires live authorization for each action and denies arbitrary text, destinations and media", async () => {
  const candidate = { ...homeDefaults, heading: "Local test headline" };
  await expect(saveEditorialDraft(new Headers(), "home", 0, candidate)).rejects.toMatchObject({ code: "unauthenticated" });
  for (const { session } of [customer, supplier, agency]) {
    await expect(saveEditorialDraft(session, "home", 0, candidate)).rejects.toMatchObject({ code: "forbidden" });
    await expect(releaseEditorialRevision(session, "home", { expected: 0, version: 1, action: "published" }))
      .rejects.toMatchObject({ code: "forbidden" });
    await expect(editorialPreview(session, "home", "baseline")).rejects.toMatchObject({ code: "forbidden" });
  }

  for (const input of [
    { ...candidate, heading: "<b>Unexpected markup</b>" }, { ...candidate, heading: "x".repeat(73) },
    { ...candidate, announcementDestination: "https://example.test" }, { ...candidate, heroAsset: "private.svg" },
    { ...candidate, heading: " " }, { ...candidate, content: "arbitrary field" },
  ]) {
    await expect(saveEditorialDraft(editor.session, "home", 0, input)).rejects.toMatchObject({ code: "invalid" });
  }
  await expect(saveEditorialDraft(editor.session, "not-a-category", 0, candidate)).rejects.toMatchObject({ code: "missing" });
  await expect(editorialPreview(editor.session, "help", "0")).rejects.toMatchObject({ code: "missing" });
  for (const sql of [
    "UPDATE website_content_revision SET content = '{}' WHERE false",
    "DELETE FROM website_content_revision WHERE false",
  ]) await expect(app.app.query(sql)).rejects.toMatchObject({ code: "42501" });

  await saveEditorialDraft(editor.session, "help", 0, helpDefaults);
  const { rows: [grant] } = await app.admin.query<{ user_id: string }>(
    'DELETE FROM platform_administrator WHERE user_id=(SELECT id FROM "user" WHERE email=$1) RETURNING user_id', [editor.email],
  );
  try {
    await expect(release("help", 1, 1)).rejects.toMatchObject({ code: "forbidden" });
    await expect(editorialPreview(editor.session, "help", "1")).rejects.toMatchObject({ code: "forbidden" });
  } finally {
    await app.admin.query("INSERT INTO platform_administrator (user_id) VALUES ($1)", [grant!.user_id]);
  }

  vi.stubEnv("GHUMIOO_WEBSITE_CONTENT_FIXTURES", "false");
  try {
    await expect(release("help", 1, 1)).rejects.toMatchObject({ code: "missing" });
  } finally {
    vi.stubEnv("GHUMIOO_WEBSITE_CONTENT_FIXTURES", "true");
  }
});
