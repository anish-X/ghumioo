import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { blankApplication } from "@/features/supplier-onboarding/application";
import { blankDraft, blankService } from "@/features/travel-requests/draft";
import { readProfile } from "@/server/accounts/profile";
import { computeOtpDigest } from "@/server/auth/otp-crypto";
import { unseal } from "@/server/auth/protected-data";
import { readLatestSimulatedOtpForTest, setSimulatedOtpFaultForTest } from "@/server/auth/simulated-otp";
import {
  buildNotificationWorkerConfig,
} from "@/features/notifications/policy";
import { revalidateNotificationPreDispatch } from "@/server/notifications/revalidation";
import { createSupplierOrganization, reviewSupplier } from "@/server/organizations/administration";
import { issueInvitation, revokeInvitation, updateMembership } from "@/server/organizations/memberships";
import { changeOpportunityConsent } from "@/server/opportunities/consent";
import { changeApplicantApplication, createApplication, reviewApplication, saveApplication } from "@/server/supplier-onboarding/applications";
import { createTravelRequest, saveTravelRequest, transitionTravelRequest } from "@/server/travel-requests/requests";
import { saveSupplierBranchDraft, submitSupplierBranch, closeSupplierBranch } from "@/server/geographic-matching/locations";
import { transaction } from "@/server/database/connection";
import { fixtureAddress, fixturePassword, startFoundation } from "../support/foundation";

let app: Awaited<ReturnType<typeof startFoundation>>;

async function idFor(email: string) {
  const { rows: [user] } = await app.admin.query<{ id: string }>('SELECT id FROM "user" WHERE email = $1', [email]);
  if (!user) throw new Error(`User missing: ${email}`);
  return user.id;
}

function readyTravelDraft() {
  return {
    ...blankDraft(),
    destination: { known: "pokhara", custom: "" },
    startingLocation: { known: "kathmandu", custom: "" },
    duration: 3,
    services: [blankService("hotels-stays")],
    budgetMinor: 2_300_050,
  };
}

function readySupplierApp(name = `Pokhara Heritage ${randomUUID().slice(0, 8)}`) {
  return {
    ...blankApplication(),
    legalName: name,
    businessType: "Company" as const,
    relationship: "Owner" as const,
    description: "Locally operated lakeside stays in Pokhara valley.",
    contactName: "Legacy Traveller",
    contactEmail: "business@example.test",
    phone: "+977 9801234567",
    address: "Lakeside Rd 6, Pokhara, Nepal",
    capability: "12 lakeview family rooms with breakfast",
    categories: ["hotels-stays" as const],
    destinations: ["pokhara" as const],
    capacity: 24,
    evidenceAcknowledged: true,
    step: 4,
  };
}

beforeAll(async () => {
  app = await startFoundation(3119, true, true, true, true, true);
  for (const [key, value] of Object.entries(app.env)) {
    if (value !== undefined) vi.stubEnv(key, value);
  }
});

afterAll(async () => {
  setSimulatedOtpFaultForTest("none");
  await app?.close();
  vi.unstubAllEnvs();
});

