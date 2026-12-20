import { execFileSync } from "node:child_process";
import { expect, type Page } from "@playwright/test";
import { fixtureTotpCode } from "./operator-totp";

export async function enrollOperatorApp(page: Page, email: string) {
  const code = execFileSync(process.execPath, ["scripts/operator-security.mjs", "--test", "enroll-totp", email], {
    env: { ...process.env, NODE_ENV: "test", MIGRATION_DATABASE_URL: process.env.TEST_MIGRATION_DATABASE_URL },
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  }).trim().split("\n").at(-1)!;
  await page.getByLabel("Authenticator-app enrollment code").fill(code);
  await page.getByRole("button", { name: "Start app setup" }).click();
  await expect(page.getByRole("heading", { name: "Connect your authenticator app" })).toBeVisible();
  const seed = await page.getByText("Manual setup key", { exact: true }).locator("+ code").innerText();
  let lastStep = Math.floor(Date.now() / 30_000) - 1;
  await page.getByLabel("Six-digit confirmation code").fill(fixtureTotpCode(seed, lastStep));
  await page.getByRole("button", { name: "Confirm setup" }).click();
  const codes = page.getByRole("list", { name: "One-time recovery codes" }).locator("code");
  await expect(codes).toHaveCount(10);
  const recoveryCodes = await codes.allTextContents();
  await page.getByRole("button", { name: "I’ve saved my codes" }).click();
  return {
    recoveryCodes,
    async verify() {
      lastStep = Math.max(lastStep + 1, Math.floor(Date.now() / 30_000));
      await page.getByLabel("Six-digit authenticator code").fill(fixtureTotpCode(seed, lastStep));
      await page.getByRole("button", { name: "Verify authenticator app", exact: true }).click();
    },
  };
}
