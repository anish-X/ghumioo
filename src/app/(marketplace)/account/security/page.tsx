import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { AuthForm } from "@/components/accounts/auth-form";
import { RevokeOtherSessions, SignOutButton } from "@/components/accounts/session-controls";
import { readProfile } from "@/server/accounts/profile";
import { protectedPage } from "@/server/auth/protected-page";

export const metadata: Metadata = { title: "Account security · Ghumioo", robots: accountRobots };

export default async function AccountSecurityPage() {
  const profile = await protectedPage(readProfile(await headers()), "/account/security");
  return (
    <AccountPanel title="Account security">
      <section className="space-y-3 border-b pb-6" aria-labelledby="security-password">
        <h2 id="security-password" className="text-section-title font-title">Password</h2>
        <p className="break-words text-body text-muted-foreground">Password reset links go to {profile.email}.</p>
        <Link href="/forgot-password?next=%2Faccount%2Fsecurity" className="focus-ring text-label font-semibold text-link">Reset your password</Link>
      </section>
      <section className="max-w-md space-y-3 border-b pb-6" aria-labelledby="security-email">
        <h2 id="security-email" className="text-section-title font-title">Change email address</h2>
        <p className="break-words text-body text-muted-foreground">Your current sign-in address is {profile.email}.</p>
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
