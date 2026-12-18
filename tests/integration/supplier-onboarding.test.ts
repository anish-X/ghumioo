import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, expect, test, vi } from "vitest";
import { blankApplication, applicationPath, reviewPath } from "@/features/supplier-onboarding/application";
import { safeReturnPath } from "@/server/auth/return-path";
import { createSupplierOrganization, setAccountStatus, setOrganizationStatus } from "@/server/organizations/administration";
import { acceptInvitation, issueInvitation, updateMembership } from "@/server/organizations/memberships";
import {
  changeApplicantApplication, createApplication, listApplicantApplications, listReviewApplications, readApplicantApplication,
  readReviewApplication, reviewApplication, saveApplication,
} from "@/server/supplier-onboarding/applications";
import { listSupplierWorkspaces, readSupplierWorkspace } from "@/server/supplier-onboarding/workspaces";
import { readSupplierTourDrafts, saveSupplierTourDraft } from "@/server/listings/supplier-drafts";
import { startFoundation } from "../support/foundation";

let app: Awaited<ReturnType<typeof startFoundation>>;
let operator: Awaited<ReturnType<typeof app.provision>>;
let secondOperator: typeof operator;

beforeAll(async () => {
  app = await startFoundation(3107, true, false, true);
  for (const [key, value] of Object.entries(app.env)) if (value) vi.stubEnv(key, value);
  [operator, secondOperator] = await Promise.all([app.provision(), app.provision()]);
  await app.admin.query('INSERT INTO platform_administrator (user_id) SELECT id FROM "user" WHERE email = ANY($1)', [[operator.email, secondOperator.email]]);
});
afterAll(async () => { await app?.close(); vi.unstubAllEnvs(); });

function readyApplication(name = `Pokhara Services ${randomUUID().slice(0, 8)}`) {
  return {
    ...blankApplication(), legalName: name, businessType: "Company" as const, relationship: "Owner" as const,
    description: "Group transportation in Gandaki", contactName: "Test business owner", contactEmail: "business@example.test",
    phone: "+977 9801234567", address: "Pokhara, Nepal", capability: "Two vehicles with up to 35 seats each",
    categories: ["bus-rentals" as const], destinations: ["pokhara" as const], capacity: 70, evidenceAcknowledged: true, step: 4,
  };
}

async function submitted(user: typeof operator, fields: ReturnType<typeof blankApplication> = readyApplication()) {
  const id = await createApplication(user.session);
  await saveApplication(user.session, id, 1, fields);
  await changeApplicantApplication(user.session, id, "submit", 2);
  return id;
}

async function begin(id: string, version = 3) {
  await reviewApplication(operator.session, id, { action: "begin_review", version, feedback: "" });
}

