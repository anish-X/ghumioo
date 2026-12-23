import { createHmac } from "node:crypto";
import { authKey } from "@/server/auth/protected-data";
import { beforeAll, afterAll, describe, expect, test, vi } from "vitest";
import { updateProfile, readProfile } from "@/server/accounts/profile";
import { safeReturnPath } from "@/server/auth/return-path";
import { createSupplierOrganization, platformDirectory, reviewSupplier, setAccountStatus, setOrganizationStatus } from "@/server/organizations/administration";
import { acceptInvitation, issueInvitation, listOrganizations, readOrganization, revokeInvitation, updateMembership } from "@/server/organizations/memberships";
import { fixtureAddress, fixturePassword, startFoundation } from "../support/foundation";

let app: Awaited<ReturnType<typeof startFoundation>>;
let platform: Awaited<ReturnType<typeof app.provision>>;
let ownerA: typeof platform;
let ownerB: typeof platform;
let guest: typeof platform;
let outsider: typeof platform;
let orgA: string;
let orgB: string;

async function idFor(email: string) {
  const { rows: [user] } = await app.admin.query<{ id: string }>('SELECT id FROM "user" WHERE email = $1', [email]);
  if (!user) throw new Error("Test identity missing.");
  return user.id;
}

const organization = (ownerEmail: string) => ({ ownerEmail, displayName: "Koshi Charters", businessName: "Koshi Charters Ltd" });

beforeAll(async () => {
  app = await startFoundation(3101, true);
  for (const [key, value] of Object.entries(app.env)) if (value) vi.stubEnv(key, value);
  [platform, ownerA, ownerB, guest, outsider] = await Promise.all([
    app.provision(), app.provision(), app.provision(), app.provision(), app.provision(),
  ]) as [typeof platform, typeof ownerA, typeof ownerB, typeof guest, typeof outsider];
  await app.admin.query('INSERT INTO platform_administrator (user_id) VALUES ($1)', [await idFor(platform.email)]);
  orgA = await createSupplierOrganization(platform.session, organization(ownerA.email));
  orgB = await createSupplierOrganization(platform.session, organization(ownerB.email));
});

afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});

