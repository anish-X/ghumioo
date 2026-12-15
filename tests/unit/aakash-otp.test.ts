import { afterEach, expect, test, vi } from "vitest";
import {
  aakashOtpTemplate, buildAakashOtpRequest, dispatchAakashMock,
} from "@/server/auth/otp-dispatch/aakash";

vi.mock("server-only", () => ({}));

const e164 = "+9779800000042";
const otp = "012345";
const request = buildAakashOtpRequest(e164, otp, aakashOtpTemplate, 1);
const message = new URLSearchParams(request.body).get("text");
const valid = { id: 19, mobile: "977980*******", text: message, credit: 1, network: "ntc", status: "queued" };
const invalid = { mobile: "9800000042", text: message, credit: 0, network: "N/A", status: "aborted" };
const reply = (valid: unknown[], invalid: unknown[]) => ({
  kind: "http" as const, status: 200, body: { error: false, message: "Fixture", data: { valid, invalid } },
});

afterEach(() => vi.unstubAllGlobals());

test("constructs the one-segment single-recipient v3 form with secret fields only in the body", () => {
  expect(request).toMatchObject({
    url: "https://sms.aakashsms.com/sms/v3/send", method: "POST", contentType: "application/x-www-form-urlencoded",
  });
  expect(Object.fromEntries(new URLSearchParams(request.body))).toEqual({
    auth_token: "local-mock-unused", to: "9800000042",
    text: "Your Ghumioo verification code is 012345. Valid for 5 minutes. Do not share this code with anyone.",
  });
  for (const value of ["+12025550142", "9800000042", e164 + "," + e164, "+97714455667"]) {
    expect(() => buildAakashOtpRequest(value, otp, aakashOtpTemplate, 1)).toThrow();
  }
  for (const value of ["12345", "1234567", "१२३४५६", "012345\n"]) {
    expect(() => buildAakashOtpRequest(e164, value, aakashOtpTemplate, 1)).toThrow();
  }
  expect(() => buildAakashOtpRequest(e164, otp, { ...aakashOtpTemplate, version: 2 }, 1)).toThrow();
  expect(() => buildAakashOtpRequest(e164, otp, aakashOtpTemplate, 2)).toThrow();
});

test("takes fixture data only and returns a sanitized queued receipt or aborted destination", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect(dispatchAakashMock(request, reply([valid], []))).toEqual({
    status: "accepted", code: "queued", messageId: "19", network: "ntc", reportedCredits: 1,
  });
  expect(dispatchAakashMock(request, reply([], [invalid]))).toEqual({ status: "rejected", code: "invalid_destination" });
  expect(() => dispatchAakashMock({ ...request, url: "https://sms.aakashsms.com/sms/v4/send-user" })).toThrow();
  expect(() => dispatchAakashMock({ ...request, body: request.body.replace("local-mock-unused", "credential-fixture") })).toThrow();
  expect(fetch).not.toHaveBeenCalled();
});

test("fails closed on mixed, mismatched or malformed acceptance and network uncertainty", () => {
  for (const fixture of [
    reply([valid], [invalid]), reply([valid, valid], []), reply([{ ...valid, credit: 2 }], []),
    reply([{ ...valid, mobile: "978980*******" }], []), reply([{ ...valid, mobile: "9800000043" }], []),
    reply([{ ...valid, text: "Wrong template" }], []), reply([{ ...valid, status: "delivered" }], []),
    reply([{ ...valid, id: "19" }], []), reply([{ ...valid, network: "unknown" }], []),
    reply([], []), { ...reply([valid], []), status: 502 },
    { kind: "http" as const, status: 200, body: "<html/>" },
  ]) {
    expect(dispatchAakashMock(request, fixture)).toEqual({ status: "ambiguous", code: "unrecognized_response" });
  }
  expect(dispatchAakashMock(request, { kind: "timeout" })).toEqual({ status: "ambiguous", code: "timeout" });
  expect(dispatchAakashMock(request, { kind: "connection_lost" })).toEqual({ status: "ambiguous", code: "connection_lost" });
});

test("classifies documented top-level rejections without retaining provider text", () => {
  for (const [message, status, code] of [
    ["The provided Auth Token is not valid.", 401, "authentication"],
    ["The auth token field is required.", 400, "authentication"],
    ["Not enough balance.", 200, "insufficient_credits"],
    ["The text field is required.", 400, "explicit_rejection"],
  ] as const) {
    expect(dispatchAakashMock(request, { kind: "http", status, body: { error: true, data: [], message } }))
      .toEqual({ status: "rejected", code });
  }
  expect(dispatchAakashMock(request, { kind: "http", status: 500, body: { error: true, data: [], message: "Not enough balance." } }))
    .toEqual({ status: "ambiguous", code: "unrecognized_response" });
});
