import type { Metadata } from "next";
import { headers } from "next/headers";
import { AccountLayout, accountRobots } from "@/components/accounts/account-layout";
import { PhoneVerificationFlow } from "@/components/accounts/phone-verification-flow";
import { readPhoneVerificationPageState } from "@/server/auth/phone-verification";
import { protectedPage } from "@/server/auth/protected-page";
import { safeReturnPath } from "@/server/auth/return-path";

export const metadata: Metadata = {
  title: "Verify your mobile number · Ghumioo",
  robots: accountRobots,
};

export default async function VerifyPhonePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const [requestHeaders, query] = await Promise.all([headers(), searchParams]);
  const next = safeReturnPath(query.next);
  const state = await protectedPage(
    readPhoneVerificationPageState(requestHeaders),
    next === "/account" ? "/verify-phone" : `/verify-phone?${new URLSearchParams({ next })}`,
  );

  return (
    <AccountLayout
      auth
      title="Verify your mobile number"
      intro="Confirm mobile ownership to unlock travel bidding, supplier applications, quotations, and offer acceptance."
    >
      <PhoneVerificationFlow
        initial={{
          serverTimeMs: state.serverTimeMs,
          phoneStatus: state.contact.phoneStatus,
          phoneMasked: state.contact.phoneMasked,
          phoneCountry: state.contact.phoneCountry,
          pendingPhoneMasked: state.contact.pendingPhoneMasked,
          activeChallenge: state.activeChallenge
            ? {
                challengeId: state.activeChallenge.challengeId,
                purpose: state.activeChallenge.purpose,
                maskedPhone: state.activeChallenge.maskedPhone,
                expiresAt: state.activeChallenge.expiresAt.toISOString(),
                resendAvailableAt: state.activeChallenge.resendAvailableAt.toISOString(),
                attemptsRemaining: state.activeChallenge.attemptsRemaining,
                maxAttempts: state.activeChallenge.maxAttempts,
              }
            : null,
          otpSimulationAvailable: state.otpSimulationAvailable,
        }}
        next={next}
      />
    </AccountLayout>
  );
}