describe("database-backed authentication", () => {
  test("registers, verifies email, signs in and restores the session across an application restart", async () => {
    const email = fixtureAddress();
    const ip = app.newIp();
    const registration = await app.authPost("sign-up/email", {
      email, name: "New customer", phone: await app.fixturePhone(), phoneCountry: "NP", password: fixturePassword, role: "admin", status: "suspended",
    }, ip);
    expect(registration.status).toBe(200);
    expect(registration.headers.getSetCookie()).toHaveLength(1);
    expect(registration.headers.getSetCookie()[0]).toContain("HttpOnly");
    const beforeVerify = await app.authPost("sign-in/email", { email, password: fixturePassword }, ip);
    expect(beforeVerify.status).toBe(401);
    const link = new URL(await app.mailLink(email, "/verify-email/confirm"));
    expect((await fetch(link)).status).toBe(200);
    const confirmed = await app.authPost("complete-registration", {
      token: link.hash.slice(1), name: "New customer", newPassword: fixturePassword,
    }, ip);
    expect(confirmed.ok).toBe(true);
    const { session, login } = await app.signIn(email, ip);
    expect(await login.json()).toEqual({ status: true });
    expect(login.headers.getSetCookie().join(" ")).toMatch(/HttpOnly/);
    expect(login.headers.getSetCookie().join(" ")).toMatch(/SameSite=Lax/i);
    expect((await readProfile(session)).platformAdmin).toBe(false);
    await expect(platformDirectory(session)).rejects.toMatchObject({ code: "forbidden" });
    await updateProfile(session, { displayName: "Persistent customer" });
    await app.restart();
    expect((await fetch(`${app.baseURL}/api/account/session`, { headers: session })).status).toBe(200);
    expect(await (await fetch(`${app.baseURL}/api/account/session`, { headers: session })).json()).toEqual({ signedIn: true });
    const profile = await fetch(`${app.baseURL}/account`, { headers: session });
    expect(await profile.text()).toContain("Persistent customer");
    expect(profile.headers.get("cache-control")).toContain("no-store");
    expect((await app.authPost("sign-out", {}, ip, session)).ok).toBe(true);
    await expect(readProfile(session)).rejects.toMatchObject({ code: "unauthenticated" });
  });

  test("keeps registration credentials unset before proof and consumes the email challenge once", async () => {
    const email = fixtureAddress();
    const ip = app.newIp();
    const unusedPassword = "Unused fixture password before verification";
    const phone = await app.fixturePhone();
    const register = await app.authPost("sign-up/email", { email, name: "Verification fixture", phone, phoneCountry: "NP", password: unusedPassword }, ip);
    expect(register.ok).toBe(true);
    expect((await app.admin.query('SELECT 1 FROM "user" WHERE email = $1', [email])).rowCount).toBe(0);
    expect((await fetch(app.baseURL + "/account", { redirect: "manual" })).status).toBe(307);
    const link = new URL(await app.mailLink(email, "/verify-email/confirm"));
    expect((await fetch(link)).ok).toBe(true);
    expect((await app.admin.query('SELECT 1 FROM "user" WHERE email = $1', [email])).rowCount).toBe(0);
    const payload = { token: link.hash.slice(1), name: "Mailbox fixture", newPassword: fixturePassword };
    const results = await Promise.all([app.authPost("complete-registration", payload, ip), app.authPost("complete-registration", payload, ip)]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 400]);
    expect((await app.authPost("sign-in/email", { email, password: unusedPassword }, ip)).status).toBe(401);
    const replay = await app.authPost("complete-registration", payload, ip);
    expect((await replay.json()).code).toBe("LINK_UNAVAILABLE");
    const duplicate = await app.authPost("sign-up/email", { email, name: "Verification fixture", phone, phoneCountry: "NP" }, ip);
    expect(await duplicate.json()).toEqual(await register.json());
    expect(duplicate.headers.getSetCookie()[0]?.length).toBe(register.headers.getSetCookie()[0]?.length);
    expect((await app.admin.query('SELECT 1 FROM "user" WHERE email = $1 AND "emailVerified"', [email])).rowCount).toBe(1);
  });

  test("corrects a pending address, recovers an expired link and rotates the superseded challenge", async () => {
    const wrong = fixtureAddress();
    const email = fixtureAddress();
    const ip = app.newIp();
    const phone = await app.fixturePhone();
    const original = await app.authPost("sign-up/email", { email: wrong, name: "Correction fixture", phone, phoneCountry: "NP" }, ip);
    const pendingCookie = original.headers.getSetCookie()[0]?.split(";")[0] ?? "";
    const initial = new URL(await app.mailLink(wrong, "/verify-email/confirm"));
    expect((await app.authPost("send-verification-email", { email }, ip, new Headers({ Cookie: pendingCookie }))).ok).toBe(true);
    const payload = { name: "Correction fixture", newPassword: fixturePassword };
    const invalidated = await app.authPost("complete-registration", { ...payload, token: initial.hash.slice(1) }, ip);
    expect(invalidated.status).toBe(400);
    const expired = new URL(await app.mailLink(email, "/verify-email/confirm"));
    await app.admin.query("UPDATE auth_challenge SET expires_at = now() - interval '1 second' WHERE subject = $1", [email]);
    const expiredResult = await app.authPost("complete-registration", { ...payload, token: expired.hash.slice(1) }, ip);
    expect((await expiredResult.json()).code).toBe("LINK_UNAVAILABLE");
    const rateKey = "auth-v1:" + createHmac("sha256", authKey("limits"))
      .update(JSON.stringify(["register", "destination", email])).digest("hex");
    await app.admin.query('UPDATE "rateLimit" SET "lastRequest" = 0 WHERE key = $1', [rateKey]);
    expect((await app.authPost("send-verification-email", { email, phone, phoneCountry: "NP" }, ip)).ok).toBe(true);
    const replacement = new URL(await app.mailLink(email, "/verify-email/confirm", expired.href));
    expect(replacement.hash === expired.hash).toBe(false);
    expect((await app.authPost("complete-registration", { ...payload, token: replacement.hash.slice(1) }, ip)).ok).toBe(true);
  });

  test("requires reauthentication for email change and revokes earlier sessions on confirmation", async () => {
    const person = await app.provision();
    const newEmail = fixtureAddress();
    const denied = await app.authPost("request-email-change", { email: newEmail, password: "Incorrect password 123" }, person.ip, person.session);
    expect(denied.status).toBe(400);
    const change = await app.authPost("request-email-change", { email: newEmail, password: fixturePassword }, person.ip, person.session);
    expect(change.ok).toBe(true);
    expect((await readProfile(person.session)).email).toBe(person.email);
    const link = new URL(await app.mailLink(newEmail, "/verify-email/change"));
    expect((await fetch(link)).ok).toBe(true);
    expect((await app.authPost("complete-email-change", { token: link.hash.slice(1) }, person.ip)).ok).toBe(true);
    await expect(readProfile(person.session)).rejects.toMatchObject({ code: "unauthenticated" });
    const signedIn = await app.signIn(newEmail, person.ip);
    expect((await readProfile(signedIn.session)).email).toBe(newEmail);
  });

  test("guards invalid sign-in, protected pages, cross-origin mutations and expired or revoked sessions", async () => {
    const first = await app.authPost("sign-in/email", { email: guest.email, password: "Incorrect password 123" }, app.newIp());
    const second = await app.authPost("sign-in/email", { email: fixtureAddress(), password: "Incorrect password 123" }, app.newIp());
    expect(first.status).toBe(401);
    expect(second.status).toBe(first.status);
    expect(await second.json()).toEqual(await first.json());

    const blocked = await fetch(`${app.baseURL}/api/auth/sign-out`, {
      method: "POST", body: "{}", headers: { Origin: "https://untrusted.example", ...app.headersFor(app.newIp()) },
    });
    expect(blocked.status).toBe(403);
    const redirect = await fetch(`${app.baseURL}/account/organizations`, { redirect: "manual" });
    expect(redirect.headers.get("location")).toBe("/login?next=%2Faccount%2Forganizations");
    const denied = await fetch(`${app.baseURL}/operations/foundation`, { headers: guest.session });
    expect(denied.status).toBe(404);
    expect((await fetch(`${app.baseURL}/api/auth/get-session`)).status).toBe(404);

    const person = await app.provision();
    await app.admin.query('UPDATE "session" SET "expiresAt" = now() - interval \'1 second\' WHERE "userId" = $1', [await idFor(person.email)]);
    await expect(readProfile(person.session)).rejects.toMatchObject({ code: "unauthenticated" });
    const renewed = await app.signIn(person.email, person.ip);
    await app.admin.query('DELETE FROM "session" WHERE "userId" = $1', [await idFor(person.email)]);
    await expect(readProfile(renewed.session)).rejects.toMatchObject({ code: "unauthenticated" });
  });

  test("throttles repeated failed sign-in from one source without locking the account from another source", async () => {
    const person = await app.provision();
    const ip = app.newIp();
    const credentials = { email: person.email, password: "Incorrect password 123" };
    for (let attempt = 0; attempt < 4; attempt++) {
      expect((await app.authPost("sign-in/email", credentials, ip)).status).toBe(401);
    }
    expect((await app.authPost("sign-in/email", { ...credentials, password: fixturePassword }, ip)).status).toBe(200);
    expect((await app.authPost("sign-in/email", credentials, ip)).status).toBe(401);
    expect((await app.authPost("sign-in/email", credentials, ip)).status).toBe(429);
    expect((await app.authPost("sign-in/email", { ...credentials, password: fixturePassword }, app.newIp())).status).toBe(200);
    expect((await app.authPost("sign-in/email", { email: outsider.email, password: fixturePassword }, ip)).status).toBe(200);

    const key = "auth-v1:" + createHmac("sha256", authKey("limits"))
      .update(JSON.stringify(["sign-in/email", "failed-pair", JSON.stringify([ip, person.email])])).digest("hex");
    const expired = await app.admin.query('UPDATE "rateLimit" SET "lastRequest" = 0 WHERE key = $1', [key]);
    expect(expired.rowCount).toBe(1);
    expect((await app.authPost("sign-in/email", { ...credentials, password: fixturePassword }, ip)).status).toBe(200);
  });

  test("admits three recovery requests per destination per hour without disclosing account status", async () => {
    const [known, unknown] = [(await app.provision()).email, fixtureAddress()];
    for (const email of [known, unknown]) {
      const minuteKey = "auth-v1:" + createHmac("sha256", authKey("limits"))
        .update(JSON.stringify(["request-password-reset", "destination", email])).digest("hex");
      const challengeId = async () => (await app.admin.query<{ id: string }>(
        "SELECT id FROM auth_challenge WHERE purpose = 'reset' AND destination = $1", [email],
      )).rows[0]?.id;
      let previous: string | undefined;
      for (let attempt = 1; attempt <= 4; attempt++) {
        await app.admin.query('UPDATE "rateLimit" SET "lastRequest" = 0 WHERE key = $1', [minuteKey]);
        const response = await app.authPost("request-password-reset", { email }, app.newIp());
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ status: true });
        const current = await challengeId();
        if (email === known && attempt <= 3) {
          expect(current).toBeDefined();
          expect(current).not.toBe(previous);
        } else {
          expect(current).toBe(previous);
        }
        previous = current;
      }
    }
  });

  test("sends local recovery mail, constrains callbacks, revokes sessions and applies PostgreSQL throttling", async () => {
    const person = await app.provision();
    const reset = await app.authPost("request-password-reset", { email: person.email, next: "https://untrusted.example" }, person.ip);
    expect(reset.ok).toBe(true);
    const target = new URL(await app.mailLink(person.email, "/reset-password"));
    expect((await fetch(target)).status).toBe(200);
    expect(target.origin).toBe(app.baseURL);
    expect(target.pathname).toBe("/reset-password");
    const token = target.hash.slice(1);
    expect(token.length).toBe(43);
    const newPassword = "New foundation password 456!";
    const completed = await app.authPost("reset-password", { token, newPassword }, person.ip);
    expect(completed.ok).toBe(true);
    expect((await completed.json()).destination).toBe("/login?reset=1&next=%2Faccount");
    expect((await app.authPost("reset-password", { token: token ?? "", newPassword }, person.ip)).ok).toBe(false);
    await expect(readProfile(person.session)).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(app.signIn(person.email, person.ip, newPassword)).resolves.toHaveProperty("session");
    const ip = app.newIp();
    const attempts = await Promise.all(Array.from({ length: 12 }, () =>
      app.authPost("sign-in/email", { email: fixtureAddress(), password: fixturePassword }, ip)));
    expect(attempts.filter(({ status }) => status === 429)).toHaveLength(2);
  });
});

