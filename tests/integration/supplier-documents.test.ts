import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { blankApplication } from "@/features/supplier-onboarding/application";
import { changeApplicantApplication, createApplication, readApplicantApplication, reviewApplication, saveApplication } from "@/server/supplier-onboarding/applications";
import { fixtureDocument, fixtureDocumentMime, fixtureDocumentValid, scanFixtureDocument } from "@/server/supplier-onboarding/document-fixtures";
import { openSupplierDocument, purgeSupplierDocuments, readSupplierDocuments, reviewSupplierDocument,
  scanSupplierDocument, submitSupplierDocument } from "@/server/supplier-onboarding/documents";
import { startFoundation } from "../support/foundation";

let app: Awaited<ReturnType<typeof startFoundation>>;
type Identity = Awaited<ReturnType<typeof app.provision>>;
let owner: Identity;
let other: Identity;
let reviewer: Identity;

const flag = "GHUMIOO_SUPPLIER_DOCUMENT_FIXTURES";
const approval = { decision: "approved" };
const registration = (revision: number, variant = "clean") => ({ revision, kind: "business_registration", category: "", variant });
const licence = (revision: number) => ({ revision, kind: "operating_licence", category: "bus-rentals", variant: "clean" });
const hidden = { code: "missing" };

beforeAll(async () => {
  vi.stubEnv(flag, "true");
  app = await startFoundation(3264, true, false, true);
  for (const [key, value] of Object.entries(app.env)) if (value) vi.stubEnv(key, value);
  [owner, other, reviewer] = await Promise.all([app.provision(), app.provision(), app.provision()]);
  await app.admin.query('INSERT INTO platform_administrator (user_id) SELECT id FROM "user" WHERE email = $1', [reviewer.email]);
});
afterAll(async () => { await app?.close(); vi.unstubAllEnvs(); });

function fields(legalName: string) {
  return { ...blankApplication(), legalName, businessType: "Company", relationship: "Owner",
    description: "Synthetic bus service in Gandaki", contactName: "Fixture supplier", contactEmail: "supplier@example.test",
    phone: "+9779800003990", address: "Pokhara", capability: "Two 30-seat vehicles",
    categories: ["bus-rentals"], destinations: ["pokhara"], capacity: 60, evidenceAcknowledged: true, step: 4 };
}

async function draft(user: Identity, business: string) {
  const id = await createApplication(user.session);
  await saveApplication(user.session, id, 1, fields(business));
  return readApplicantApplication(user.session, id);
}

async function begin(user: Identity, id: string) {
  const { version } = await readApplicantApplication(user.session, id);
  await changeApplicantApplication(user.session, id, "submit", version);
  await reviewApplication(reviewer.session, id, { action: "begin_review", version: version + 1, feedback: "" });
}

const download = (id: string, documentId: string, init?: RequestInit) =>
  fetch(`${app.baseURL}/operations/foundation/supplier-applications/${id}/documents/${documentId}`, init);

test("validates generated file type and size and fails closed on unknown samples", () => {
  const sample = fixtureDocument("clean");
  expect(fixtureDocumentValid(fixtureDocumentMime, sample)).toBe(true);
  expect(fixtureDocumentValid("text/plain", sample)).toBe(false);
  expect(fixtureDocumentValid(fixtureDocumentMime, fixtureDocument("invalid"))).toBe(false);
  expect(fixtureDocumentValid(fixtureDocumentMime, Buffer.alloc(5 * 1024 * 1024 + 1))).toBe(false);
  expect(scanFixtureDocument(Buffer.concat([sample.subarray(0, 10), sample.subarray(-6)]))).toBe("failed");
});