test("keeps approved tour drafts private, tenant-scoped and safe to retry", async () => {
  const [owner, outsider] = await Promise.all([app.provision(), app.provision()]);
  const fields = readyApplication();
  const input = {
    title: "Private lakeside walking tour", destination: "pokhara", durationMinutes: "90",
    maxGuests: "8", meetingPoint: "Lakeside information desk", itinerary: "Walk along the waterfront.",
    inclusions: "Local guide",
  };
  const application = await submitted(owner, { ...fields, categories: ["tours-experiences"] });
  await begin(application);
  await reviewApplication(operator.session, application, { action: "approve", version: 4, feedback: "Approved tour coverage." });
  const organization = (await readApplicantApplication(owner.session, application)).organizationId!;
  const listing = randomUUID();
  await expect(saveSupplierTourDraft(owner.session, organization, listing, 0, input)).rejects.toMatchObject({ code: "forbidden" });
  await app.admin.query(
    "UPDATE supplier_profile SET verification_status = 'verified', eligibility_status = 'eligible' WHERE organization_id = $1", [organization],
  );
  await expect(saveSupplierTourDraft(owner.session, organization, listing, 0, { ...input, destination: "kathmandu" }))
    .rejects.toMatchObject({ code: "invalid" });
  await expect(saveSupplierTourDraft(owner.session, organization, listing, 0, { ...input, status: "published" }))
    .rejects.toMatchObject({ code: "invalid" });
  await expect(Promise.all([
    saveSupplierTourDraft(owner.session, organization, listing, 0, input),
    saveSupplierTourDraft(owner.session, organization, listing, 0, input),
  ])).resolves.toEqual([listing, listing]);
  await expect(saveSupplierTourDraft(outsider.session, organization, listing, 1, input)).rejects.toMatchObject({ code: "missing" });
  await expect(readSupplierTourDrafts(outsider.session, organization, listing, undefined)).rejects.toMatchObject({ code: "missing" });
  await saveSupplierTourDraft(owner.session, organization, listing, 1, { ...input, maxGuests: "10" });
  await expect(saveSupplierTourDraft(owner.session, organization, listing, 1, input)).rejects.toMatchObject({ code: "conflict" });
  await expect(readSupplierTourDrafts(owner.session, organization, listing, undefined))
    .resolves.toMatchObject({ selected: { version: 2, content: { maxGuests: 10 } } });
  const events = await app.admin.query("SELECT action FROM audit_event WHERE resource_id = $1 ORDER BY id", [listing]);
  expect(events.rows.map(({ action }) => action)).toEqual(["supplier_listing.draft_created", "supplier_listing.draft_saved"]);
  expect((await fetch(`${app.baseURL}/listings/${listing}/private-lakeside-walking-tour`)).status).toBe(404);
  const phonePage = await fetch(`${app.baseURL}/verify-phone`, { headers: owner.session });
  expect(phonePage.status).toBe(200);
  expect(phonePage.headers.get("referrer-policy")).toBe("no-referrer");
  expect(phonePage.headers.get("x-frame-options")).toBe("DENY");
  expect(phonePage.headers.get("cache-control")).toContain("no-store");
});

test("verified owners resume a single draft, with no access for outsiders or reviewers", async () => {
  const owner = await app.provision();
  const other = await app.provision();
  const [id, duplicate] = await Promise.all([createApplication(owner.session), createApplication(owner.session)]);
  expect(duplicate).toBe(id);
  expect(await listApplicantApplications(owner.session)).toHaveLength(1);
  expect(await listApplicantApplications(other.session)).toHaveLength(0);
  await expect(readApplicantApplication(other.session, id)).rejects.toMatchObject({ code: "missing" });
  await expect(saveApplication(other.session, id, 1, blankApplication())).rejects.toMatchObject({ code: "missing" });
  await expect(readReviewApplication(operator.session, id)).rejects.toMatchObject({ code: "missing" });
  await expect(readReviewApplication(other.session, id)).rejects.toMatchObject({ code: "forbidden" });
  await expect(reviewApplication(other.session, id, { action: "approve", version: 1, feedback: "Forged approval" })).rejects.toMatchObject({ code: "forbidden" });

  const draft = { ...readyApplication(), description: "Private business details", step: 2 };
  const results = await Promise.allSettled([
    saveApplication(owner.session, id, 1, draft),
    saveApplication(owner.session, id, 1, { ...draft, description: "Competing edit" }),
  ]);
  expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  expect(results.find(({ status }) => status === "rejected")).toMatchObject({ reason: { code: "conflict" } });
  const saved = await readApplicantApplication(owner.session, id);
  expect(saved).toMatchObject({ version: 2, revision: 2, draft: { step: 2 } });
  await app.restart();
  expect((await readApplicantApplication(owner.session, id)).draft).toEqual(saved.draft);
  const response = await fetch(app.baseURL + applicationPath(id), { headers: owner.session });
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect((await fetch(app.baseURL + applicationPath(id), { headers: other.session })).status).toBe(404);
  expect((await fetch(app.baseURL + reviewPath, { headers: other.session })).status).toBe(404);

  await app.admin.query('UPDATE "session" SET "expiresAt" = now() - interval \'1 second\' WHERE "userId" = (SELECT id FROM "user" WHERE email = $1)', [owner.email]);
  await expect(readApplicantApplication(owner.session, id)).rejects.toMatchObject({ code: "unauthenticated" });
  expect(safeReturnPath(`${applicationPath(id)}?business=private&email=hidden`)).toBe(applicationPath(id));
  expect(safeReturnPath(`/supplier/${id}/team?invite=private`)).toBe(`/supplier/${id}/team`);
  expect(safeReturnPath("/supplier/not-a-uuid?next=https://example.invalid/")).toBe("/account");
});

