import { expect, test } from "vitest";
import { packageAvailability } from "@/features/quotations/package";

const now = new Date("2099-08-09T04:00:00Z");
const confirmed = { outcome:"confirmed" as const,authorityLive:true,validUntil:new Date(+now+60_000) };

test("only a conditional package needs a complete response",() => {
  expect(packageAvailability(false,undefined,now)).toBe("ready");
  expect(packageAvailability(true,undefined,now)).toBe("required");
  expect(packageAvailability(true,{ outcome:null,authorityLive:false,validUntil:null },now)).toBe("pending");
  expect(packageAvailability(true,{ ...confirmed,outcome:"declined" },now)).toBe("declined");
});

test("a confirmation must be current and backed by live authority",() => {
  expect(packageAvailability(true,confirmed,now)).toBe("ready");
  expect(packageAvailability(true,{ ...confirmed,authorityLive:false },now)).toBe("unavailable");
  expect(packageAvailability(true,{ ...confirmed,validUntil:now },now)).toBe("unavailable");
  expect(packageAvailability(true,{ ...confirmed,validUntil:null },now)).toBe("unavailable");
});
