import { randomUUID } from "node:crypto";
import { isIP, SocketAddress } from "node:net";
import { cookies } from "next/headers";
import { z } from "zod";
import { authentication } from "@/server/auth/provider";
import { FoundationError } from "@/server/auth/authorization";
import { allowAuthAttempt } from "@/server/auth/limiter";
import { challengeToken, currentPassword, displayName, normalizedEmail } from "@/server/auth/inputs";
import { completeEmailChange, completeRegistration, completeReset, startEmailChange, startRegistration, startReset } from "@/server/auth/lifecycle";
import { PasswordPolicyError } from "@/server/auth/password";
import { readRegistrationReceipt, registrationCookieName, writeRegistrationReceipt } from "@/server/auth/registration-receipt";
import { authLink, safeReturnPath, verificationCallback } from "@/server/auth/return-path";
import { database } from "@/server/database/connection";
import { foundationConfig } from "@/server/database/environment";
import { operatorEnvironment } from "@/server/auth/operator-environment";
import { executeOperatorCommand, operatorCommandInput } from "@/server/auth/operator-commands";

const paths = new Set([
  "sign-up/email", "sign-in/email", "sign-out", "revoke-other-sessions", "send-verification-email", "complete-registration",
  "request-password-reset", "reset-password", "request-email-change", "complete-email-change",
  "operator",
]);
const registrationPaths = new Set(["sign-up/email", "send-verification-email", "complete-registration"]);
const emailInput = z.object({ email: normalizedEmail, next: z.string().max(2048).optional() });
const signup = emailInput.extend({ name: displayName });
const login = emailInput.pick({ email: true }).extend({ password: currentPassword });
const complete = z.object({ token: challengeToken, newPassword: currentPassword });

const privateHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

function json(status: number, code?: string, destination?: string) {
  return Response.json(code ? { code } : destination ? { status: true, destination } : { status: true }, {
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
    if (!settings.registrationEnabled && registrationPaths.has(path)) return json(403, "REGISTRATION_CLOSED");
    const headers = new Headers(request.headers);
    const ip = settings.AUTH_TRUSTED_IP_HEADER ? headers.get(settings.AUTH_TRUSTED_IP_HEADER) ?? "" : "127.0.0.1";
    if (!isIP(ip)) return json(403, "INGRESS");
    const address = SocketAddress.parse(isIP(ip) === 6 ? `[${ip}]:0` : `${ip}:0`)?.address ?? ip;
    headers.set("x-ghumioo-loopback", "127.0.0.1");
    if (path === "sign-out" || path === "revoke-other-sessions") return await providerRequest(path, headers);

    if (path === "operator") {
      const command = operatorCommandInput.parse(await readInput(request, 32_768));
      const result = await executeOperatorCommand(headers, command);
      if ("code" in result) {
        const status = result.code === "RATE_LIMITED" ? 429 : result.code === "FORBIDDEN" ? 403
          : result.code === "CHALLENGE_UNAVAILABLE" ? 409 : 400;
        return json(status, result.code);
      }
      return Response.json(result, { headers: privateHeaders });
    }
    const input: unknown = await readInput(request);
    if (path === "sign-in/email") {
      const fields = login.parse(input);
      if (!await allowAuthAttempt(path, "ip", address, 10, 60)
        || !await allowAuthAttempt(path, "destination", fields.email, 10, 60)) return json(429, "RATE_LIMITED");
      return await providerRequest(path, headers, fields);
    }
    if (path === "sign-up/email" || path === "send-verification-email") {
      const fields = (path === "sign-up/email" ? signup : emailInput.extend({ name: displayName.optional() })).parse(input);
      if (!await allowAuthAttempt("register", "ip", address, 16, 60)) return json(429, "RATE_LIMITED");
      const jar = await cookies();
      const previous = readRegistrationReceipt(jar.get(registrationCookieName())?.value);
      const next = safeReturnPath(fields.next ?? previous?.next);
      const receipt = await startRegistration(fields.email, fields.name ?? previous?.name, next, previous);
      const response = json(200, undefined, authLink("/verify-email", next));
      writeRegistrationReceipt(response.headers, { ...receipt, id: receipt.id ?? randomUUID() });
      return response;
    }
    if (path === "request-password-reset") {
      const fields = emailInput.parse(input);
      if (!await allowAuthAttempt(path, "ip", address, 6, 60)) return json(429, "RATE_LIMITED");
      await startReset(fields.email, safeReturnPath(fields.next));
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
    if (error instanceof PasswordPolicyError) return json(error.code === "WEAK_PASSWORD" ? 400 : 503, error.code);
    if (error instanceof FoundationError) return json(
      error.code === "unauthenticated" ? 401 : error.code === "forbidden" ? 403 : 400,
      path === "operator" ? "SIGN_IN_REQUIRED" : path === "request-email-change" ? "EMAIL_CHANGE_UNAVAILABLE" : "LINK_UNAVAILABLE",
    );
    console.error("Marketplace authentication request failed.", { path });
    return json(503, "UNAVAILABLE");
  }
}