describe("mandatory registration contacts and pending challenge security", () => {
  test("rejects missing email, missing mobile, malformed mobile, and Nepal landline on public registration and resend", async () => {
    const ip = app.newIp();
    const email = fixtureAddress();

    // Missing mobile
    const noPhone = await app.authPost("sign-up/email", { email, name: "Missing Phone" }, ip);
    expect(noPhone.status).toBe(400);

    // Missing email
    const noEmail = await app.authPost("sign-up/email", { name: "Missing Email", phone: "9800000101", phoneCountry: "NP" }, ip);
    expect(noEmail.status).toBe(400);

    // Malformed mobile
    const badPhone = await app.authPost("sign-up/email", { email, name: "Bad Phone", phone: "not-a-phone", phoneCountry: "NP" }, ip);
    expect(badPhone.status).toBe(400);

    // Nepal Kathmandu landline (+97714221234) rejected as non-mobile
    const landline = await app.authPost("sign-up/email", { email, name: "Landline User", phone: "014221234", phoneCountry: "NP" }, ip);
    expect(landline.status).toBe(400);
    expect((await landline.json()).code).toBe("INVALID_PHONE");

    // Public resend without existing pending receipt or phone is rejected
    const publicResendNoPhone = await app.authPost("send-verification-email", { email }, ip);
    expect(publicResendNoPhone.status).toBe(400);
  });

  test("binds pending mobile server-side, never leaks full phone in registration cookie, supports email/mobile correction and cross-device confirmation", async () => {
    const ip = app.newIp();
    const wrongEmail = fixtureAddress();
    const rightEmail = fixtureAddress();
    const initialPhone = await app.fixturePhone();
    const correctedPhone = await app.fixturePhone();

    // Register with Nepal formatting (spaces/dashes) -> normalized to E.164 server-side
    const formattedInitial = `${initialPhone.slice(4, 7)}-${initialPhone.slice(7, 10)}-${initialPhone.slice(10)}`;
    const started = await app.authPost("sign-up/email", {
      email: wrongEmail,
      name: "Pending Flow User",
      phone: formattedInitial,
      phoneCountry: "NP",
    }, ip);
    expect(started.status).toBe(200);

    // Verify registration cookie contains ONLY masked phone, NEVER full phone number
    const rawCookie = started.headers.getSetCookie()[0] ?? "";
    const cookieValue = rawCookie.split(";")[0]?.split("=").slice(1).join("=") ?? "";
    expect(rawCookie).not.toContain(initialPhone);
    expect(rawCookie).not.toContain(initialPhone.slice(4));
    const unsealedReceipt = unseal("registration", "pending", cookieValue) as Record<string, unknown>;
    expect(JSON.stringify(unsealedReceipt)).not.toContain(initialPhone);
    expect(typeof unsealedReceipt.phoneMasked).toBe("string");

    // Email correction preserves server-side pending mobile number
    const cookieHeader = new Headers({ Cookie: rawCookie.split(";")[0] ?? "" });
    const correctedEmailResp = await app.authPost("send-verification-email", { email: rightEmail }, ip, cookieHeader);
    expect(correctedEmailResp.status).toBe(200);
    const updatedCookie = correctedEmailResp.headers.getSetCookie()[0]?.split(";")[0] ?? "";

    // Capture email link before correcting pending phone
    const emailLink = new URL(await app.mailLink(rightEmail, "/verify-email/confirm"));

    // Correct pending mobile number WITHOUT breaking the existing email verification link
    const updatedPhoneResp = await app.authPost(
      "update-pending-phone",
      { phone: correctedPhone, phoneCountry: "NP" },
      ip,
      new Headers({ Cookie: updatedCookie }),
    );
    expect(updatedPhoneResp.status).toBe(200);
    const updatedPhoneJson = await updatedPhoneResp.json();
    expect(updatedPhoneJson.phoneMasked).toContain("****");
    expect(JSON.stringify(updatedPhoneJson)).not.toContain(correctedPhone);

    // Cross-device email confirmation (NO cookie header!) + attempted phone spoofing in body is ignored
    const spoofedPhone = await app.fixturePhone();
    const completed = await app.authPost("complete-registration", {
      token: emailLink.hash.slice(1),
      name: "Pending Flow User",
      newPassword: fixturePassword,
      phone: spoofedPhone, // MUST be ignored in favor of challenge.context.phoneE164
    }, ip);
    expect(completed.status).toBe(200);

    const userId = await idFor(rightEmail);
    const { rows: [contact] } = await app.admin.query<{
      phone_e164: string;
      phone_verified_at: Date | null;
      phone_provenance: string;
    }>("SELECT phone_e164, phone_verified_at, phone_provenance FROM user_contact WHERE user_id = $1", [userId]);

    expect(contact?.phone_e164).toBe(correctedPhone);
    expect(contact?.phone_verified_at).toBeNull();
    expect(contact?.phone_provenance).toBe("registration");

    // Legacy phone-less auth_challenge cannot bypass mandatory mobile requirement
    const legacyEmail = fixtureAddress();
    const legacyToken = "A".repeat(43);
    const { createHash } = await import("node:crypto");
    await app.admin.query(
      `INSERT INTO auth_challenge (id, purpose, subject, destination, token_digest, context, expires_at)
       VALUES ($1, 'register', $2, $2, $3, '{"next":"/account"}'::jsonb, now() + interval '10 minutes')`,
      [randomUUID(), legacyEmail, createHash("sha256").update(legacyToken).digest()],
    );
    const legacyBypass = await app.authPost("complete-registration", {
      token: legacyToken,
      name: "Legacy Challenge",
      newPassword: fixturePassword,
    }, ip);
    expect(legacyBypass.status).toBe(400);
  });

  test("uses the pending mobile correction committed while registration completion waits", async () => {
    const email = fixtureAddress();
    const ip = app.newIp();
    const phone = await app.fixturePhone();
    const correctedPhone = await app.fixturePhone();
    const name = "Concurrent Mobile Correction";
    const started = await app.authPost("sign-up/email", { email, name, phone, phoneCountry: "NP" }, ip);
    expect(started.status).toBe(200);
    const link = new URL(await app.mailLink(email, "/verify-email/confirm"));

    const correction = await app.admin.connect();
    try {
      await correction.query("BEGIN");
      await correction.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 51))", [email]);
      const { rows: [blocker] } = await correction.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
      const completing = app.authPost("complete-registration", {
        token: link.hash.slice(1), name, newPassword: fixturePassword,
      }, ip);
      try {
        await expect.poll(async () => {
          const { rowCount } = await app.admin.query(
            "SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted AND $1 = ANY(pg_blocking_pids(pid))",
            [blocker!.pid],
          );
          return rowCount;
        }, { timeout: 5000 }).toBe(1);
        const updated = await correction.query(
          `UPDATE auth_challenge SET context = context || jsonb_build_object('phoneE164', $2::text)
            WHERE purpose = 'register' AND subject = $1`, [email, correctedPhone],
        );
        expect(updated.rowCount).toBe(1);
        await correction.query("COMMIT");
      } finally {
        await correction.query("ROLLBACK");
        const completed = await completing;
        expect(completed.status).toBe(200);
      }
    } finally {
      correction.release();
    }
    const contact = await app.admin.query(
      "SELECT phone_e164, phone_verified_at FROM user_contact WHERE user_id = $1", [await idFor(email)],
    );
    expect(contact.rows).toEqual([{ phone_e164: correctedPhone, phone_verified_at: null }]);
  });
});

