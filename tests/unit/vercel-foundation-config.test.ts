import { expect, it } from "vitest";
import { readFoundationConfig } from "@/server/database/environment-config";

const hosted = {
  NODE_ENV: "production",
  VERCEL: "1",
  DATABASE_URL: "postgresql://runtime:placeholder@example.test/preview?sslmode=verify-full",
  BETTER_AUTH_URL: "https://preview.example.test",
  BETTER_AUTH_SECRET: "a".repeat(64),
  AUTH_MAIL_KEY: "b".repeat(64),
  CRON_SECRET: "c".repeat(64),
  SMTP_URL: "smtps://resend:placeholder@smtp.resend.com:465",
  AUTH_FROM_EMAIL: "accounts@mail.example.com",
} satisfies NodeJS.ProcessEnv;

it("keeps hosted registration closed until explicitly enabled and trusts Vercel ingress", () => {
  expect(readFoundationConfig(hosted)).toMatchObject({
    local: false, vercel: true, registrationEnabled: false, AUTH_TRUSTED_IP_HEADER: "x-vercel-forwarded-for",
  });
  expect(readFoundationConfig({ ...hosted, AUTH_REGISTRATION_ENABLED: "true" })?.registrationEnabled).toBe(true);
  expect(readFoundationConfig({ ...hosted, DATABASE_URL: undefined })).toBeNull();
});

it.each([
  [{ CRON_SECRET: undefined }, /CRON_SECRET/],
  [{ CRON_SECRET: hosted.AUTH_MAIL_KEY }, /CRON_SECRET/],
  [{ AUTH_TRUSTED_IP_HEADER: "x-client-ip" }, /AUTH_TRUSTED_IP_HEADER/],
  [{ BETTER_AUTH_URL: "http://localhost:3000" }, /BETTER_AUTH_URL/],
  [{ DATABASE_URL: "postgresql://runtime:placeholder@example.test/preview?sslmode=require" }, /sslmode=verify-full/],
  [{ DATABASE_URL: hosted.DATABASE_URL + "&sslmode=disable" }, /sslmode=verify-full/],
  [{ SMTP_URL: "smtp://resend:placeholder@smtp.resend.com:587" }, /implicit TLS/],
] as const)("rejects unsafe or incomplete hosted settings (%j)", (override, reason) => {
  expect(() => readFoundationConfig({ ...hosted, ...override })).toThrow(reason);
});