test("scans exact versions before independent review, replaces corrections and keeps approval separate", async () => {
  const { id, revision, version } = await draft(owner, "Synthetic Gandaki Transport");
  const first = await submitSupplierDocument(owner.session, id, registration(revision));
  await scanSupplierDocument(owner.session, id, first);
  await saveApplication(owner.session, id, version, { ...fields("Synthetic Gandaki Transport"), description: "Updated draft service scope." });
  const nextRevision = (await readApplicantApplication(owner.session, id)).revision;
  expect(nextRevision).toBe(revision + 1);
  await expect(submitSupplierDocument(owner.session, id, registration(revision))).rejects.toMatchObject({ code: "conflict" });
  await expect(submitSupplierDocument(owner.session, id, { ...licence(nextRevision), category: "hotels-stays" })).rejects.toMatchObject({ code: "invalid" });
  await expect(submitSupplierDocument(owner.session, id, registration(nextRevision, "invalid"))).rejects.toMatchObject({ code: "invalid" });
  const blocked = await submitSupplierDocument(owner.session, id, registration(nextRevision, "blocked"));
  const licenceId = await submitSupplierDocument(owner.session, id, { ...licence(nextRevision), variant: "scan_unavailable" });
  await begin(owner, id);

  expect((await download(id, blocked, { headers: reviewer.session })).status).toBe(404);
  await expect(reviewSupplierDocument(reviewer.session, id, blocked, approval)).rejects.toMatchObject(hidden);
  await scanSupplierDocument(owner.session, id, blocked);
  await scanSupplierDocument(owner.session, id, licenceId);
  await expect(reviewSupplierDocument(reviewer.session, id, blocked, approval)).rejects.toMatchObject(hidden);
  await expect(openSupplierDocument(reviewer.session, id, licenceId)).rejects.toMatchObject(hidden);
  await expect(openSupplierDocument(reviewer.session, id, first)).rejects.toMatchObject(hidden);
  expect((await readSupplierDocuments(owner.session, id, false)).documents).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: blocked, scan: "blocked" }), expect.objectContaining({ id: licenceId, scan: "failed" }),
    expect.objectContaining({ id: first, current: false }),
  ]));

  const clean = await submitSupplierDocument(owner.session, id, registration(nextRevision));
  await scanSupplierDocument(owner.session, id, clean);
  expect((await readSupplierDocuments(reviewer.session, id, true)).documents).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: clean, canOpen: true, version: 3 }),
  ]));
  expect((await download(id, clean)).status).toBe(404);
  expect((await download(id, clean, { headers: other.session })).status).toBe(404);
  const file = await download(id, clean, { headers: reviewer.session });
  expect(file.status).toBe(200);
  expect(file.headers.get("Cache-Control")).toContain("no-store");
  expect(file.headers.get("Content-Disposition")).toBe('attachment; filename="ghumioo-synthetic-document.pdf"');
  expect(Buffer.from(await file.arrayBuffer())).toEqual(fixtureDocument("clean"));

  await reviewSupplierDocument(reviewer.session, id, clean, { decision: "corrections_requested", reason: "unreadable" });
  const corrected = await submitSupplierDocument(owner.session, id, registration(nextRevision));
  expect(corrected).not.toBe(clean);
  await expect(reviewSupplierDocument(reviewer.session, id, clean, approval)).rejects.toMatchObject({ code: "conflict" });
  await scanSupplierDocument(owner.session, id, corrected);
  await reviewSupplierDocument(reviewer.session, id, corrected, approval);
  await reviewSupplierDocument(reviewer.session, id, corrected, approval);
  const application = await readApplicantApplication(owner.session, id);
  expect(application).toMatchObject({ status: "under_review", organizationId: null });
  await reviewApplication(reviewer.session, id, { action: "approve", version: application.version, feedback: "Approved fixture business application." });
  const { organizationId } = await readApplicantApplication(owner.session, id);
  expect(organizationId).toBeTruthy();
  await app.admin.query(`INSERT INTO organization_membership (organization_id, user_id, role)
    SELECT $1, id, 'admin' FROM "user" WHERE email = $2`, [organizationId, other.email]);
  await expect(readSupplierDocuments(other.session, id, false)).rejects.toMatchObject(hidden);
  const { rows } = await app.admin.query(
    "SELECT action, metadata FROM audit_event WHERE resource_type = 'supplier_document' AND resource_id = ANY($1::text[]) ORDER BY id",
    [[clean, corrected]],
  );
  expect(rows.map(({ action }) => action)).toEqual([
    "supplier_document.submitted", "supplier_document.scanned_clean", "supplier_document.opened",
    "supplier_document.corrections_requested", "supplier_document.submitted", "supplier_document.scanned_clean",
    "supplier_document.approved",
  ]);
  expect(rows.every(({ metadata }) => Object.keys(metadata).sort().join() === "applicationId,kind,revision,version")).toBe(true);
});