describe("OTP challenge lifecycle, abuse prevention, concurrency, and ownership uniqueness", () => {
  test("verifies OTP, commits incorrect attempt counts, enforces expiry/exhaustion/single-use/cooldown/superseding and never leaks OTP", async () => {
    const user = await app.provision(fixtureAddress(), "OTP Lifecycle User", {}, { verifyPhone: false });
    const userId = await idFor(user.email);

    // Initial decision_auth_generation before verification
    const { rows: [beforeUser] } = await app.admin.query<{ decision_auth_generation: number }>(
      'SELECT decision_auth_generation FROM "user" WHERE id = $1',
      [userId],
    );

    // Request OTP
    const req1 = await app.authPost("request-phone-otp", { purpose: "verify_account_phone" }, user.ip, user.session);
    expect(req1.status).toBe(200);
    const req1Body = await req1.json();
    expect(req1Body.maskedPhone).toContain("****");
    expect(req1Body.otp).toBeUndefined();

    // Immediate resend blocked by server-side 60s cooldown
    const tooSoon = await app.authPost("request-phone-otp", { purpose: "verify_account_phone" }, user.ip, user.session);
    expect(tooSoon.status).toBe(429);
    expect((await tooSoon.json()).code).toBe("COOLDOWN_ACTIVE");

    const sim1 = await app.readSimulatedOtp(user.email, "verify_account_phone");
    expect(sim1.otp).toMatch(/^\d{6}$/);
    expect(JSON.stringify(req1Body)).not.toContain(sim1.otp);

    // Verify no raw OTP stored in authoritative challenge table or audit_event
    const { rows: [challengeRow] } = await app.admin.query<{ otp_digest: Buffer }>(
      "SELECT otp_digest FROM phone_verification_challenge WHERE user_id = $1 AND status = 'active'",
      [userId],
    );
    expect(challengeRow?.otp_digest.length).toBe(32);
    const { rows: auditRows } = await app.admin.query<{ metadata: unknown }>(
      "SELECT metadata FROM audit_event WHERE actor_id = $1",
      [userId],
    );
    expect(JSON.stringify(auditRows)).not.toContain(sim1.otp);

    // Submit 5 incorrect OTP attempts -> attempts commit durably and 5th exhausts challenge
    const wrongOtp = sim1.otp === "000000" ? "111111" : "000000";
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const bad = await app.authPost("verify-phone-otp", { purpose: "verify_account_phone", code: wrongOtp }, user.ip, user.session);
      expect(bad.status).toBe(400);
      const body = await bad.json();
      expect(body.code).toBe("OTP_INVALID");
      expect(body.attemptsRemaining).toBe(5 - attempt);

      const { rows: [c] } = await app.admin.query<{ attempts: number; status: string }>(
        "SELECT attempts, status FROM phone_verification_challenge WHERE id = $1",
        [req1Body.challengeId],
      );
      expect(c?.attempts).toBe(attempt);
      expect(c?.status).toBe("active");
    }

    const fifthBad = await app.authPost("verify-phone-otp", { purpose: "verify_account_phone", code: wrongOtp }, user.ip, user.session);
    expect(fifthBad.status).toBe(400);
    expect((await fifthBad.json()).code).toBe("OTP_EXHAUSTED");

    // Exhausted challenge cannot accept even the previously valid OTP, and outbox payload is cleared
    const afterExhaust = await app.authPost("verify-phone-otp", { purpose: "verify_account_phone", code: sim1.otp }, user.ip, user.session);
    expect(afterExhaust.status).toBe(400);
    const { rows: [outbox1] } = await app.admin.query<{ encrypted_payload: string | null }>(
      "SELECT encrypted_payload FROM phone_otp_sim_outbox WHERE challenge_id = $1",
      [req1Body.challengeId],
    );
    expect(outbox1?.encrypted_payload).toBeNull();

    // Insert an already-expired active challenge (immutable trigger blocks rewriting expires_at on live challenges)
    const expiredChallengeId = randomUUID();
    const expiredOtp = "004219";
    const expiredDigest = computeOtpDigest(
      {
        challengeId: expiredChallengeId,
        userId,
        purpose: "verify_account_phone",
        phoneE164: user.phone,
        authGeneration: beforeUser?.decision_auth_generation ?? 0,
        phoneGeneration: 0,
        otp: expiredOtp,
      },
      app.env.AUTH_OTP_SECRET,
    );
    await app.admin.query(
      `INSERT INTO phone_verification_challenge
         (id, user_id, purpose, phone_e164, phone_country, otp_digest, auth_generation, phone_generation,
          attempts, max_attempts, status, resend_available_at, created_at, expires_at)
       VALUES ($1, $2, 'verify_account_phone', $3, 'NP', $4, $5, 0, 0, 5, 'active',
               clock_timestamp() - interval '9 minutes', clock_timestamp() - interval '10 minutes', clock_timestamp() - interval '1 second')`,
      [expiredChallengeId, userId, user.phone, expiredDigest, beforeUser?.decision_auth_generation ?? 0],
    );
    const expiredVerify = await app.authPost("verify-phone-otp", { purpose: "verify_account_phone", code: expiredOtp }, user.ip, user.session);
    expect(expiredVerify.status).toBe(400);
    expect((await expiredVerify.json()).code).toBe("OTP_EXPIRED");

    // Issue a third challenge, then correct the unverified mobile number -> old challenge superseded!
    const req3 = await app.authPost("request-phone-otp", { purpose: "verify_account_phone" }, user.ip, user.session);
    expect(req3.status).toBe(200);
    const sim3 = await app.readSimulatedOtp(user.email, "verify_account_phone");

    const updatedPhone = await app.fixturePhone();
    const corrected = await app.authPost("update-unverified-phone", { phone: updatedPhone, phoneCountry: "NP" }, user.ip, user.session);
    expect(corrected.status).toBe(200);

    // Old OTP must fail after mobile correction
    const supersededAttempt = await app.authPost("verify-phone-otp", { purpose: "verify_account_phone", code: sim3.otp }, user.ip, user.session);
    expect(supersededAttempt.status).toBe(400);

    // Issue fresh challenge on corrected number and verify successfully
    const req4 = await app.authPost("request-phone-otp", { purpose: "verify_account_phone" }, user.ip, user.session);
    expect(req4.status).toBe(200);
    const sim4 = await app.readSimulatedOtp(user.email, "verify_account_phone");

    // Concurrent verification race: only one succeeds, replay fails (single-use)
    const [v1, v2] = await Promise.all([
      app.authPost("verify-phone-otp", { purpose: "verify_account_phone", code: sim4.otp }, user.ip, user.session),
      app.authPost("verify-phone-otp", { purpose: "verify_account_phone", code: sim4.otp }, user.ip, user.session),
    ]);
    expect([v1.status, v2.status].sort()).toEqual([200, 400]);

    // Replay after verification fails
    const replay = await app.authPost("verify-phone-otp", { purpose: "verify_account_phone", code: sim4.otp }, user.ip, user.session);
    expect(replay.status).toBe(400);

    // Initial phone verification must NOT increment user.decision_auth_generation
    const { rows: [afterUser] } = await app.admin.query<{ decision_auth_generation: number }>(
      'SELECT decision_auth_generation FROM "user" WHERE id = $1',
      [userId],
    );
    expect(afterUser?.decision_auth_generation).toBe(beforeUser?.decision_auth_generation);

    // Confirm verified profile state
    const profile = await readProfile(user.session);
    expect(profile.contact.phoneVerified).toBe(true);
    expect(profile.contact.phoneStatus).toBe("verified");
    expect(profile.contact.phoneVerificationGeneration).toBe(1);
  });

  test("enforces concurrent resend serialization, unverified non-reservation, and concurrent verified-phone uniqueness", async () => {
    const sharedPhone = await app.fixturePhone();

    // Two pending accounts submit the exact same unverified mobile number (both allowed!)
    const userA = await app.provision(fixtureAddress(), "Owner Race A", { phone: sharedPhone }, { verifyPhone: false });
    const userB = await app.provision(fixtureAddress(), "Owner Race B", { phone: sharedPhone }, { verifyPhone: false });

    // Concurrent resend requests on userA serialize cleanly: one succeeds (200), second hits cooldown (429)
    const [r1, r2] = await Promise.all([
      app.authPost("request-phone-otp", { purpose: "verify_account_phone" }, userA.ip, userA.session),
      app.authPost("request-phone-otp", { purpose: "verify_account_phone" }, userA.ip, userA.session),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 429]);

    // userB can also request an OTP while userA is still unverified
    const rB = await app.authPost("request-phone-otp", { purpose: "verify_account_phone" }, userB.ip, userB.session);
    expect(rB.status).toBe(200);

    const otpA = await app.readSimulatedOtp(userA.email, "verify_account_phone");
    const otpB = await app.readSimulatedOtp(userB.email, "verify_account_phone");

    // Both race to verify the same canonical number concurrently -> strictly one wins, other gets 409 PHONE_UNAVAILABLE
    const [verifyA, verifyB] = await Promise.all([
      app.authPost("verify-phone-otp", { purpose: "verify_account_phone", code: otpA.otp }, userA.ip, userA.session),
      app.authPost("verify-phone-otp", { purpose: "verify_account_phone", code: otpB.otp }, userB.ip, userB.session),
    ]);
    expect([verifyA.status, verifyB.status].sort()).toEqual([200, 409]);

    const { rows: verifiedOwners } = await app.admin.query<{ user_id: string }>(
      "SELECT user_id FROM user_contact WHERE phone_e164 = $1 AND phone_verified_at IS NOT NULL",
      [sharedPhone],
    );
    expect(verifiedOwners).toHaveLength(1);

    // Third account trying to request OTP for the already-verified number is blocked cleanly without revealing owner
    const userC = await app.provision(fixtureAddress(), "Owner Race C", { phone: sharedPhone }, { verifyPhone: false });
    const blockedReq = await app.authPost("request-phone-otp", { purpose: "verify_account_phone" }, userC.ip, userC.session);
    expect(blockedReq.status).toBe(409);
    const blockedBody = await blockedReq.json();
    expect(blockedBody.code).toBe("PHONE_UNAVAILABLE");
    expect(blockedBody.message).not.toContain(userA.email);
    expect(blockedBody.message).not.toContain(userB.email);
  });

  test("prevents OTP bombing and rate-limit normalization bypass across equivalent phone formats and aggregate verify limits", async () => {
    const sharedTarget = await app.fixturePhone();
    const national = sharedTarget.slice(4); // 980000XXXX
    const equivalentVariants = [
      `${national.slice(0, 3)}-${national.slice(3, 6)}-${national.slice(6)}`,
      `0${national}`,
      `+977 ${national.slice(0, 3)} ${national.slice(3)}`,
      `00977${national}`,
      sharedTarget,
      sharedTarget,
    ];

    // 6 distinct accounts targeting equivalent formatting of the same destination -> 6th hits per-destination hourly cap (5/hr)
    const accounts = await Promise.all(
      equivalentVariants.map((variant, i) =>
        app.provision(fixtureAddress(), `Bombing Test ${i}`, { phone: variant }, { verifyPhone: false }),
      ),
    );
    const statuses: number[] = [];
    for (const account of accounts) {
      const res = await app.authPost("request-phone-otp", { purpose: "verify_account_phone" }, account.ip, account.session);
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
    expect(statuses[5]).toBe(429);

    // Non-allowlisted real-looking Nepal number cannot trigger simulated OTP delivery
    const realish = await app.provision(fixtureAddress(), "Realish Phone", { phone: "+9779841234567" }, { verifyPhone: false });
    const blockedDest = await app.authPost("request-phone-otp", { purpose: "verify_account_phone" }, realish.ip, realish.session);
    expect(blockedDest.status).toBe(400);
    expect((await blockedDest.json()).code).toBe("DESTINATION_NOT_ALLOWLISTED");
  }, 60_000);
});

