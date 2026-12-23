import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test } from "@playwright/test";
import { packageOpportunityPolicy } from "@/features/opportunities/contract";
import { startFoundation } from "../support/foundation";
import { fixtureUserId } from "../support/opportunities";
import { packageRequest } from "../support/package-quotations";

async function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const stopped = once(child, "exit");
  const limit = setTimeout(() => child.kill("SIGKILL"), 5_000);
  child.kill();
  try { await stopped; } finally { clearTimeout(limit); }
}

test("a Tours owner can withdraw sharing on the private request page while admission is closed", async ({ browser }, testInfo) => {
  const app = await startFoundation(3297, true);
  const context = await browser.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 1, reducedMotion: "reduce" });
  const fallbackPath = process.env.GHUMIOO_L54_FALLBACK;
  let appOpen = true;
  let fallback: ChildProcess | undefined;
  try {
    const [owner, outsider] = await Promise.all([app.provision(), app.provision()]);
    const ownerId = await fixtureUserId(app.admin, owner.email);
    const requestId = await packageRequest(app.admin, ownerId, ["tours-experiences"]);
    await app.admin.query(
      `INSERT INTO travel_opportunity_consent(request_id,revision,policy_version,granted_by,expires_at)
       VALUES ($1,1,$2,$3,clock_timestamp()+interval '1 hour')`, [requestId, packageOpportunityPolicy, ownerId],
    );
    const url = app.baseURL + "/account/travel-requests/" + requestId;
    const cookie = owner.session.get("cookie")!;
    const split = cookie.indexOf("=");
    await context.addCookies([{ url: app.baseURL, name: cookie.slice(0, split), value: cookie.slice(split + 1) }]);
    const page = await context.newPage();
    await page.goto(url);
    const sharing = page.getByRole("region", { name: "Share your travel requirements" });
    const withdraw = sharing.getByRole("button", { name: "Withdraw sharing consent", exact: true });
    await expect(withdraw).toBeVisible();
    await expect(sharing.getByRole("button", { name: "Save sharing consent" })).toHaveCount(0);
    expect((await fetch(url, { headers: outsider.session, redirect: "manual" })).status).toBe(404);

    for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const audit = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(audit.violations.map(({ id }) => id)).toEqual([]);
      await page.screenshot({ path: testInfo.outputPath(`consent-active-${viewport.width}.png`), fullPage: true });
    }
    await withdraw.focus();
    await expect(withdraw).toBeFocused();
    await withdraw.press("Enter");
    await expect(sharing.getByText("Consent was withdrawn for this revision.", { exact: true })).toBeVisible();
    await expect(withdraw).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Request submitted" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Compare.*quotations/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Back to my travel requests" })).toBeVisible();

    for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const audit = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(audit.violations.map(({ id }) => id)).toEqual([]);
      await page.screenshot({ path: testInfo.outputPath(`consent-withdrawn-${viewport.width}.png`), fullPage: true });
    }
    const { rows } = await app.admin.query(
      `SELECT q.status, q.revision, c.withdrawn_at IS NOT NULL AS withdrawn, a.actor_id
       FROM travel_request q JOIN travel_opportunity_consent c ON (c.request_id,c.revision)=(q.id,q.revision)
       JOIN audit_event a ON a.resource_id=q.id::text AND a.action='opportunity_consent.withdrawn' WHERE q.id=$1`, [requestId],
    );
    expect(rows).toEqual([{ status: "submitted", revision: 1, withdrawn: true, actor_id: ownerId }]);

    if (fallbackPath) {
      expect((await readFile(resolve(fallbackPath, ".next/BUILD_ID"), "utf8")).trim()).toBe("a3PPWLzvj1Hh982jYX6Te");
      await app.close();
      appOpen = false;
      const origin = new URL(app.baseURL);
      fallback = spawn(process.execPath, [resolve(fallbackPath, "node_modules/next/dist/bin/next"),
        "start", "--hostname", origin.hostname, "--port", origin.port], {
        cwd: fallbackPath, env: { ...app.env, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" }, stdio: "ignore",
      });
      await expect.poll(async () => {
        const response = await fetch(origin.origin + "/api/account/session", { signal: AbortSignal.timeout(500) }).catch(() => null);
        return Boolean(response?.ok);
      }, { timeout: 12_000 }).toBe(true);

      await page.goto(url);
      await expect(page.getByRole("heading", { name: "Request submitted" })).toBeVisible();
      await expect(page.getByRole("link", { name: /Compare.*quotations/ })).toHaveCount(0);
      await expect(page.getByText("Supplier sharing is closed", { exact: false })).toBeVisible();
      expect((await fetch(url, { headers: outsider.session, redirect: "manual" })).status).toBe(404);
      await page.screenshot({ path: testInfo.outputPath("historical-fallback-390.png"), fullPage: true });
    }
  } finally {
    await context.close();
    if (fallback) await stop(fallback);
    if (appOpen) await app.close();
  }
});

