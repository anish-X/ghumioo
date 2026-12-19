import { randomUUID } from "node:crypto";
import { isIP, SocketAddress } from "node:net";
import { cookies } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import { parseMobileNumber } from "@/features/accounts/phone";
import { authentication } from "@/server/auth/provider";
import { FoundationError } from "@/server/auth/authorization";
import { allowAuthAttempt, authLimitReached } from "@/server/auth/limiter";
import {
  challengeToken,
  currentPassword,
  displayName,
  normalizedEmail,
  otpCodeInput,
  phoneCountryInput,
  phoneInput,
} from "@/server/auth/inputs";
import {
  completeEmailChange,
  completeRegistration,
  completeReset,
  startEmailChange,
  startRegistration,
  startReset,
  updatePendingRegistrationPhone,
} from "@/server/auth/lifecycle";
import { PasswordPolicyError } from "@/server/auth/password";
import {
  cancelPhoneChange,
  OtpRehearsalUnavailable,
  requestPhoneOtp,
  startPhoneChange,
  updateUnverifiedPhone,
  verifyPhoneOtp,
} from "@/server/auth/phone-verification";
import { readRegistrationReceipt, registrationCookieName, writeRegistrationReceipt } from "@/server/auth/registration-receipt";
import { authLink, safeReturnPath, verificationCallback } from "@/server/auth/return-path";
import { database } from "@/server/database/connection";
import { foundationConfig } from "@/server/database/environment";
import { operatorEnvironment } from "@/server/auth/operator-environment";
import { executeOperatorCommand, operatorCommandInput } from "@/server/auth/operator-commands";
import { executeOperatorTotpCommand, operatorTotpCommandInput } from "@/server/auth/operator-totp";
import { emailCanaryEnabled } from "@/server/email/staging-canary";
import { drainMail } from "@/server/email/outbox";

export const maxDuration = 30;

function dispatchAfterResponse(source: string) {
  after(async () => {
    try {
      await drainMail(source);
    } catch {
      console.error("Immediate email dispatch could not complete. The scheduled worker can retry.");
    }
  });
}

const paths = new Set([
  "sign-up/email",
  "sign-in/email",
  "sign-out",
  "revoke-other-sessions",
  "send-verification-email",
  "update-pending-phone",
  "complete-registration",
  "request-password-reset",
  "reset-password",
  "request-email-change",
  "complete-email-change",
  "update-unverified-phone",
  "request-phone-otp",
  "verify-phone-otp",
  "request-phone-change",
  "cancel-phone-change",
  "operator",
]);
const registrationPaths = new Set([
  "sign-up/email",
  "send-verification-email",
  "update-pending-phone",
  "complete-registration",
]);
const emailInput = z.object({ email: normalizedEmail, next: z.string().max(2048).optional() });
const signup = emailInput.extend({
  name: displayName,
  phone: phoneInput,
  phoneCountry: phoneCountryInput,
});
const resendInput = emailInput.extend({
  name: displayName.optional(),
  phone: phoneInput.optional(),
  phoneCountry: phoneCountryInput,
});
const phonePayload = z.object({
  phone: phoneInput,
  phoneCountry: phoneCountryInput,
});
const otpPurposeSchema = z.enum(["verify_account_phone", "verify_phone_change"]);
const requestOtpSchema = z.object({
  purpose: otpPurposeSchema.default("verify_account_phone"),
  phone: phoneInput.optional(),
  phoneCountry: phoneCountryInput,
});
const verifyOtpSchema = z.object({
  purpose: otpPurposeSchema.default("verify_account_phone"),
  code: otpCodeInput,
});
const requestPhoneChangeSchema = z.object({
  password: currentPassword,
  phone: phoneInput,
  phoneCountry: phoneCountryInput,
});
const login = emailInput.pick({ email: true }).extend({ password: currentPassword });
const complete = z.object({ token: challengeToken, newPassword: currentPassword });

const privateHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

function json(status: number, code?: string, destination?: string, extra?: Record<string, unknown>) {
  const payload = code
    ? { code, ...extra }
    : destination
      ? { status: true, destination, ...extra }
      : { status: true, ...extra };
  return Response.json(payload, {
    status,
    headers: privateHeaders,
  });
}

async function readInput(request: Request, maxBytes = 8192) {
  const reader = request.body?.getReader();
  if (!reader) return {};
  let bytes = 0;
  const decoder = new TextDecoder();
  let input = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) return JSON.parse(input + decoder.decode());
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel();
      throw new SyntaxError();
    }
    input += decoder.decode(value, { stream: true });
  }
}

async function providerRequest(path: string, headers: Headers, credentials?: z.infer<typeof login>) {
  const settings = foundationConfig()!;
  const auth = authentication()!;
  const url = new URL(`/api/auth/${path}`, settings.origin);
  headers.delete("Content-Length");
  const payload = credentials ?? {};
  const snapshot = async () => {
    const { rows: [credential] } = await database().query<{ password: string; user_id: string }>(
      `SELECT a.password, u.id AS user_id FROM "user" u JOIN account a ON a."userId" = u.id
         WHERE u.email = $1 AND a."providerId" = 'credential' AND u.status = 'active' AND u."emailVerified"`,
      [credentials?.email],
    );
    return credential;
  };
  const before = credentials ? await snapshot() : undefined;
  const response = await auth.handler(new Request(url, { method: "POST", headers, body: JSON.stringify(payload) }));
  if (!response.ok) return json(credentials ? 401 : response.status, credentials ? "INVALID_CREDENTIALS" : "REQUEST_FAILED");
  if (credentials) {
    const after = await snapshot();
    const { token } = await response.json() as { token?: string };
    // A password reset or email/status change can race the provider's password check.
    if (!before || before.password !== after?.password || before.user_id !== after?.user_id) {
      if (token) await database().query('DELETE FROM "session" WHERE token = $1', [token]);
      return json(401, "INVALID_CREDENTIALS");
    }
  }
  const result = json(200);
  for (const cookie of response.headers.getSetCookie()) result.headers.append("Set-Cookie", cookie);
  return result;
}

export async function GET(_request: Request, { params }: RouteContext<"/api/auth/[...all]">) {
  const path = (await params).all.join("/");
  // Legacy links were state-changing GETs. Recover by issuing a current link.
  const target = path === "verify-email" ? "/verify-email?expired=1"
    : /^reset-password\/[a-zA-Z0-9_-]{24}$/.test(path) ? "/forgot-password?expired=1" : null;
  return target ? new Response(null, { status: 303, headers: { ...privateHeaders, Location: target } }) : json(404, "NOT_FOUND");
}

