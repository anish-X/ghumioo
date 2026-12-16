import "server-only";
import { z } from "zod";
import { domesticNepalMobile, matchesMobileOtpMessage, mobileOtpTemplate, renderMobileOtp } from "./template";

const sendEndpoint = "https://api.sparrowsms.com/v2/sms/";
const creditEndpoint = "https://api.sparrowsms.com/v2/credit/";
const mockToken = "local-sparrow-mock";
const timeoutMs = 3000;
const maxResponseBytes = 4096;

type SparrowRequest = Readonly<{
  url: string;
  method: "POST";
  redirect: "error";
  timeoutMs: number;
  maxResponseBytes: number;
  body: URLSearchParams | FormData;
}>;

export function buildSparrowOtpMockRequest(
  e164: string, otp: string, template: { id: string; version: number }, maxSegments: number, sender = "Demo",
): SparrowRequest {
  const to = domesticNepalMobile(e164);
  if (!to || sender !== "Demo") throw new Error("Invalid Sparrow mock destination or sender.");
  return {
    url: sendEndpoint, method: "POST", redirect: "error", timeoutMs, maxResponseBytes,
    body: new URLSearchParams({ token: mockToken, from: sender, to, text: renderMobileOtp(otp, template, maxSegments) }),
  };
}

export function buildSparrowBalanceMockRequest(): SparrowRequest {
  // Models the published curl form example. Confirm HTTPS POST and its encoding before a real call.
  const body = new FormData();
  body.set("token", mockToken);
  return { url: creditEndpoint, method: "POST", redirect: "error", timeoutMs, maxResponseBytes, body };
}

export type SparrowMockExchange =
  | { kind: "http"; status: number; body: string; elapsedMs?: number }
  | { kind: "timeout" | "connection_lost" };

const failureCodes = {
  1000: "explicit_rejection", 1001: "ip_restricted", 1002: "authentication",
  1003: "account_unavailable", 1004: "account_unavailable",
  1005: "account_unavailable", 1006: "account_unavailable",
  1007: "invalid_destination", 1008: "invalid_sender", 1010: "explicit_rejection",
  1011: "invalid_destination", 1012: "insufficient_credits", 1013: "insufficient_credits",
} as const;

type Rejection = typeof failureCodes[keyof typeof failureCodes];
type Ambiguous = "timeout" | "connection_lost" | "unrecognized_response" | "throttled";
export type SparrowMockResult =
  | { status: "accepted"; code: "queued" }
  | { status: "rejected"; code: Rejection }
  | { status: "ambiguous"; code: Ambiguous };

type LiveSparrowResult = SparrowMockResult | { status: "unavailable"; code: "disabled" | "configuration" | "invalid_message" };

const errorResponse = z.strictObject({ response_code: z.number().int(), response: z.string().min(1).max(512) });
const sendResponse = z.strictObject({
  count: z.literal(1), response_code: z.literal(200),
  response: z.string().regex(/^1 (?:mesages|messages|message) (?:has|have) been queued for delivery\.?$/),
});
// An error classification needs only a documented code. Ignore optional rejection metadata.
const creditErrorCode = z.object({ response_code: z.union([
  z.literal(1001), z.literal(1002), z.literal(1003), z.literal(1004),
  z.literal(1005), z.literal(1006), z.literal(1012),
]) });
const credits = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const creditResponse = z.strictObject({
  credits_available: credits, credits_consumed: credits, response_code: z.literal(200),
});

function decode(exchange: SparrowMockExchange) {
  if (exchange.kind !== "http") return { ok: false, code: exchange.kind } as const;
  if ((exchange.elapsedMs ?? 0) >= timeoutMs) return { ok: false, code: "timeout" } as const;
  if (exchange.status === 429) return { ok: false, code: "throttled" } as const;
  if (![200, 403].includes(exchange.status) || Buffer.byteLength(exchange.body) > maxResponseBytes) {
    return { ok: false, code: "unrecognized_response" } as const;
  }
  let body: unknown;
  try {
    body = JSON.parse(exchange.body);
  } catch {
    return { ok: false, code: "unrecognized_response" } as const;
  }
  return { ok: true, status: exchange.status, body } as const;
}

function rejection(body: unknown): Rejection | undefined {
  const parsed = errorResponse.safeParse(body);
  return parsed.success ? failureCodes[parsed.data.response_code as keyof typeof failureCodes] : undefined;
}