test("a replacement opened before withdrawal must refresh and confirm sharing again", async ({ browser }, testInfo) => {
  const previous = process.env.GHUMIOO_REAL_WORLD_MATCHING_TEST;
  process.env.GHUMIOO_REAL_WORLD_MATCHING_TEST = "automatic";
  const app = await startFoundation(3298, true, true, false, true).finally(() => {
    if (previous === undefined) delete process.env.GHUMIOO_REAL_WORLD_MATCHING_TEST;
    else process.env.GHUMIOO_REAL_WORLD_MATCHING_TEST = previous;
  });
  const context = await browser.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 1, reducedMotion: "reduce" });
  try {
    const owner = await app.provision();
    const ownerId = await fixtureUserId(app.admin, owner.email);
    const requestId = await packageRequest(app.admin, ownerId, ["tours-experiences"]);
    await app.admin.query(
      `INSERT INTO travel_opportunity_consent(request_id,revision,policy_version,granted_by,expires_at)
       VALUES ($1,1,$2,$3,clock_timestamp()+interval '1 hour')`, [requestId, packageOpportunityPolicy, ownerId],
    );
    const url = app.baseURL + "/account/travel-requests/" + requestId;
    const cookie = owner.session.get("cookie")!;
    const split = cookie.indexOf("=");
    await context.addCookies([{ url: app.baseURL, name: cookie.slice(0, split), value: cookie.slice(split + 1) }]);
    const editor = await context.newPage();
    await editor.goto(url);
    await editor.getByRole("button", { name: "Edit travel request" }).tap();
    await editor.getByRole("button", { name: "Create replacement draft" }).tap();
    await expect(editor).toHaveURL(url + "/revision");
    for (const stage of ["Requirements", "Trip details", "Review and submit"]) {
      await editor.getByRole("button", { name: "Save and continue" }).tap();
      await expect(editor.getByRole("heading", { name: stage, exact: true })).toBeFocused();
    }
    await editor.getByRole("button", { name: "Submit and share replacement" }).tap();
    const original = editor.getByRole("dialog");
    await expect(original.getByRole("checkbox")).toHaveCount(0);

    const request = await context.newPage();
    await request.goto(url);
    await request.getByRole("button", { name: "Withdraw sharing consent" }).tap();
    await expect(request.getByText("Consent was withdrawn for this revision.")).toBeVisible();
    await editor.bringToFront();
    await original.getByRole("button", { name: "Replace and share request" }).tap();
    await expect(original.getByRole("alert")).toContainText("Sharing consent changed. Reload the replacement draft");
    await expect(editor).toHaveURL(url + "/revision");

    await editor.reload();
    await editor.getByRole("button", { name: "Submit and share replacement" }).tap();
    const fresh = editor.getByRole("dialog");
    const checkbox = fresh.getByRole("checkbox", { name: "I confirm fresh sharing consent for this replacement revision." });
    await expect(checkbox).toBeVisible();
    await expect(checkbox).not.toBeChecked();
    await editor.screenshot({ path: testInfo.outputPath("replacement-fresh-consent-390.png") });
    await fresh.getByRole("button", { name: "Replace and share request" }).tap();
    await expect(checkbox).toBeFocused();
    await checkbox.press("Space");
    await fresh.getByRole("button", { name: "Replace and share request" }).tap();
    await expect(editor).toHaveURL(url);
    await expect(editor.getByRole("heading", { name: "Request submitted" })).toBeVisible();
    const { rows } = await app.admin.query(
      "SELECT revision, withdrawn_at IS NOT NULL AS withdrawn FROM travel_opportunity_consent WHERE request_id=$1 ORDER BY revision", [requestId],
    );
    expect(rows).toEqual([{ revision: 1, withdrawn: true }, { revision: expect.any(Number), withdrawn: false }]);
    expect(rows[1]!.revision).toBeGreaterThan(1);
  } finally {
    await context.close();
    await app.close();
  }
});