test("denies disabled, unauthenticated, cross-tenant and conflicted requests and purges expired fixture bytes", async () => {
  const [applicant, outsider] = await Promise.all([app.provision(), app.provision()]);
  const { id, revision } = await draft(applicant, "Synthetic Himalayan Transport");
  await expect(readSupplierDocuments(new Headers(), id, false)).rejects.toMatchObject({ code: "unauthenticated" });
  await expect(submitSupplierDocument(outsider.session, id, licence(revision))).rejects.toMatchObject(hidden);
  vi.stubEnv(flag, "false");
  try {
    await expect(submitSupplierDocument(applicant.session, id, licence(revision))).rejects.toMatchObject(hidden);
  } finally { vi.stubEnv(flag, "true"); }
  const document = await submitSupplierDocument(applicant.session, id, licence(revision));
  await scanSupplierDocument(applicant.session, id, document);
  await begin(applicant, id);
  await app.admin.query('INSERT INTO platform_administrator (user_id) SELECT id FROM "user" WHERE email = ANY($1)', [[applicant.email, outsider.email]]);
  await expect(openSupplierDocument(applicant.session, id, document)).rejects.toMatchObject(hidden);
  await app.admin.query(`WITH affiliated AS (
      INSERT INTO organization (type, display_name) VALUES ('agency', 'Synthetic conflict fixture') RETURNING id
    ) INSERT INTO organization_membership (organization_id, user_id, role)
      SELECT affiliated.id, u.id, 'member' FROM affiliated CROSS JOIN "user" u WHERE u.email = $1`, [outsider.email]);
  await expect(openSupplierDocument(outsider.session, id, document)).rejects.toMatchObject({ code: "forbidden" });
  await expect(purgeSupplierDocuments(outsider.session, id)).rejects.toMatchObject(hidden);

  await expect(app.app.query("UPDATE supplier_application_document SET sha256 = sha256 WHERE false")).rejects.toMatchObject({ code: "42501" });
  await expect(app.app.query("UPDATE supplier_document_fixture_object SET payload = payload WHERE false")).rejects.toMatchObject({ code: "42501" });
  await expect(app.app.query("DELETE FROM supplier_application_document WHERE false")).rejects.toMatchObject({ code: "42501" });

  const { rows: [file] } = await app.admin.query<{ object_id: string }>(
    `UPDATE supplier_application_document SET created_at = now() - interval '45 days',
      expires_at = now() - interval '1 day' WHERE id = $1 RETURNING object_id`, [document],
  );
  await expect(openSupplierDocument(reviewer.session, id, document)).rejects.toMatchObject(hidden);
  await expect(purgeSupplierDocuments(applicant.session, id)).resolves.toBe(0);
  await app.admin.query("UPDATE supplier_application_document SET retain_until = now() - interval '1 hour' WHERE id = $1", [document]);
  await expect(purgeSupplierDocuments(applicant.session, id)).resolves.toBe(1);
  await expect(purgeSupplierDocuments(applicant.session, id)).resolves.toBe(0);
  expect((await app.admin.query("SELECT 1 FROM supplier_document_fixture_object WHERE id = $1", [file!.object_id])).rowCount).toBe(0);
  expect((await readSupplierDocuments(applicant.session, id, false)).documents).toEqual([
    expect.objectContaining({ id: document, purged: true, expired: true }),
  ]);
  expect((await app.admin.query("SELECT count(*)::int AS count FROM audit_event WHERE action = 'supplier_document.purged' AND resource_id = $1", [document])).rows)
    .toEqual([{ count: 1 }]);
});