test("checks strict data, default submission gate, idempotency and private correction revisions", async () => {
  const owner = await app.provision();
  const id = await createApplication(owner.session);
  const fields = readyApplication();
  for (const invalid of [
    { ...fields, applicantId: "other-account" }, { ...fields, status: "approved" },
    { ...fields, categories: ["unknown"] }, { ...fields, categories: ["bus-rentals", "bus-rentals"] },
    { ...fields, destinations: ["unknown"] }, { ...fields, phone: "123" },
    { ...fields, website: "file:///etc/passwd" }, { ...fields, website: "https://name:password@example.test/" },
    { ...fields, capacity: 100001 }, { ...fields, registration: "r\0e" },
  ]) await expect(saveApplication(owner.session, id, 1, invalid)).rejects.toMatchObject({ code: "invalid" });
  await expect(changeApplicantApplication(owner.session, id, "submit", 1)).rejects.toMatchObject({ code: "invalid" });
  await saveApplication(owner.session, id, 1, fields);
  vi.stubEnv("SUPPLIER_APPLICATION_SUBMISSION_ENABLED", "false");
  await expect(changeApplicantApplication(owner.session, id, "submit", 2)).rejects.toMatchObject({ code: "forbidden" });
  vi.stubEnv("SUPPLIER_APPLICATION_SUBMISSION_ENABLED", "true");
  expect(await Promise.all([
    changeApplicantApplication(owner.session, id, "submit", 2),
    changeApplicantApplication(owner.session, id, "submit", 2),
  ])).toEqual([id, id]);

  const lookup = await listReviewApplications(operator.session, { search: fields.legalName, status: "submitted", offset: 0 });
  expect(lookup.rows.map(({ id }) => id)).toEqual([id]);
  await expect(listReviewApplications(operator.session, { search: "' OR 1=1", status: "", offset: 0 })).resolves.toMatchObject({ rows: [] });
  await begin(id);
  await expect(reviewApplication(operator.session, id, { action: "request_corrections", version: 3, feedback: "Add your route details." })).rejects.toMatchObject({ code: "conflict" });
  await reviewApplication(operator.session, id, { action: "request_corrections", version: 4, feedback: "Add your route details." });
  await saveApplication(owner.session, id, 5, { ...fields, coverage: "Confidential revision until resubmission" });
  expect((await readReviewApplication(operator.session, id)).draft.coverage).toBe("");
  await changeApplicantApplication(owner.session, id, "submit", 6);
  const reviewed = await readReviewApplication(operator.session, id);
  expect(reviewed.draft.coverage).toBe("Confidential revision until resubmission");
  expect(reviewed.history.map(({ action }) => action)).toEqual(["submit", "request_corrections", "begin_review", "submit"]);
  expect(reviewed.history.find(({ action }) => action === "request_corrections")?.feedback).toBe("Add your route details.");
});

test("enforces the exact pilot nomination, actor and verified contact on direct calls", async () => {
  const applicant = await app.provision(undefined, "Pilot applicant", {}, { verifyPhone: false });
  const other = await app.provision();
  const id = await createApplication(applicant.session);
  const otherId = await createApplication(other.session);
  await saveApplication(applicant.session, id, 1, readyApplication());
  await saveApplication(other.session, otherId, 1, readyApplication());
  const key = "GHUMIOO_SUPPLIER_VOICE_PILOT_APPLICATION_ID";
  const previous = process.env[key];
  try {
    vi.stubEnv(key, "invalid-nomination");
    await expect(changeApplicantApplication(other.session, otherId, "submit", 2)).rejects.toMatchObject({ code: "forbidden" });
    vi.stubEnv(key, id);
    await expect(changeApplicantApplication(new Headers(), id, "submit", 2)).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(changeApplicantApplication(other.session, id, "submit", 2)).rejects.toMatchObject({ code: "missing" });
    await expect(changeApplicantApplication(other.session, otherId, "submit", 2)).rejects.toMatchObject({ code: "forbidden" });
    await expect(changeApplicantApplication(applicant.session, id, "submit", 2)).rejects.toMatchObject({ code: "contact_verification_required" });
    await app.verifyPhone(applicant.email, applicant.session, applicant.ip);
    await expect(changeApplicantApplication(applicant.session, id, "submit", 2)).resolves.toBe(id);
    await begin(id);
    await app.admin.query('INSERT INTO platform_administrator (user_id) SELECT id FROM "user" WHERE email = $1', [applicant.email]);
    await expect(reviewApplication(applicant.session, id, { action: "approve", version: 4, feedback: "Pilot approval attempt." }))
      .rejects.toMatchObject({ code: "missing" });
  } finally {
    vi.stubEnv(key, previous);
  }
});

