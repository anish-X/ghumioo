import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { AuthForm } from "@/components/accounts/auth-form";
import { IncompleteContactBanner } from "@/components/accounts/incomplete-contact-banner";
import { OperatorSecurityControls } from "@/components/accounts/operator-security-controls";
import { PhoneSecurityControls } from "@/components/accounts/phone-security-controls";
import { RevokeOtherSessions, SignOutButton } from "@/components/accounts/session-controls";
import { readProfile } from "@/server/accounts/profile";
import { FoundationError } from "@/server/auth/authorization";
import { readOperatorSecurity } from "@/server/auth/operator-commands";
import { readPhoneVerificationPageState } from "@/server/auth/phone-verification";
import { protectedPage } from "@/server/auth/protected-page";
import { safeOperatorReturnPath } from "@/server/auth/return-path";

export const metadata: Metadata = { title: "Account security · Ghumioo", robots: accountRobots };

export default async function AccountSecurityPage({
  searchParams,
}: {
  searchParams: Promise<{ operator?: string; next?: string }>;
}) {
  const requestHeaders = await headers();
  const [profile, phoneState, params] = await Promise.all([
    protectedPage(readProfile(requestHeaders), "/account/security"),
    protectedPage(readPhoneVerificationPageState(requestHeaders), "/account/security"),
    searchParams,
  ]);
  const operatorSecurity = profile.operatorWebAuthn
    ? await readOperatorSecurity(requestHeaders).catch((error: unknown) => {
      if (error instanceof FoundationError && error.code === "missing") return null;
      throw error;
    })
    : null;
  const prompt = params.operator === "recent" ? "recent" : params.operator === "1" ? "required" : undefined;
  const next = safeOperatorReturnPath(params.next);

  return (
    <AccountPanel title="Account security">
      <IncompleteContactBanner contact={profile.contact} nextPath="/account/security" />
      {operatorSecurity && (
        <OperatorSecurityControls
          security={{
            ...operatorSecurity,
            assuranceExpiresAt: operatorSecurity.assuranceExpiresAt?.toISOString() ?? null,
            credentials: operatorSecurity.credentials.map((item) => ({
              ...item,
              createdAt: item.createdAt.toISOString(),
            })),
          }}
          prompt={prompt}
          next={next}
        />
      )}
      <PhoneSecurityControls
        initial={{
          serverTimeMs: phoneState.serverTimeMs,
          phoneStatus: phoneState.contact.phoneStatus,
          phoneMasked: phoneState.contact.phoneMasked,
          phoneCountry: phoneState.contact.phoneCountry,
          pendingPhoneMasked: phoneState.contact.pendingPhoneMasked,
          isPlatformAdministrator: phoneState.isPlatformAdministrator,
          activeChangeChallenge:
            phoneState.activeChallenge?.purpose === "verify_phone_change"
              ? {
                  challengeId: phoneState.activeChallenge.challengeId,
                  maskedPhone: phoneState.activeChallenge.maskedPhone,
                  expiresAt: phoneState.activeChallenge.expiresAt.toISOString(),
                  resendAvailableAt: phoneState.activeChallenge.resendAvailableAt.toISOString(),
                  attemptsRemaining: phoneState.activeChallenge.attemptsRemaining,
                }
              : null,
        }}
      />
      <section className="space-y-3 border-b pb-6" aria-labelledby="security-password">
        <h2 id="security-password" className="text-section-title font-title">Password</h2>
        <p className="break-words text-body text-muted-foreground">Password reset links go to {profile.email} (Verified).</p>
        <Link href="/forgot-password?next=%2Faccount%2Fsecurity" className="focus-ring text-label font-semibold text-link">Reset your password</Link>
      </section>
      <section className="max-w-md space-y-3 border-b pb-6" aria-labelledby="security-email">
        <h2 id="security-email" className="text-section-title font-title">Change email address</h2>
        <p className="break-words text-body text-muted-foreground">Your current sign-in address is {profile.email} (Verified).</p>
        <AuthForm mode="change" next="/account/security" />
      </section>
      <section className="space-y-3" aria-labelledby="security-sessions">
        <h2 id="security-sessions" className="text-section-title font-title">Signed-in devices</h2>
        <p className="text-body text-muted-foreground">Sign out on other browsers and devices while keeping this session open.</p>
        <RevokeOtherSessions />
        <SignOutButton />
      </section>
    </AccountPanel>
  );
}