export async function POST(request: Request, { params }: RouteContext<"/api/auth/[...all]">) {
  const path = (await params).all.join("/");
  if (!paths.has(path)) return json(404, "NOT_FOUND");
  try {
    const settings = foundationConfig();
    if (!settings) return json(503, "UNAVAILABLE");
    if (request.headers.get("origin") !== settings.origin.origin) return json(403, "ORIGIN");
    if ((!settings.local || settings.demo) && request.headers.get("host") !== settings.origin.host) return json(403, "ORIGIN");
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) return json(415, "CONTENT_TYPE");
    if (path === "operator" && (operatorEnvironment(settings)?.mode !== "webauthn" ||
      request.headers.get("host") !== settings.origin.host)) return json(404, "NOT_FOUND");
    if (registrationPaths.has(path) && (!settings.registrationEnabled || (settings.emailCanaryRequired &&
      (!settings.emailCanary || !settings.emailCanary.policy.allowVerify || !await emailCanaryEnabled(settings.emailCanary.policy))))) {
      return json(403, "REGISTRATION_CLOSED");
    }
    const headers = new Headers(request.headers);
    const ip = settings.AUTH_TRUSTED_IP_HEADER ? headers.get(settings.AUTH_TRUSTED_IP_HEADER) ?? "" : "127.0.0.1";
    if (!isIP(ip)) return json(403, "INGRESS");
    const address = SocketAddress.parse(isIP(ip) === 6 ? `[${ip}]:0` : `${ip}:0`)?.address ?? ip;
    headers.set("x-ghumioo-loopback", "127.0.0.1");
    if (path === "sign-out" || path === "revoke-other-sessions") return await providerRequest(path, headers);

    if (path === "operator") {
      const input: unknown = await readInput(request, 32_768);
      const totp = operatorTotpCommandInput.safeParse(input);
      const result = totp.success
        ? await executeOperatorTotpCommand(headers, totp.data, address)
        : await executeOperatorCommand(headers, operatorCommandInput.parse(input));
      if ("code" in result) {
        const status = result.code === "RATE_LIMITED" ? 429 : result.code === "FORBIDDEN" ? 403
          : result.code === "CHALLENGE_UNAVAILABLE" ? 409 : 400;
        return json(status, result.code);
      }
      if ("notification" in result && result.notification) {
        const { notification, ...body } = result;
        if (settings.productionMail) dispatchAfterResponse(notification);
        return Response.json(body, { headers: privateHeaders });
      }
      return Response.json(result, { headers: privateHeaders });
    }
    const input: unknown = await readInput(request);
    if (path === "sign-in/email") {
      const fields = login.parse(input);
      const sourceAndDestination = JSON.stringify([address, fields.email]);
      const retryWindow = 15 * 60;
      if (!await allowAuthAttempt(path, "ip", address, 10, 60)
        || !await allowAuthAttempt(path, "destination", fields.email, 10, 60)
        || await authLimitReached(path, "failed-pair", sourceAndDestination, 5, retryWindow)) return json(429, "RATE_LIMITED");
      const result = await providerRequest(path, headers, fields);
      if (result.status === 401) await allowAuthAttempt(path, "failed-pair", sourceAndDestination, 5, retryWindow);
      return result;
    }
    if (path === "sign-up/email" || path === "send-verification-email") {
      const fields = (path === "sign-up/email" ? signup : resendInput).parse(input);
      if (!await allowAuthAttempt("register", "ip", address, 16, 60)
        || (settings.productionMail && !await allowAuthAttempt("register-hour", "ip", address, 8, 3600))
        || (settings.vercel && !await allowAuthAttempt("register", "global", "all", 120, 60))) return json(429, "RATE_LIMITED");
      let parsedPhone = undefined;
      if (fields.phone !== undefined) {
        const result = parseMobileNumber(fields.phone, fields.phoneCountry);
        if (!result.ok) return json(400, "INVALID_PHONE", undefined, { message: result.message });
        parsedPhone = result.value;
      }
      const jar = await cookies();
      const previous = readRegistrationReceipt(jar.get(registrationCookieName())?.value);
      const next = safeReturnPath(fields.next ?? previous?.next);
      const receipt = await startRegistration(fields.email, fields.name ?? previous?.name, parsedPhone, next, previous);
      const response = json(200, undefined, authLink("/verify-email", next));
      writeRegistrationReceipt(response.headers, { ...receipt, id: receipt.id ?? randomUUID() });
      if (settings.productionMail && receipt.id && receipt.id !== previous?.id) dispatchAfterResponse(receipt.id);
      return response;
    }
    if (path === "update-pending-phone") {
      const fields = phonePayload.parse(input);
      if (!await allowAuthAttempt("register", "ip", address, 16, 60)) return json(429, "RATE_LIMITED");
      const parsed = parseMobileNumber(fields.phone, fields.phoneCountry);
      if (!parsed.ok) return json(400, "INVALID_PHONE", undefined, { message: parsed.message });
      const jar = await cookies();
      const previous = readRegistrationReceipt(jar.get(registrationCookieName())?.value);
      const updated = await updatePendingRegistrationPhone(previous, parsed.value);
      const response = json(200, undefined, undefined, { phoneMasked: updated.phoneMasked });
      writeRegistrationReceipt(response.headers, updated);
      return response;
    }
    if (path === "request-password-reset") {
      const fields = emailInput.parse(input);
      if (!await allowAuthAttempt(path, "ip", address, 6, 60) ||
        (settings.productionMail && !await allowAuthAttempt("reset-hour", "ip", address, 8, 3600))) return json(429, "RATE_LIMITED");
      const source = await startReset(fields.email, safeReturnPath(fields.next));
      if (settings.productionMail && source) dispatchAfterResponse(source);
      return json(200);
    }
    if (path === "update-unverified-phone") {
      const fields = phonePayload.parse(input);
      if (!await allowAuthAttempt(path, "ip", address, 20, 60)) return json(429, "RATE_LIMITED");
      const parsed = parseMobileNumber(fields.phone, fields.phoneCountry);
      if (!parsed.ok) return json(400, "INVALID_PHONE", undefined, { message: parsed.message });
      const updated = await updateUnverifiedPhone(headers, parsed.value);
      return json(200, undefined, undefined, updated);
    }
    if (path === "request-phone-otp") {
      const fields = requestOtpSchema.parse(input);
      let parsedPhone = undefined;
      if (fields.phone !== undefined) {
        const parsed = parseMobileNumber(fields.phone, fields.phoneCountry);
        if (!parsed.ok) return json(400, "INVALID_PHONE", undefined, { message: parsed.message });
        parsedPhone = parsed.value;
      }
      const outcome = await requestPhoneOtp(headers, { purpose: fields.purpose, phone: parsedPhone }, address);
      if (!outcome.ok) {
        return json(outcome.status, outcome.code, undefined, {
          message: outcome.message,
          ...(outcome.retryAfterSeconds !== undefined ? { retryAfterSeconds: outcome.retryAfterSeconds } : {}),
        });
      }
      return json(200, undefined, undefined, {
        challengeId: outcome.challengeId,
        purpose: outcome.purpose,
        maskedPhone: outcome.maskedPhone,
        expiresAt: outcome.expiresAt,
        resendAvailableAt: outcome.resendAvailableAt,
        attemptsRemaining: outcome.attemptsRemaining,
        maxAttempts: outcome.maxAttempts,
      });
    }
    if (path === "verify-phone-otp") {
      const fields = verifyOtpSchema.parse(input);
      const outcome = await verifyPhoneOtp(headers, { purpose: fields.purpose, code: fields.code }, address);
      if (!outcome.ok) {
        return json(outcome.status, outcome.code, undefined, {
          message: outcome.message,
          ...(outcome.attemptsRemaining !== undefined ? { attemptsRemaining: outcome.attemptsRemaining } : {}),
        });
      }
      return json(200, undefined, undefined, {
        purpose: outcome.purpose,
        maskedPhone: outcome.maskedPhone,
        verifiedAt: outcome.verifiedAt,
      });
    }
    if (path === "request-phone-change") {
      const fields = requestPhoneChangeSchema.parse(input);
      if (!await allowAuthAttempt(path, "ip", address, 12, 60)) return json(429, "RATE_LIMITED");
      const parsed = parseMobileNumber(fields.phone, fields.phoneCountry);
      if (!parsed.ok) return json(400, "INVALID_PHONE", undefined, { message: parsed.message });
      const outcome = await startPhoneChange(headers, { password: fields.password, phone: parsed.value }, address);
      if (!outcome.ok) {
        return json(outcome.status, outcome.code, undefined, {
          message: outcome.message,
          ...(outcome.retryAfterSeconds !== undefined ? { retryAfterSeconds: outcome.retryAfterSeconds } : {}),
        });
      }
      return json(200, undefined, undefined, {
        challengeId: outcome.challengeId,
        purpose: outcome.purpose,
        maskedPhone: outcome.maskedPhone,
        expiresAt: outcome.expiresAt,
        resendAvailableAt: outcome.resendAvailableAt,
        attemptsRemaining: outcome.attemptsRemaining,
        maxAttempts: outcome.maxAttempts,
      });
    }
    if (path === "cancel-phone-change") {
      if (!await allowAuthAttempt(path, "ip", address, 20, 60)) return json(429, "RATE_LIMITED");
      await cancelPhoneChange(headers);
      return json(200);
    }
    if (!await allowAuthAttempt(path, "ip", address, 12, 60)) return json(429, "RATE_LIMITED");
    switch (path) {
      case "complete-registration": {
        const fields = complete.extend({ name: displayName }).parse(input);
        if (!await allowAuthAttempt(path, "token", fields.token, 6, 60)) return json(429, "RATE_LIMITED");
        const next = await completeRegistration(fields.token, fields.name, fields.newPassword);
        const response = json(200, undefined, verificationCallback(next));
        writeRegistrationReceipt(response.headers);
        return response;
      }
      case "reset-password": {
        const fields = complete.parse(input);
        if (!await allowAuthAttempt(path, "token", fields.token, 6, 60)) return json(429, "RATE_LIMITED");
        const next = await completeReset(fields.token, fields.newPassword);
        return json(200, undefined, `/login?${new URLSearchParams({ reset: "1", next })}`);
      }
      case "request-email-change": {
        const fields = login.parse(input);
        const auth = authentication();
        const session = await auth?.api.getSession({ headers, query: { disableCookieCache: true, disableRefresh: true } });
        if (!session) return json(401, "SIGN_IN_REQUIRED");
        if (!await allowAuthAttempt(path, "account", session.user.id, 5, 900)
          || !await allowAuthAttempt(path, "destination", fields.email, 3, 3600)) return json(429, "RATE_LIMITED");
        await startEmailChange(headers, fields.email, fields.password);
        return json(200);
      }
      case "complete-email-change": {
        const { token } = z.object({ token: challengeToken }).parse(input);
        await completeEmailChange(token);
        return json(200, undefined, "/login?changed=1");
      }
      default:
        return json(404, "NOT_FOUND");
    }
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof z.ZodError) return json(400, "INVALID_INPUT");
    if (error instanceof OtpRehearsalUnavailable) return json(503, "OTP_DELIVERY_DISABLED");
    if (error instanceof PasswordPolicyError) return json(error.code === "WEAK_PASSWORD" ? 400 : 503, error.code);
    if (error instanceof FoundationError && error.code === "forbidden" && registrationPaths.has(path)) {
      return json(403, "REGISTRATION_CLOSED", undefined, {
        message: "Account registration is currently unavailable for this request.",
      });
    }
    if (error instanceof FoundationError) return json(
      error.code === "unauthenticated" ? 401 : error.code === "forbidden" ? 403 : error.code === "conflict" ? 409 : 400,
      path === "operator"
        ? "SIGN_IN_REQUIRED"
        : path === "request-email-change"
          ? "EMAIL_CHANGE_UNAVAILABLE"
          : path === "request-phone-change"
            ? "PHONE_CHANGE_UNAVAILABLE"
            : path === "sign-up/email" || path === "send-verification-email" || path === "update-pending-phone"
              ? "INVALID_PHONE"
              : path === "update-unverified-phone"
                ? "PHONE_UPDATE_UNAVAILABLE"
                : "LINK_UNAVAILABLE",
      undefined,
      path === "request-phone-change" || path === "update-unverified-phone" || path === "update-pending-phone"
        ? { message: error.message }
        : undefined,
    );
    console.error("Marketplace authentication request failed.", { path });
    return json(503, "UNAVAILABLE");
  }
}
