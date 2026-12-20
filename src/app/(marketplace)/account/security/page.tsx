import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { KeyRound, Monitor, ShieldCheck } from "lucide-react";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { AuthForm } from "@/components/accounts/auth-form";
import { IncompleteContactBanner } from "@/components/accounts/incomplete-contact-banner";
import { OperatorSecurityControls } from "@/components/accounts/operator-security-controls";
import { OperatorTotpControls } from "@/components/accounts/operator-totp-controls";
import { PhoneSecurityControls } from "@/components/accounts/phone-security-controls";
import { RevokeOtherSessions, SignOutButton } from "@/components/accounts/session-controls";
import { PrivateLink } from "@/components/authenticated/private-link";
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
  searchParams: Promise<{ operator?: string; next?: string; factor?: string }>;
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
  const passkeyPrompt = params.factor !== "either" || !operatorSecurity?.totpEnabled ? prompt : undefined;
  const next = safeOperatorReturnPath(params.next);
  const passkeyVerified = operatorSecurity?.factor === "webauthn";
  const passkeyRecent = passkeyVerified && Boolean(operatorSecurity?.recent);

  const passkeys = operatorSecurity && (
    <OperatorSecurityControls
      security={{
        ...operatorSecurity,
        verified: passkeyVerified,
        recent: passkeyRecent,
        assuranceExpiresAt: operatorSecurity.assuranceExpiresAt?.toISOString() ?? null,
        credentials: operatorSecurity.credentials.map((item) => ({
          ...item,
          createdAt: item.createdAt.toISOString(),
        })),
      }}
      prompt={passkeyPrompt}
      next={next}
      totpEnrolled={operatorSecurity.totpEnrolled}
      totpEnabled={operatorSecurity.totpEnabled}
    />
  );

  return (
    <AccountPanel title="Account security">
      <section aria-labelledby="security-account" className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-link" />
          <div className="min-w-0 space-y-1">
            <h2 id="security-account" className="wrap-anywhere text-card-title font-title">{profile.displayName}</h2>
            <p className="text-label text-muted-foreground">{profile.platformAdmin || profile.operatorMfaRequired
              ? "Platform operator account"
              : "Personal account"}</p>
          </div>
        </div>
        <dl className="grid gap-x-5 gap-y-3 border-t pt-3 text-label sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="font-semibold">Verified sign-in email</dt>
            <dd className="wrap-anywhere text-muted-foreground">{profile.email}</dd>
          </div>
          <div>
            <dt className="font-semibold">Mobile verification</dt>
            <dd className="text-muted-foreground">{profile.contact.phoneVerified ? "Verified" : "Verification required"}</dd>
          </div>
        </dl>
        {operatorSecurity && (
          <p className="border-t pt-3 text-label text-muted-foreground">
            {passkeyVerified ? "Passkey verification is active for this session."
              : operatorSecurity.factor === "totp" ? "Authenticator app verification is active for routine summaries."
                : operatorSecurity.factor === "recovery" ? "Recovery code accepted for account security."
                  : "Verify an authenticator to open platform operations."}
            {" "}Sensitive decisions such as supplier approval require a recent passkey verification.
          </p>
        )}
      </section>
      <IncompleteContactBanner contact={profile.contact} nextPath="/account/security" />
      {operatorSecurity?.totpEnabled ? (
        <details open={Boolean(passkeyPrompt)} className="space-y-4 border-b pb-4">
          <summary className="focus-ring cursor-pointer rounded-md font-semibold">Passkeys and security keys</summary>
          {passkeys}
        </details>
      ) : passkeys}
      {operatorSecurity?.totpEnabled && (
        <OperatorTotpControls enrolled={operatorSecurity.totpEnrolled}
          hasPasskey={operatorSecurity.credentials.length > 0} passkeyRecent={passkeyRecent}
          verified={operatorSecurity.verified} passkeyRequired={Boolean(passkeyPrompt)} next={next} />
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
      <section className="max-w-md space-y-3 border-t pt-5" aria-labelledby="security-email">
        <h2 id="security-email" className="text-section-title font-title">Change email address</h2>
        <p className="text-label text-muted-foreground">Confirm the new address before using it to sign in.</p>
        <AuthForm mode="change" next="/account/security" />
      </section>
      <div className="grid items-start gap-4 border-t pt-5 md:grid-cols-2">
        <section className="space-y-2 rounded-xl border bg-card p-4" aria-labelledby="security-password">
          <h2 id="security-password" className="flex items-center gap-2 text-card-title font-title">
            <KeyRound aria-hidden className="size-5 shrink-0 text-link" /> Password
          </h2>
          <p className="text-label text-muted-foreground">Password reset links go to your verified sign-in email.</p>
          <Link href="/forgot-password?next=%2Faccount%2Fsecurity"
            className="focus-ring inline-flex min-h-touch items-center rounded-md text-label font-semibold text-link">
            Reset your password
          </Link>
        </section>
        <section className="space-y-3 rounded-xl border bg-card p-4" aria-labelledby="security-sessions">
          <h2 id="security-sessions" className="flex items-center gap-2 text-card-title font-title">
            <Monitor aria-hidden className="size-5 shrink-0 text-link" /> Signed-in devices
          </h2>
          <p className="text-label text-muted-foreground">Sign out on other browsers and devices while keeping this session open.</p>
          <RevokeOtherSessions />
          <SignOutButton />
        </section>
      </div>
      <PrivateLink href="/account" className="focus-ring inline-flex min-h-touch items-center rounded-md text-label font-semibold text-link">
        Back to my profile
      </PrivateLink>
    </AccountPanel>
  );
}
