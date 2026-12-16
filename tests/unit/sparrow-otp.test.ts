import { afterEach, expect, test, vi } from "vitest";
import { buildSparrowBalanceMockRequest, buildSparrowOtpMockRequest, dispatchSparrowMock, readSparrowBalanceMock, sendSparrowOtp } from "@/server/auth/otp-dispatch/sparrow";
import { mobileOtpTemplate } from "@/server/auth/otp-dispatch/template";

vi.mock("server-only", () => ({}));

const destination = "+9779800000042";
const send = () => buildSparrowOtpMockRequest(destination, "012345", mobileOtpTemplate, 1);
const http = (status: number, body: unknown) => ({ kind: "http" as const, status, body: JSON.stringify(body) });
const queued = { count: 1, response_code: 200, response: "1 mesages has been queued for delivery" };

afterEach(() => vi.unstubAllGlobals());

test("models a single Nepal OTP in the approved mock sender and form body", () => {
  const request = send();
  const model = new Request(request.url, request);
  expect(model.url).toBe("https://api.sparrowsms.com/v2/sms/");
  expect(model.method).toBe("POST");
  expect(model.redirect).toBe("error");
  expect(model.headers.get("content-type")).toMatch(/^application\/x-www-form-urlencoded/);
  expect(Object.fromEntries(request.body)).toEqual({
    token: "local-sparrow-mock", from: "Demo", to: "9800000042",
    text: "Your Ghumioo verification code is 012345. Valid for 5 minutes. Do not share this code with anyone.",
  });
  for (const e164 of ["9800000042", "+12025550142", destination + "," + destination]) {
    expect(() => buildSparrowOtpMockRequest(e164, "012345", mobileOtpTemplate, 1)).toThrow();
  }
  expect(() => buildSparrowOtpMockRequest(destination, "012345", mobileOtpTemplate, 1, "AnotherSender")).toThrow();
  expect(() => buildSparrowOtpMockRequest(destination, "01234\n", mobileOtpTemplate, 1)).toThrow();
  expect(() => buildSparrowOtpMockRequest(destination, "012345", { ...mobileOtpTemplate, version: 2 }, 1)).toThrow();
  expect(() => buildSparrowOtpMockRequest(destination, "012345", mobileOtpTemplate, 2)).toThrow();
});

test("accepts only documented single-recipient queue evidence and redacts rejection data", () => {
  expect(dispatchSparrowMock(send(), http(200, queued))).toEqual({ status: "accepted", code: "queued" });
  for (const [providerCode, code] of [
    [1000, "explicit_rejection"], [1001, "ip_restricted"], [1002, "authentication"],
    [1003, "account_unavailable"], [1005, "account_unavailable"],
    [1007, "invalid_destination"], [1008, "invalid_sender"], [1011, "invalid_destination"],
    [1012, "insufficient_credits"], [1013, "insufficient_credits"],
  ] as const) {
    expect(dispatchSparrowMock(send(), http(403, { response_code: providerCode, response: "untrusted private data" })))
      .toEqual({ status: "rejected", code });
  }
  for (const fixture of [
    http(200, { ...queued, count: 2 }), http(200, { ...queued, response: "delivered" }),
    http(200, { ...queued, providerId: 10 }), http(403, { response_code: 9999, response: "Unknown" }),
    http(502, queued), http(302, queued), { kind: "http", status: 200, body: "invalid" } as const,
    { kind: "http", status: 200, body: " ".repeat(4097) + JSON.stringify(queued) } as const,
  ]) expect(dispatchSparrowMock(send(), fixture)).toEqual({ status: "ambiguous", code: "unrecognized_response" });
  expect(dispatchSparrowMock(send(), http(429, {}))).toEqual({ status: "ambiguous", code: "throttled" });
  expect(dispatchSparrowMock(send(), { ...http(200, queued), elapsedMs: 3000 })).toEqual({ status: "ambiguous", code: "timeout" });
  expect(dispatchSparrowMock(send(), { kind: "connection_lost" })).toEqual({ status: "ambiguous", code: "connection_lost" });
});