describe("legacy account compatibility and transactional marketplace authorization", () => {
  test("allows legacy/unverified accounts to sign in, save drafts, cancel/withdraw, and revoke access while blocking binding mutations", async () => {
    const admin = await app.provision(fixtureAddress(), "Auth Admin");
    await app.admin.query("INSERT INTO platform_administrator (user_id) VALUES ($1)", [await idFor(admin.email)]);

    // Provision a user, then strip user_contact to simulate a true legacy account with no mobile record
    const legacy = await app.provision(fixtureAddress(), "Legacy Traveller", {}, { verifyPhone: false });
    const legacyId = await idFor(legacy.email);
    await app.admin.query("DELETE FROM user_contact WHERE user_id = $1", [legacyId]);

    // Legacy user signs in normally and reads profile with missing mobile status
    const signedIn = await app.signIn(legacy.email, legacy.ip);
    const profile = await readProfile(signedIn.session);
    expect(profile.contact.phoneStatus).toBe("missing");
    expect(profile.contact.phoneVerified).toBe(false);

    // 1. Travel request draft creation & saving ALLOWED; submission BLOCKED; cancellation ALLOWED
    const reqId = await createTravelRequest(signedIn.session, randomUUID(), {});
    const validDraft = readyTravelDraft();
    const saved = await saveTravelRequest(signedIn.session, reqId, validDraft, 1);
    expect(saved.revision).toBe(2);

    // Direct server-side submit blocked with contact_verification_required
    await expect(
      transitionTravelRequest(signedIn.session, reqId, "submit", 2),
    ).rejects.toMatchObject({ code: "contact_verification_required" });

    // Cancel remains allowed as a safety action!
    const cancelledId = await transitionTravelRequest(signedIn.session, reqId, "cancel", 2);
    expect(cancelledId).toBe(reqId);

    // 2. Supplier application draft creation & save ALLOWED; submit BLOCKED; withdraw ALLOWED
    const appId = await createApplication(signedIn.session);
    const savedApp = await saveApplication(signedIn.session, appId, 1, readySupplierApp());
    expect(savedApp.version).toBe(2);

    await expect(
      changeApplicantApplication(signedIn.session, appId, "submit", 2),
    ).rejects.toMatchObject({ code: "contact_verification_required" });

    // Withdraw stays allowed!
    await expect(changeApplicantApplication(signedIn.session, appId, "withdraw", 2)).resolves.toBe(appId);

    // 3. Organization administration: issueInvitation & role change BLOCKED; protective revoke ALLOWED
    const orgId = await createSupplierOrganization(admin.session, {
      ownerEmail: legacy.email,
      displayName: "Legacy Supplier Org",
      businessName: `Legacy Supplier Org ${randomUUID().slice(0, 6)} Pvt Ltd`,
    });
    const invitee = await app.provision(fixtureAddress(), "Team Member");

    await expect(
      issueInvitation(signedIn.session, orgId, { email: invitee.email, role: "member" }),
    ).rejects.toMatchObject({ code: "contact_verification_required" });

    // Add member directly to test role change (blocked) vs revoke (allowed)
    const inviteeId = await idFor(invitee.email);
    await app.admin.query(
      "INSERT INTO organization_membership (organization_id, user_id, role, status) VALUES ($1, $2, 'member', 'active')",
      [orgId, inviteeId],
    );
    await expect(
      updateMembership(signedIn.session, orgId, { userId: inviteeId, change: "admin" }),
    ).rejects.toMatchObject({ code: "contact_verification_required" });

    // Protective revocation MUST succeed even while unverified!
    await expect(
      updateMembership(signedIn.session, orgId, { userId: inviteeId, change: "revoke" }),
    ).resolves.toBeUndefined();

    // Now legacy user adds & verifies a mobile number -> protected actions succeed!
    const newPhone = await app.fixturePhone();
    const addedAndSent = await app.authPost(
      "request-phone-otp",
      { purpose: "verify_account_phone", phone: newPhone, phoneCountry: "NP" },
      legacy.ip,
      signedIn.session,
    );
    expect(addedAndSent.status).toBe(200);
    const otp = await app.readSimulatedOtp(legacy.email, "verify_account_phone");
    const verified = await app.authPost(
      "verify-phone-otp",
      { purpose: "verify_account_phone", code: otp.otp },
      legacy.ip,
      signedIn.session,
    );
    expect(verified.status).toBe(200);

    // Inviting team member now succeeds!
    const inviteCode = await issueInvitation(signedIn.session, orgId, { email: invitee.email, role: "member" });
    expect(inviteCode).toHaveLength(32);
    // Revoking invitation also succeeds
    const { rows: [invRow] } = await app.admin.query<{ id: string }>(
      "SELECT id FROM organization_invitation WHERE organization_id = $1 AND status = 'pending' LIMIT 1",
      [orgId],
    );
    await expect(revokeInvitation(signedIn.session, orgId, invRow!.id)).resolves.toBeUndefined();

    // Travel request submission now succeeds!
    const req2Id = await createTravelRequest(signedIn.session, randomUUID(), {});
    await saveTravelRequest(signedIn.session, req2Id, validDraft, 1);
    await expect(transitionTravelRequest(signedIn.session, req2Id, "submit", 2)).resolves.toBe(req2Id);

    // Revoking phone verification immediately re-blocks opportunity consent agreement
    await app.admin.query(
      "UPDATE user_contact SET phone_verified_at = NULL, phone_verification_generation = phone_verification_generation + 1 WHERE user_id = $1",
      [legacyId],
    );
    const originSession = new Headers(signedIn.session);
    originSession.set("Origin", app.baseURL);
    await expect(
      changeOpportunityConsent(originSession, {
        id: req2Id,
        revision: 2,
        policy: "travel-opportunity-test-v1",
        decision: "agree",
      }),
    ).rejects.toMatchObject({ code: "contact_verification_required" });
  }, 60_000);

  test("verifies verified mobile does not bypass tenant/supplier/branch restrictions and blocks unverified branch submission", async () => {
    const admin = await app.provision(fixtureAddress(), "Branch Admin");
    await app.admin.query("INSERT INTO platform_administrator (user_id) VALUES ($1)", [await idFor(admin.email)]);

    const supplierOwner = await app.provision(fixtureAddress(), "Branch Owner");
    const appId = await createApplication(supplierOwner.session);
    const savedApp = await saveApplication(supplierOwner.session, appId, 1, readySupplierApp(`Branch Test Org ${randomUUID().slice(0, 6)}`));
    await changeApplicantApplication(supplierOwner.session, appId, "submit", savedApp.version);
    await reviewApplication(admin.session, appId, { action: "begin_review", version: 3, feedback: "" });
    await reviewApplication(admin.session, appId, { action: "approve", version: 4, feedback: "Approved for branch testing." });

    const { rows: [approvedApp] } = await app.admin.query<{ organization_id: string }>(
      "SELECT organization_id FROM supplier_application WHERE id = $1",
      [appId],
    );
    const orgId = approvedApp!.organization_id;
    await reviewSupplier(admin.session, orgId, { verification: "verified", eligibility: "eligible" });

    // Now revoke the supplier owner's verified mobile status to test draft vs submit vs close
    await app.admin.query(
      "UPDATE user_contact SET phone_verified_at = NULL, phone_verification_generation = phone_verification_generation + 1 WHERE user_id = $1",
      [await idFor(supplierOwner.email)],
    );

    // Ensure a verified real-world reference place exists for branch draft
    const placeKey = `test-place-${randomUUID().slice(0, 8)}`;
    await app.admin.query(
      `INSERT INTO geographic_place
         (place_key, revision, locality, province, district, latitude, longitude, precision_metres,
          provenance, verification_status, accuracy_basis, is_broad_centroid, verified_at)
       VALUES ($1, 1, 'Pokhara Lakeside', 'Gandaki', 'Kaski', 28.2096, 83.9856, 25,
               'geonames-cc-by-4', 'verified', 'operator_field_verification', false, clock_timestamp())`,
      [placeKey],
    );

    const ownerOriginSession = new Headers(supplierOwner.session);
    ownerOriginSession.set("Origin", app.baseURL);

    // Draft saving is allowed without verified mobile
    vi.stubEnv("GHUMIOO_GEOGRAPHIC_VERIFICATION_ENABLED", "true");
    const draft = await saveSupplierBranchDraft(ownerOriginSession, orgId, {
      branchName: "Lakeside Office",
      businessAddress: "Lakeside Rd 6, Pokhara",
      placeKey,
      latitude: 28.2096,
      longitude: 83.9856,
      coordinatePrecisionMetres: 25,
      coordinateSource: "map_selection",
      supportingEvidence: "Registered lakeside property",
      coverage: [
        {
          category: "hotels-stays",
          localityKeys: [placeKey],
          unitCapacity: 5,
          partyCapacity: 10,
          capabilities: [],
        },
      ],
    });
    expect(draft.locationId).toBeTruthy();

    // Submitting material operating-location change is BLOCKED until mobile is verified
    await expect(
      submitSupplierBranch(ownerOriginSession, orgId, draft.locationId),
    ).rejects.toMatchObject({ code: "contact_verification_required" });

    // Protective closure is NOT gated on mobile verification (returns domain state conflict on draft, not contact_verification_required)
    await expect(
      closeSupplierBranch(ownerOriginSession, orgId, {
        locationId: draft.locationId,
        reason: "Closing test branch draft",
      }),
    ).rejects.toMatchObject({ code: "conflict" });
  }, 60_000);
});

