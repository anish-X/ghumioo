import { expect, test, vi } from "vitest";
import { otpExecutionMode, rehearsalDatabaseUrl } from "@/server/auth/otp-dispatch/execution";

vi.mock("server-only", () => ({}));

const local = { NODE_ENV: "test", GHUMIOO_OTP_SPARROW_MOCK: "true" };
const rehearsal = { NODE_ENV: "test", GHUMIOO_OTP_EXECUTION_MODE: "hosted-rehearsal",
  GHUMIOO_OTP_REHEARSAL_ID: "65e3ce44-86b4-4a76-8f23-83216c8b5dd7" };

test("keeps the existing explicit fixture opt-ins and rejects ambiguous modes", () => {
  expect(otpExecutionMode({})).toBe("legacy");
  expect(otpExecutionMode(local)).toBe("local-fixture");
  expect(otpExecutionMode({ ...local, GHUMIOO_OTP_EXECUTION_MODE: "local-fixture" })).toBe("local-fixture");
  expect(otpExecutionMode({ ...local, GHUMIOO_OTP_AAKASH_MOCK: "true" })).toBe("disabled");
  expect(otpExecutionMode({ ...local, GHUMIOO_OTP_EXECUTION_MODE: "hosted-rehearsal" })).toBe("disabled");
  expect(otpExecutionMode({ ...local, GHUMIOO_DEPLOYMENT_STAGE: "staging" })).toBe("disabled");
});

test("requires explicit rehearsal settings and rejects hosted, demo and fixture databases", () => {
  expect(otpExecutionMode(rehearsal)).toBe("hosted-rehearsal");
  expect(otpExecutionMode({ ...rehearsal, VERCEL_TARGET_ENV: "staging" })).toBe("disabled");
  expect(otpExecutionMode({ ...rehearsal, NODE_ENV: "production" })).toBe("disabled");
  expect(otpExecutionMode({ ...rehearsal, GHUMIOO_LOCAL_DEMO: "true" })).toBe("disabled");
  expect(otpExecutionMode({ ...rehearsal, GHUMIOO_OTP_PROVIDER: "simulated" })).toBe("disabled");
  expect(otpExecutionMode({ ...rehearsal, GHUMIOO_OTP_REHEARSAL_ID: "" })).toBe("disabled");
  expect(rehearsalDatabaseUrl("postgresql://worker:fixture@127.0.0.1:55571/rehearsal_034")).not.toBeNull();
  for (const address of ["127.0.0.1/live_test", "127.0.0.1/ghumioo_demo", "127.0.0.1/ghumioo_prod",
    "127.0.0.1/rehearsal_034?host=other", "external.example.test/rehearsal_034"]) {
    expect(rehearsalDatabaseUrl(`postgresql://worker:fixture@${address}`)).toBeNull();
  }
});