test("keeps send and credit fixtures offline and rejects request mutations", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const request = buildSparrowBalanceMockRequest();
  const model = new Request(request.url, request);
  expect(model.url).toBe("https://api.sparrowsms.com/v2/credit/");
  expect(model.headers.get("content-type")).toMatch(/^multipart\/form-data;/);
  expect(model.redirect).toBe("error");
  expect([...request.body.keys()]).toEqual(["token"]);
  const fixture = http(200, { response_code: 200, credits_available: 4, credits_consumed: 1 });
  expect(readSparrowBalanceMock(request, fixture)).toEqual({ status: "available", available: 4, consumed: 1 });
  expect(readSparrowBalanceMock(request, http(403, { response_code: 1001, metadata: { echo: "private fixture" } })))
    .toEqual({ status: "unavailable", code: "ip_restricted" });
  expect(readSparrowBalanceMock(request, http(403, { response_code: 1008, response: "sender error on credit endpoint" })))
    .toEqual({ status: "unavailable", code: "unrecognized_response" });
  expect(readSparrowBalanceMock(request, http(200, { response_code: 200, credits_available: "4", credits_consumed: 1 })))
    .toEqual({ status: "unavailable", code: "unrecognized_response" });
  expect(readSparrowBalanceMock(request, { kind: "timeout" })).toEqual({ status: "unavailable", code: "timeout" });
  expect(() => readSparrowBalanceMock({ ...request, url: request.url + "?token=fixture" }, fixture)).toThrow();
  expect(() => readSparrowBalanceMock(send(), fixture)).toThrow();
  expect(() => dispatchSparrowMock(request)).toThrow();
  expect(() => dispatchSparrowMock({ ...send(), url: "http://api.sparrowsms.com/v2/sms/" })).toThrow();
  const altered = send();
  altered.body.set("token", "different-fixture");
  expect(() => dispatchSparrowMock(altered)).toThrow();
  expect(fetch).not.toHaveBeenCalled();
});

const liveFixture = {
  GHUMIOO_LIVE_OTP_DELIVERY: "true",
  SPARROW_SMS_TOKEN: "fixture-only-never-sent",
  GHUMIOO_SPARROW_OTP_SENDER: "ApprovedFixture",
};

test("requires explicit live configuration and posts a single Nepal OTP without putting the credential in the URL", async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(queued));
  expect(await sendSparrowOtp(destination, "012345", { ...liveFixture, GHUMIOO_LIVE_OTP_DELIVERY: undefined }, request))
    .toEqual({ status: "unavailable", code: "disabled" });
  expect(await sendSparrowOtp(destination, "012345", { ...liveFixture, GHUMIOO_SPARROW_OTP_SENDER: "Demo" }, request))
    .toEqual({ status: "unavailable", code: "configuration" });
  expect(await sendSparrowOtp("+12025550142", "012345", liveFixture, request))
    .toEqual({ status: "unavailable", code: "invalid_message" });
  expect(await sendSparrowOtp(destination, "012345\n", liveFixture, request))
    .toEqual({ status: "unavailable", code: "invalid_message" });
  expect(request).not.toHaveBeenCalled();

  expect(await sendSparrowOtp(destination, "012345", liveFixture, request)).toEqual({ status: "accepted", code: "queued" });
  expect(request).toHaveBeenCalledExactlyOnceWith("https://api.sparrowsms.com/v2/sms/", expect.objectContaining({
    method: "POST", redirect: "error", cache: "no-store", signal: expect.any(AbortSignal),
  }));
  const body = request.mock.calls[0]?.[1]?.body;
  expect(body instanceof URLSearchParams && Object.fromEntries(body)).toEqual({
    token: liveFixture.SPARROW_SMS_TOKEN, from: liveFixture.GHUMIOO_SPARROW_OTP_SENDER, to: "9800000042",
    text: "Your Ghumioo verification code is 012345. Valid for 5 minutes. Do not share this code with anyone.",
  });
});

test("classifies live provider errors without returning the body or retrying", async () => {
  const request = vi.fn<typeof fetch>();
  const cases = [
    [Response.json({ response_code: 1001, response: "private" }, { status: 403 }), "rejected", "ip_restricted"],
    [Response.json({ response_code: 1002, response: "private" }, { status: 403 }), "rejected", "authentication"],
    [Response.json({ response_code: 1008, response: "private" }, { status: 403 }), "rejected", "invalid_sender"],
    [Response.json({ response_code: 1013, response: "private" }, { status: 403 }), "rejected", "insufficient_credits"],
    [new Response("private", { status: 429 }), "ambiguous", "throttled"],
    [new Response("x".repeat(4097)), "ambiguous", "unrecognized_response"],
    [new Response("private", { status: 502 }), "ambiguous", "unrecognized_response"],
  ] as const;
  for (const [response, status, code] of cases) {
    request.mockResolvedValueOnce(response);
    expect(await sendSparrowOtp(destination, "012345", liveFixture, request)).toEqual({ status, code });
  }
  request.mockRejectedValueOnce(new DOMException("private", "TimeoutError")).mockRejectedValueOnce(new Error("private"));
  expect(await sendSparrowOtp(destination, "012345", liveFixture, request)).toEqual({ status: "ambiguous", code: "timeout" });
  expect(await sendSparrowOtp(destination, "012345", liveFixture, request)).toEqual({ status: "ambiguous", code: "connection_lost" });
  expect(request).toHaveBeenCalledTimes(cases.length + 2);
});
