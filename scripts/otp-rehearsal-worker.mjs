import { runOtpRehearsalWorker } from "../src/server/auth/otp-dispatch/rehearsal.ts";

try {
  if (process.argv.length !== 2) throw new Error("Unexpected worker arguments.");
  console.log(JSON.stringify(await runOtpRehearsalWorker()));
} catch {
  console.error("OTP rehearsal worker could not complete its pass.");
  process.exitCode = 1;
}
