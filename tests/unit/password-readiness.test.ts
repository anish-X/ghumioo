import { createHash } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { validateNewPassword } from "@/server/auth/password";

vi.mock("server-only", () => ({}));
vi.mock("@/server/database/environment", () => ({ foundationConfig: () => ({ local: false }) }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("preserves the 15-character minimum and does not send the full normalized password hash", async () => {
  const fetchMock = vi.fn(async () => new Response(`${"B".repeat(35)}:1\r\n`));
  vi.stubGlobal("fetch", fetchMock);
  await expect(validateNewPassword("fourteen chars")).rejects.toMatchObject({ code: "WEAK_PASSWORD" });
  expect(fetchMock).not.toHaveBeenCalled();
  const fixture = "chateau de cafe\u0301";
  const prefix = createHash("sha1").update(fixture.normalize("NFC")).digest("hex").toUpperCase().slice(0, 5);
  await expect(validateNewPassword(fixture)).resolves.toBeUndefined();
  expect(fetchMock).toHaveBeenCalledWith(`https://api.pwnedpasswords.com/range/${prefix}`,
    expect.objectContaining({ redirect: "error", cache: "no-store" }));
});

test("declines compromised values and fails closed on an unavailable breach lookup", async () => {
  const fixture = "synthetic mountain guest phrase";
  const suffix = createHash("sha1").update(fixture).digest("hex").toUpperCase().slice(5);
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response(`${suffix}:3\r\n`))
    .mockResolvedValueOnce(new Response("", { status: 503 }));
  vi.stubGlobal("fetch", fetchMock);
  await expect(validateNewPassword(fixture)).rejects.toMatchObject({ code: "WEAK_PASSWORD" });
  await expect(validateNewPassword(fixture)).rejects.toMatchObject({ code: "PASSWORD_CHECK_UNAVAILABLE" });
});

test("a timed-out breach lookup yields the retryable failure code", async () => {
  const controller = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
  vi.stubGlobal("fetch", vi.fn((_url: string, { signal }: RequestInit) => new Promise((_resolve, reject) => {
    signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
  })));
  const result = validateNewPassword("synthetic winter trekking phrase");
  expect(timeout).toHaveBeenCalledWith(3_000);
  controller.abort();
  await expect(result).rejects.toMatchObject({ code: "PASSWORD_CHECK_UNAVAILABLE" });
});
