import "server-only";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { domesticNepalMobile, renderMobileOtp } from "./template";

export { mobileOtpTemplate as aakashOtpTemplate } from "./template";

const endpoint = "https://sms.aakashsms.com/sms/v3/send";
const formContentType = "application/x-www-form-urlencoded";
const modelToken = "local-mock-unused";

type AakashMockRequest = Readonly<{ url: string; method: string; contentType: string; body: string }>;

export function buildAakashOtpRequest(
  e164: string, otp: string, template: { id: string; version: number }, maxSegments: number,
): AakashMockRequest {
  const to = domesticNepalMobile(e164);
  if (!to) throw new Error("Invalid local OTP destination.");
  return {
    url: endpoint,
    method: "POST",
    contentType: formContentType,
    body: new URLSearchParams({ auth_token: modelToken, to, text: renderMobileOtp(otp, template, maxSegments) }).toString(),
  };
}

const messageId = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const receipt = z.strictObject({
  error: z.literal(false),
  message: z.string().min(1).max(512),
  data: z.strictObject({
    valid: z.array(z.strictObject({
      id: messageId,
      mobile: z.string().max(14),
      text: z.string().max(160),
      credit: z.literal(1),
      network: z.enum(["ntc", "ncell"]),
      status: z.literal("queued"),
    })).max(1),
    invalid: z.array(z.strictObject({
      mobile: z.string().max(14),
      text: z.string().max(160),
      credit: z.literal(0),
      network: z.literal("N/A"),
      status: z.literal("aborted"),
    })).max(1),
  }),
});
const providerError = z.strictObject({
  error: z.literal(true),
  message: z.string().min(1).max(512),
  data: z.tuple([]),
});

export type AakashMockExchange =
  | { kind: "http"; status: number; body: unknown }
  | { kind: "timeout" | "connection_lost" };
export type AakashMockResult =
  | { status: "accepted"; code: "queued"; messageId: string; reportedCredits: 1; network: "ntc" | "ncell" }
  | { status: "rejected"; code: "authentication" | "insufficient_credits" | "invalid_destination" | "explicit_rejection" }
  | { status: "ambiguous"; code: "timeout" | "connection_lost" | "unrecognized_response" };

function matchesRecipient(mobile: string, domestic: string) {
  const local = mobile.replace(/^\+?977(?=.{10}$)/, "");
  if (local === domestic) return true;
  const masked = /^([0-9]{3,9})(\*+)$/.exec(local);
  return Boolean(masked && local.length === 10 && domestic.startsWith(masked[1]!));
}

// Test injection is fixture data. The transport owns no network client and cannot accept a sender callback.
export function dispatchAakashMock(
  request: AakashMockRequest,
  fixture?: AakashMockExchange,
): AakashMockResult {
  const form = new URLSearchParams(request.body);
  const to = form.get("to");
  const content = form.get("text");
  if (request.url !== endpoint || request.method !== "POST" || request.contentType !== formContentType ||
      form.size !== 3 || form.get("auth_token") !== modelToken || !to || !content) {
    throw new Error("Invalid mock-only Aakash request.");
  }
  const exchange = fixture ?? {
    kind: "http",
    status: 200,
    body: {
      error: false,
      message: "Local mock acceptance",
      data: { valid: [{ id: randomInt(1, 2 ** 47), mobile: to, text: content, credit: 1, network: "ncell", status: "queued" }], invalid: [] },
    },
  } satisfies AakashMockExchange;
  if (exchange.kind !== "http") return { status: "ambiguous", code: exchange.kind };

  const failure = providerError.safeParse(exchange.body);
  if (failure.success && Number.isInteger(exchange.status) && exchange.status >= 200 && exchange.status < 500) {
    const message = failure.data.message;
    if (message === "The provided Auth Token is not valid." || message === "The auth token field is required.") {
      return { status: "rejected", code: "authentication" };
    }
    if (message === "Not enough balance.") return { status: "rejected", code: "insufficient_credits" };
    if (message === "The to field is required." || message === "The text field is required.") {
      return { status: "rejected", code: "explicit_rejection" };
    }
  }

  const parsed = receipt.safeParse(exchange.body);
  if (exchange.status === 200 && parsed.success) {
    const { valid, invalid } = parsed.data.data;
    const [accepted] = valid;
    const [aborted] = invalid;
    if (accepted && !aborted && matchesRecipient(accepted.mobile, to) && accepted.text === content) {
      return { status: "accepted", code: "queued", messageId: String(accepted.id), reportedCredits: 1, network: accepted.network };
    }
    if (aborted && !accepted && matchesRecipient(aborted.mobile, to) && aborted.text === content) {
      return { status: "rejected", code: "invalid_destination" };
    }
  }
  return { status: "ambiguous", code: "unrecognized_response" };
}
