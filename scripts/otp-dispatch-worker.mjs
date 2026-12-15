import { database } from "@/server/database/connection";
import { authorizeLocalOtpWorker } from "@/server/auth/otp-dispatch/local";
import { runLocalOtpDispatch } from "@/server/auth/otp-dispatch/worker";

let opened = false;
try {
  if (process.argv.length !== 2) throw new Error("Unexpected worker arguments.");
  const credential = process.env.AUTH_OTP_DISPATCH_WORKER_SECRET;
  authorizeLocalOtpWorker(credential);
  opened = true;
  const summary = await runLocalOtpDispatch(credential);
  console.log(JSON.stringify(summary));
} catch {
  console.error("Local OTP worker could not complete its pass.");
  process.exitCode = 1;
} finally {
  if (opened) await database().end().catch(() => {});
}