test("rolls back approval on audit failure and gives owner access only once across concurrent decisions", async () => {
  const owner = await app.provision();
  const other = await app.provision();
  const draft = readyApplication();
  const id = await submitted(owner, draft);
  await begin(id);
  await app.admin.query(`ALTER TABLE audit_event ADD CONSTRAINT supplier_test_approval_rollback
    CHECK (resource_id <> '${id}' OR action <> 'supplier_application.approve') NOT VALID`);
  try {
    await expect(reviewApplication(operator.session, id, { action: "approve", version: 4, feedback: "Approved after review." })).rejects.toMatchObject({ code: "23514" });
    expect(await listSupplierWorkspaces(owner.session)).toHaveLength(0);
    expect((await readReviewApplication(operator.session, id)).status).toBe("under_review");
    expect((await app.admin.query("SELECT count(*)::int AS count FROM supplier_profile WHERE business_name = $1", [draft.legalName])).rows[0]?.count).toBe(0);
  } finally {
    await app.admin.query("ALTER TABLE audit_event DROP CONSTRAINT supplier_test_approval_rollback");
  }
  const approval = { action: "approve", version: 4, feedback: "Approved after review." };
  const results = await Promise.allSettled([reviewApplication(operator.session, id, approval), reviewApplication(secondOperator.session, id, approval)]);
  expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  expect(results.find(({ status }) => status === "rejected")).toMatchObject({ reason: { code: "conflict" } });
  const winner = results[0]?.status === "fulfilled" ? operator : secondOperator;
  await expect(reviewApplication(winner.session, id, approval)).resolves.toBe(id);
  const record = await readApplicantApplication(owner.session, id);
  const orgId = record.organizationId!;
  expect(record.status).toBe("approved");
  expect(await readSupplierWorkspace(owner.session, orgId)).toMatchObject({ role: "owner", verification: "pending", eligibility: "ineligible",
    details: { categories: ["bus-rentals"], destinations: ["pokhara"] } });
  await expect(readSupplierWorkspace(winner.session, orgId)).rejects.toMatchObject({ code: "missing" });
  await expect(readSupplierWorkspace(other.session, orgId)).rejects.toMatchObject({ code: "missing" });

  const invitation = await issueInvitation(owner.session, orgId, { email: other.email, role: "member" });
  await acceptInvitation(other.session, invitation);
  expect(await readSupplierWorkspace(other.session, orgId)).toMatchObject({ role: "member" });
  const otherId = (await app.admin.query<{ id: string }>('SELECT id FROM "user" WHERE email = $1', [other.email])).rows[0]!.id;
  await updateMembership(owner.session, orgId, { userId: otherId, change: "revoke" });
  await expect(readSupplierWorkspace(other.session, orgId)).rejects.toMatchObject({ code: "missing" });
  await setOrganizationStatus(winner.session, { id: orgId, status: "suspended" });
  await expect(readSupplierWorkspace(owner.session, orgId)).rejects.toMatchObject({ code: "missing" });
  await setOrganizationStatus(winner.session, { id: orgId, status: "active" });
  expect(await listSupplierWorkspaces(owner.session)).toHaveLength(1);

  const audit = (await app.admin.query("SELECT metadata FROM audit_event WHERE resource_id = $1 AND action = 'supplier_application.approve'", [id])).rows;
  expect(audit).toHaveLength(1);
  expect(audit[0]?.metadata).toMatchObject({ from: "under_review", to: "approved", revision: 2 });
  expect(JSON.stringify(audit)).not.toContain(draft.address);
  await expect(app.app.query("UPDATE supplier_application_revision SET content = '{}' WHERE application_id = $1", [id])).rejects.toMatchObject({ code: "42501" });
});