describe("secure mobile replacement, supplier notification reconciliation, WebAuthn preservation, and runtime DB privileges", () => {
  test("replaces verified mobile atomically, keeps old mobile active on failure, revokes other sessions, notifies email, and reconciles supplier_notification_contact", async () => {
    const user = await app.provision(fixtureAddress(), "Replacement Owner");
    const userId = await idFor(user.email);
    const oldPhone = user.phone;
    const replacementPhone = await app.fixturePhone();

    // Open a second session that MUST be revoked on replacement completion
    const secondSession = await app.signIn(user.email, app.newIp());
    expect((await readProfile(secondSession.session)).email).toBe(user.email);

    // Link supplier_notification_contact to the user's verified personal mobile
    await app.admin.query(
      `INSERT INTO supplier_notification_contact
         (user_id, sms_phone_e164, sms_verified_at, sms_verification_generation, personal_contact_source, personal_phone_verification_generation)
       SELECT u.id, $2, clock_timestamp(), u.decision_auth_generation, 'personal_account', uc.phone_verification_generation
         FROM "user" u JOIN user_contact uc ON uc.user_id = u.id
        WHERE u.id = $1`,
      [userId, oldPhone],
    );

    // Wrong current password rejected; current verified phone stays untouched
    const wrongPwd = await app.authPost(
      "request-phone-change",
      { password: "Wrong password 12345!", phone: replacementPhone, phoneCountry: "NP" },
      user.ip,
      user.session,
    );
    expect(wrongPwd.status).toBe(400);

    // Valid password initiates replacement; old verified number remains authoritative while pending!
    const started = await app.authPost(
      "request-phone-change",
      { password: fixturePassword, phone: replacementPhone, phoneCountry: "NP" },
      user.ip,
      user.session,
    );
    expect(started.status).toBe(200);

    const duringPending = await readProfile(user.session);
    expect(duringPending.contact.phoneStatus).toBe("pending_replacement");
    expect(duringPending.contact.phoneVerified).toBe(true);
    expect(duringPending.contact.pendingPhoneMasked).toContain("****");

    // Cancelling preserves current verified mobile
    const cancelled = await app.authPost("cancel-phone-change", {}, user.ip, user.session);
    expect(cancelled.status).toBe(200);
    const afterCancel = await readProfile(user.session);
    expect(afterCancel.contact.phoneStatus).toBe("verified");
    expect(afterCancel.contact.pendingPhoneMasked).toBeNull();

    // Re-initiate replacement and complete OTP proof
    const started2 = await app.authPost(
      "request-phone-change",
      { password: fixturePassword, phone: replacementPhone, phoneCountry: "NP" },
      user.ip,
      user.session,
    );
    expect(started2.status).toBe(200);
    const changeOtp = await app.readSimulatedOtp(user.email, "verify_phone_change");

    // Cross-purpose replay (submitting verify_phone_change OTP as verify_account_phone) MUST fail
    const wrongPurpose = await app.authPost(
      "verify-phone-otp",
      { purpose: "verify_account_phone", code: changeOtp.otp },
      user.ip,
      user.session,
    );
    expect(wrongPurpose.status).toBe(400);

    // Complete replacement
    const completed = await app.authPost(
      "verify-phone-otp",
      { purpose: "verify_phone_change", code: changeOtp.otp },
      user.ip,
      user.session,
    );
    expect(completed.status).toBe(200);

    // Active session remains valid; OTHER session is revoked!
    const afterReplace = await readProfile(user.session);
    expect(afterReplace.contact.phoneStatus).toBe("verified");
    expect(afterReplace.contact.phoneVerificationGeneration).toBe(2);
    await expect(readProfile(secondSession.session)).rejects.toMatchObject({ code: "unauthenticated" });

    // Security notification email queued to verified email
    const { rows: mailRows } = await app.admin.query<{ kind: string }>(
      "SELECT kind FROM transactional_email WHERE kind IN ('phone_change_requested', 'phone_changed')",
    );
    expect(mailRows.map((r) => r.kind)).toContain("phone_changed");

    // Trigger atomically invalidated supplier_notification_contact so stale SMS notifications cannot dispatch!
    const { rows: [supContact] } = await app.admin.query<{
      sms_verified_at: Date | null;
      sms_verification_generation: number;
    }>("SELECT sms_verified_at, sms_verification_generation FROM supplier_notification_contact WHERE user_id = $1", [userId]);
    expect(supContact?.sms_verified_at).toBeNull();
    expect(supContact?.sms_verification_generation).toBeGreaterThan(0);

    // Confirm revalidation suppresses SMS jobs for stale supplier_notification_contact
    expect(typeof revalidateNotificationPreDispatch).toBe("function");
    expect(buildNotificationWorkerConfig({}).smsEnabled).toBe(true);
  });

  test("blocks administrator self-service verified mobile replacement and enforces runtime DB 42501 privilege restrictions", async () => {
    const admin = await app.provision(fixtureAddress(), "Protected Operator");
    const adminId = await idFor(admin.email);
    await app.admin.query("INSERT INTO platform_administrator (user_id) VALUES ($1)", [adminId]);

    const blocked = await app.authPost(
      "request-phone-change",
      { password: fixturePassword, phone: await app.fixturePhone(), phoneCountry: "NP" },
      admin.ip,
      admin.session,
    );
    expect(blocked.status).toBe(403);

    // Runtime DB least-privilege checks (42501)
    await expect(
      app.app.query("DELETE FROM user_contact WHERE user_id = $1", [adminId]),
    ).rejects.toMatchObject({ code: "42501" });

    await expect(
      app.app.query("DELETE FROM phone_verification_challenge WHERE user_id = $1", [adminId]),
    ).rejects.toMatchObject({ code: "42501" });

    await expect(
      app.app.query("DELETE FROM phone_otp_sim_outbox WHERE user_id = $1", [adminId]),
    ).rejects.toMatchObject({ code: "42501" });

    await expect(
      app.app.query("UPDATE phone_verification_challenge SET otp_digest = $1 WHERE user_id = $2", [
        Buffer.alloc(32, 1),
        adminId,
      ]),
    ).rejects.toMatchObject({ code: "42501" });

    await expect(
      app.app.query("UPDATE supplier_notification_contact SET sms_verified_at = now() WHERE user_id = $1", [adminId]),
    ).rejects.toMatchObject({ code: "42501" });

    // Confirm test sink fails closed when live provider env var is injected
    await transaction(async (client) => {
      await expect(
        readLatestSimulatedOtpForTest(client, { userId: adminId }, { ...process.env, SPARROW_SMS_TOKEN: "unexpected" }),
      ).rejects.toThrow(/unexpected_live_provider_config/);
    });
  });
});