function checkMockRequest(request: SparrowRequest, endpoint: string, fields: number) {
  const validForm = [...request.body.keys()].length === fields &&
    request.body.getAll("token").length === 1 && request.body.get("token") === mockToken;
  if (request.url !== endpoint || request.method !== "POST" || request.redirect !== "error" ||
      request.timeoutMs !== timeoutMs || request.maxResponseBytes !== maxResponseBytes || !validForm) {
    throw new Error("Invalid Sparrow mock-only request.");
  }
}

export function dispatchSparrowMock(request: SparrowRequest, fixture: SparrowMockExchange = {
  kind: "http", status: 200, body: '{"count":1,"response_code":200,"response":"1 mesages has been queued for delivery"}',
}): SparrowMockResult {
  checkMockRequest(request, sendEndpoint, 4);
  if (!(request.body instanceof URLSearchParams)) throw new Error("Invalid Sparrow mock-only request.");
  const to = request.body.get("to");
  const text = request.body.get("text");
  if (request.body.get("from") !== "Demo" ||
      !to || !domesticNepalMobile("+977" + to) || !text ||
      !matchesMobileOtpMessage(text)) {
    throw new Error("Invalid Sparrow mock-only request.");
  }
  return classifySparrowSend(fixture);
}

function classifySparrowSend(exchange: SparrowMockExchange): SparrowMockResult {
  const result = decode(exchange);
  if (!result.ok) return { status: "ambiguous", code: result.code };
  if (result.status === 200 && sendResponse.safeParse(result.body).success) return { status: "accepted", code: "queued" };
  const code = result.status === 403 ? rejection(result.body) : undefined;
  return code ? { status: "rejected", code } : { status: "ambiguous", code: "unrecognized_response" };
}

async function readBoundedResponse(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > maxResponseBytes) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

// Transport only. A live worker must claim, admit and fence a single approved OTP before calling it.
export async function sendSparrowOtp(
  e164: string, otp: string, env: Readonly<Record<string, string | undefined>> = process.env, request = fetch,
): Promise<LiveSparrowResult> {
  if (env.GHUMIOO_LIVE_OTP_DELIVERY !== "true") return { status: "unavailable", code: "disabled" };
  const token = env.SPARROW_SMS_TOKEN;
  const sender = env.GHUMIOO_SPARROW_OTP_SENDER;
  if (!token || token.trim() !== token || !/^[\x21-\x7e]{1,512}$/.test(token) || token === mockToken || !sender || /^demo$/i.test(sender) ||
      !/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,31}$/.test(sender) || sender.trim() !== sender) {
    return { status: "unavailable", code: "configuration" };
  }
  const to = domesticNepalMobile(e164);
  if (!to || otp.length !== 6 || !/^[0-9]{6}$/.test(otp)) return { status: "unavailable", code: "invalid_message" };
  const text = renderMobileOtp(otp, mobileOtpTemplate, mobileOtpTemplate.segmentBudget);
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const response = await request(sendEndpoint, {
      method: "POST", redirect: "error", cache: "no-store", signal,
      body: new URLSearchParams({ token, from: sender, to, text }),
    });
    if (response.status === 429) {
      await response.body?.cancel();
      return { status: "ambiguous", code: "throttled" };
    }
    const body = await readBoundedResponse(response);
    return body === null ? { status: "ambiguous", code: "unrecognized_response" }
      : classifySparrowSend({ kind: "http", status: response.status, body });
  } catch (error) {
    const timedOut = signal.aborted || (error instanceof DOMException && error.name === "TimeoutError");
    return { status: "ambiguous", code: timedOut ? "timeout" : "connection_lost" };
  }
}

export function readSparrowBalanceMock(request: SparrowRequest, fixture: SparrowMockExchange) {
  checkMockRequest(request, creditEndpoint, 1);
  if (!(request.body instanceof FormData)) throw new Error("Invalid Sparrow mock balance request.");
  const result = decode(fixture);
  if (!result.ok) return { status: "unavailable", code: result.code } as const;
  if (result.status === 403) {
    const error = creditErrorCode.safeParse(result.body);
    return { status: "unavailable", code: error.success ? failureCodes[error.data.response_code] : "unrecognized_response" } as const;
  }
  const balance = creditResponse.safeParse(result.body);
  if (!balance.success) return { status: "unavailable", code: "unrecognized_response" } as const;
  return { status: "available", available: balance.data.credits_available, consumed: balance.data.credits_consumed } as const;
}