describe("tenant authorization and database integrity", () => {
  test("keeps customer identity and profile writes scoped to the signed-in account", async () => {
    await expect(updateProfile(guest.session, { displayName: "Other", userId: await idFor(ownerA.email) })).rejects.toMatchObject({ code: "invalid" });
    await expect(updateProfile(guest.session, { displayName: "Other", role: "admin" })).rejects.toMatchObject({ code: "invalid" });
    await updateProfile(guest.session, { displayName: "Updated guest" });
    expect((await readProfile(guest.session)).displayName).toBe("Updated guest");
    expect((await readProfile(ownerA.session)).displayName).not.toBe("Updated guest");
  });

  test("requires a specific active membership for read and write and enforces membership role hierarchies", async () => {
    await expect(readOrganization(ownerA.session, orgB)).rejects.toMatchObject({ code: "missing" });
    await expect(issueInvitation(ownerA.session, orgB, { email: guest.email, role: "admin" })).rejects.toMatchObject({ code: "missing" });
    await expect(createSupplierOrganization(ownerA.session, organization(ownerA.email))).rejects.toMatchObject({ code: "forbidden" });
    await expect(reviewSupplier(ownerA.session, orgA, { verification: "verified", eligibility: "eligible" })).rejects.toMatchObject({ code: "forbidden" });
    const code = await issueInvitation(ownerA.session, orgA, { email: guest.email, role: "member" });
    await expect(acceptInvitation(outsider.session, code)).rejects.toMatchObject({ code: "invalid" });
    expect(await acceptInvitation(guest.session, code)).toBe(orgA);
    await expect(acceptInvitation(guest.session, code)).rejects.toMatchObject({ code: "invalid" });
    await expect(issueInvitation(guest.session, orgA, { email: outsider.email, role: "member" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(updateMembership(guest.session, orgA, { userId: await idFor(guest.email), change: "admin" })).rejects.toMatchObject({ code: "forbidden" });

    const guestId = await idFor(guest.email);
    await updateMembership(ownerA.session, orgA, { userId: guestId, change: "admin" });
    await expect(issueInvitation(guest.session, orgA, { email: outsider.email, role: "admin" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(updateMembership(guest.session, orgA, { userId: await idFor(ownerA.email), change: "revoke" })).rejects.toMatchObject({ code: "missing" });
    await expect(updateMembership(ownerA.session, orgB, { userId: guestId, change: "revoke" })).rejects.toMatchObject({ code: "missing" });

    const issued = await issueInvitation(guest.session, orgA, { email: outsider.email, role: "member" });
    const invite = (await readOrganization(ownerA.session, orgA)).invitations.find(({ recipient_email }) => recipient_email === outsider.email);
    expect(invite).toBeDefined();
    await expect(revokeInvitation(ownerB.session, orgB, invite?.id)).rejects.toMatchObject({ code: "missing" });
    await revokeInvitation(ownerA.session, orgA, invite?.id);
    await expect(acceptInvitation(outsider.session, issued)).rejects.toMatchObject({ code: "invalid" });
    await updateMembership(ownerA.session, orgA, { userId: guestId, change: "revoke" });
    await expect(readOrganization(guest.session, orgA)).rejects.toMatchObject({ code: "missing" });
    await expect(listOrganizations(guest.session)).resolves.toEqual([]);
  });

  test("enforces invitation expiry and serializes issuance and redemption; rolls back when audit cannot be written", async () => {
    const person = await app.provision();
    const expired = await issueInvitation(ownerB.session, orgB, { email: person.email, role: "member" });
    await app.admin.query(
      "UPDATE organization_invitation SET created_at = now() - interval '1 day', expires_at = now() - interval '1 minute' WHERE organization_id = $1 AND recipient_email = $2",
      [orgB, person.email],
    );
    await expect(acceptInvitation(person.session, expired)).rejects.toMatchObject({ code: "invalid" });
    const issues = await Promise.allSettled([
      issueInvitation(ownerB.session, orgB, { email: person.email, role: "member" }),
      issueInvitation(ownerB.session, orgB, { email: person.email, role: "member" }),
    ]);
    expect(issues.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    const code = issues.find((result) => result.status === "fulfilled")?.value;
    expect(code).toBeDefined();
    const accepts = await Promise.allSettled([acceptInvitation(person.session, code), acceptInvitation(person.session, code)]);
    expect(accepts.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect((await readOrganization(person.session, orgB)).role).toBe("member");

    // Force a database-side audit failure for one identifiable test organization.
    const rollbackOwner = await app.provision();
    const failingOrg = await createSupplierOrganization(platform.session, organization(rollbackOwner.email));
    await app.admin.query(`ALTER TABLE audit_event ADD CONSTRAINT phase4a_test_force_rollback
      CHECK (action <> 'organization.status_changed' OR resource_id <> '${failingOrg}') NOT VALID`);
    try {
      await expect(setOrganizationStatus(platform.session, { id: failingOrg, status: "suspended" })).rejects.toMatchObject({ code: "23514" });
      expect((await readOrganization(rollbackOwner.session, failingOrg)).org.status).toBe("active");
    } finally {
      await app.admin.query("ALTER TABLE audit_event DROP CONSTRAINT phase4a_test_force_rollback");
    }

    await expect(app.admin.query(
      "INSERT INTO organization_membership (organization_id, user_id, role) VALUES ($1, $2, 'owner')",
      [orgA, await idFor(outsider.email)],
    )).rejects.toMatchObject({ code: "23505" });
    await expect(app.admin.query(
      'INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, $2, $3, true)',
      ["duplicate-phase4a-test", "Duplicate customer", ownerA.email],
    )).rejects.toMatchObject({ code: "23505" });
  });

  test("records audited supplier and account status changes and denies access after suspension", async () => {
    const person = await app.provision();
    await expect(reviewSupplier(platform.session, orgA, { verification: "pending", eligibility: "eligible" })).rejects.toMatchObject({ code: "invalid" });
    await reviewSupplier(platform.session, orgA, { verification: "verified", eligibility: "eligible" });
    expect((await readOrganization(ownerA.session, orgA)).supplier?.eligibility_status).toBe("eligible");
    await setOrganizationStatus(platform.session, { id: orgA, status: "suspended" });
    await expect(readOrganization(ownerA.session, orgA)).rejects.toMatchObject({ code: "missing" });
    await expect(issueInvitation(ownerA.session, orgA, { email: outsider.email, role: "member" })).rejects.toMatchObject({ code: "missing" });
    await setOrganizationStatus(platform.session, { id: orgA, status: "active" });
    expect((await readOrganization(ownerA.session, orgA)).supplier?.eligibility_status).toBe("ineligible");

    await expect(setAccountStatus(ownerA.session, { email: person.email, status: "suspended" })).rejects.toMatchObject({ code: "forbidden" });
    await setAccountStatus(platform.session, { email: person.email, status: "suspended" });
    await expect(readProfile(person.session)).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(app.signIn(person.email, person.ip)).rejects.toThrow("401");
    await setAccountStatus(platform.session, { email: person.email, status: "active" });
    await expect(readProfile(person.session)).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(app.signIn(person.email, person.ip)).resolves.toHaveProperty("session");

    const { rows } = await app.admin.query<{ action: string; metadata: Record<string, string> }>(
      "SELECT action, metadata FROM audit_event WHERE organization_id = $1 OR resource_id = $2",
      [orgA, await idFor(person.email)],
    );
    expect(rows.map(({ action }) => action)).toEqual(expect.arrayContaining([
      "organization.created", "invitation.issued", "invitation.accepted", "invitation.revoked", "membership.role_changed",
      "membership.revoked", "organization.supplier_reviewed", "organization.status_changed", "user.status_changed",
    ]));
    expect(JSON.stringify(rows)).not.toContain("@example.test");
    await expect(app.app.query("SELECT * FROM audit_event")).rejects.toMatchObject({ code: "42501" });
    await expect(app.admin.query("DELETE FROM audit_event WHERE organization_id = $1", [orgA])).rejects.toMatchObject({ code: "42501" });
  });
});

test("revalidates travel return context and limits the commercial schema to synthetic checkout", async () => {
  const tampered = "/custom-trips?source=bus-rentals&origin=unknown&listing=other-tenant&passengers=999&vehicle=truck&notes=private&email=hidden";
  expect(safeReturnPath(tampered)).toBe("/custom-trips?source=bus-rentals");
  expect(safeReturnPath("/custom-trips?source=bus-rentals&listing=demo-charter-001")).toContain("listing=demo-charter-001");
  for (const next of ["//evil.example", "https://evil.example", "/\\evil.example", "/login", "/account?role=admin"]) {
    expect(safeReturnPath(next)).toBe("/account");
  }
  const { rows } = await app.admin.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema='public'
      AND table_name ~ 'quote|payment|booking|checkout|settlement|refund' ORDER BY table_name`,
  );
  expect(rows.map(row => row.table_name)).toEqual([
    "consumer_checkout_claim","consumer_checkout_closure","consumer_checkout_item","consumer_checkout_order","consumer_checkout_staff","consumer_demo_payment_policy",
    "hosted_tours_quote_exception_grant",
  ]);

  const { rows: exceptionColumns } = await app.admin.query(
    `SELECT column_name,data_type,is_nullable FROM information_schema.columns
      WHERE table_schema='public' AND table_name='hosted_tours_quote_exception_grant'
      ORDER BY ordinal_position`,
  );
  expect(exceptionColumns).toEqual([
    { column_name: "generation", data_type: "integer", is_nullable: "NO" },
    { column_name: "operator_id", data_type: "text", is_nullable: "NO" },
    { column_name: "grant_id", data_type: "uuid", is_nullable: "NO" },
    { column_name: "auth_generation", data_type: "integer", is_nullable: "NO" },
    { column_name: "provisioned_at", data_type: "timestamp with time zone", is_nullable: "NO" },
    { column_name: "provisioned_by", data_type: "name", is_nullable: "NO" },
    { column_name: "revoked_at", data_type: "timestamp with time zone", is_nullable: "YES" },
  ]);

  const { rows: relation } = await app.admin.query(
    `SELECT c.relkind, pg_get_userbyid(c.relowner)=current_user AS owned_by_migrator
      FROM pg_class c WHERE c.oid='public.hosted_tours_quote_exception_grant'::regclass`,
  );
  expect(relation).toEqual([{ relkind: "r", owned_by_migrator: true }]);
  const { rows: directGrants } = await app.admin.query(
    `SELECT a.grantee,a.privilege_type FROM pg_class c
      CROSS JOIN LATERAL aclexplode(c.relacl) a
      WHERE c.oid='public.hosted_tours_quote_exception_grant'::regclass AND a.grantee<>c.relowner
      UNION ALL
      SELECT a.grantee,a.privilege_type FROM pg_attribute t JOIN pg_class c ON c.oid=t.attrelid
      CROSS JOIN LATERAL aclexplode(t.attacl) a
      WHERE c.oid='public.hosted_tours_quote_exception_grant'::regclass
        AND t.attnum>0 AND NOT t.attisdropped AND a.grantee<>c.relowner`,
  );
  expect(directGrants).toEqual([]);

  const { rows: runtimeAccess } = await app.app.query(
    `SELECT pg_has_role(current_user,c.relowner,'MEMBER') AS owner_member,
      has_any_column_privilege(current_user,c.oid,'SELECT, INSERT, UPDATE, REFERENCES') AS column_access,
      ARRAY(SELECT a.privilege_type FROM aclexplode(acldefault('r',c.relowner)) a
        WHERE has_table_privilege(current_user,c.oid,a.privilege_type)
        ORDER BY a.privilege_type) AS table_privileges
      FROM pg_class c WHERE c.oid='public.hosted_tours_quote_exception_grant'::regclass`,
  );
  expect(runtimeAccess).toEqual([{ owner_member: false, column_access: false, table_privileges: [] }]);

  const { rows: exceptionFunctions } = await app.app.query(
    `SELECT p.proname,p.prosecdef AS security_definer,
      has_function_privilege(current_user,p.oid,'EXECUTE') AS can_execute,
      has_function_privilege(current_user,p.oid,'EXECUTE WITH GRANT OPTION') AS can_grant,
      EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
        WHERE a.grantee<>p.proowner AND a.grantee<>current_user::regrole) AS other_grantees
      FROM pg_proc p WHERE p.oid IN (
        'public.hosted_tours_package_exception(uuid,integer,text,text,integer,text,text,boolean)'::regprocedure,
        'public.hosted_tours_quote_exception_actor(text,integer)'::regprocedure)
      ORDER BY p.proname`,
  );
  expect(exceptionFunctions).toEqual([
    { proname: "hosted_tours_package_exception", security_definer: true, can_execute: true, can_grant: false, other_grantees: false },
    { proname: "hosted_tours_quote_exception_actor", security_definer: true, can_execute: true, can_grant: false, other_grantees: false },
  ]);
});