test("blocks duplicate businesses, self-review, and inactive applicants while preserving rejection history", async () => {
  const owner = await app.provision();
  const exact = readyApplication();
  await createSupplierOrganization(operator.session, { displayName: exact.legalName, businessName: exact.legalName, ownerEmail: owner.email });
  const id = await submitted(owner, { ...exact, legalName: exact.legalName.toUpperCase() });
  await begin(id);
  await expect(reviewApplication(operator.session, id, { action: "approve", version: 4, feedback: "Check duplicate legal business." })).rejects.toMatchObject({ code: "conflict" });
  await setAccountStatus(operator.session, { email: owner.email, status: "suspended" });
  await expect(readApplicantApplication(owner.session, id)).rejects.toMatchObject({ code: "unauthenticated" });
  await expect(reviewApplication(operator.session, id, { action: "approve", version: 4, feedback: "Check inactive applicant." })).rejects.toMatchObject({ code: "invalid" });
  await reviewApplication(operator.session, id, { action: "reject", version: 4, feedback: "This business already has a workspace." });
  await setAccountStatus(operator.session, { email: owner.email, status: "active" });
  const restored = await app.signIn(owner.email, owner.ip);
  expect((await readApplicantApplication(restored.session, id)).status).toBe("rejected");
  expect(await createApplication(restored.session)).not.toBe(id);

  const self = await submitted(secondOperator);
  await expect(readReviewApplication(secondOperator.session, self)).rejects.toMatchObject({ code: "missing" });
  await expect(reviewApplication(secondOperator.session, self, { action: "begin_review", version: 3, feedback: "" })).rejects.toMatchObject({ code: "missing" });
});

test("rate-limits new applications while keeping withdrawal and retry history", async () => {
  const owner = await app.provision();
  const ids = [];
  for (let index = 0; index < 4; index++) {
    const id = await createApplication(owner.session);
    ids.push(id);
    await changeApplicantApplication(owner.session, id, "withdraw", 1);
    await expect(changeApplicantApplication(owner.session, id, "withdraw", 1)).resolves.toBe(id);
  }
  expect(new Set(ids).size).toBe(4);
  await expect(createApplication(owner.session)).rejects.toMatchObject({ code: "limited" });
  expect((await listApplicantApplications(owner.session)).every(({ status }) => status === "withdrawn")).toBe(true);
});

test("validates category-local coverage and keeps operating profiles on their submitted revision", async () => {
  const owner = await app.provision();
  const id = await createApplication(owner.session);
  const bus = { category: "bus-rentals", destinations: ["pokhara"], coverage: "", attributes: { subtype: ["Coach"], fleet: 2, capacity: 35 } };
  const stay = { category: "hotels-stays", destinations: [], coverage: "", attributes: { rooms: 12 } };
  const draft = { ...readyApplication(), categories: ["hotels-stays", "bus-rentals"], profiles: [bus, stay] };
  await expect(saveApplication(owner.session, id, 1, {
    ...draft, profiles: [{ ...bus, attributes: { rooms: 10 } }, stay],
  })).rejects.toMatchObject({ code: "invalid" });
  await saveApplication(owner.session, id, 1, draft);
  await expect(changeApplicantApplication(owner.session, id, "submit", 2))
    .rejects.toMatchObject({ code: "invalid", message: expect.stringContaining("Hotels & Stays") });
  const updated = { ...draft, profiles: [bus, { ...stay, destinations: ["bandipur"] }] };
  await saveApplication(owner.session, id, 2, updated);
  await changeApplicantApplication(owner.session, id, "submit", 3);
  expect((await readReviewApplication(operator.session, id)).draft.profiles).toEqual(updated.profiles);
});
