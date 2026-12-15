import "server-only";
import { parseMobileNumber } from "@/features/accounts/phone";

export const mobileOtpTemplate = {
  id: "ghumioo-mobile-verification",
  version: 1,
  segmentBudget: 1,
} as const;

export function domesticNepalMobile(e164: string) {
  const parsed = parseMobileNumber(e164, "NP");
  if (!parsed.ok || parsed.value.country !== "NP" || parsed.value.e164 !== e164 ||
      !/^[0-9]{10}$/.test(parsed.value.nationalNumber)) return null;
  return parsed.value.nationalNumber;
}

const messagePrefix = "Your Ghumioo verification code is ";

export function matchesMobileOtpMessage(message: string) {
  const otp = message.slice(messagePrefix.length, messagePrefix.length + 6);
  return /^[0-9]{6}$/.test(otp) && message === renderMobileOtp(otp, mobileOtpTemplate, 1);
}

export function renderMobileOtp(otp: string, identity: { id: string; version: number }, maxSegments: number) {
  if (!/^[0-9]{6}$/.test(otp) || otp.length !== 6 || identity.id !== mobileOtpTemplate.id ||
      identity.version !== mobileOtpTemplate.version || maxSegments !== mobileOtpTemplate.segmentBudget) {
    throw new Error("Invalid local OTP template or segment budget.");
  }
  const message = `${messagePrefix}${otp}. Valid for 5 minutes. Do not share this code with anyone.`;
  // This subset uses one GSM-7 septet per character and no extension escapes.
  if (!/^[A-Za-z0-9 .]{1,160}$/.test(message)) throw new Error("Local OTP exceeds one GSM-7 segment.");
  return message;
}
