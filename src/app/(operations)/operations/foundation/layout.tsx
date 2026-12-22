import type { ReactNode } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { accountRobots } from "@/components/accounts/account-layout";
import { SignOutButton } from "@/components/accounts/session-controls";
import { PrivateLink } from "@/components/authenticated/private-link";
import { WorkspaceColumns, WorkspaceHeader, workspaceLink } from "@/components/authenticated/workspace-shell";
import { OperationsNavigation } from "@/components/operations/navigation";
import { activeMatchingRuntime, geographicVerificationEnabled } from "@/server/geographic-matching/policy";
import { hasLocationVerificationOperator } from "@/server/geographic-matching/locations";
import { hasGeographicOperator } from "@/server/geographic-matching/workspaces";
import { hasNotificationOperator } from "@/server/notifications/diagnostics";
import { FoundationError, operatorMfaRequired, hasPlatformAccess, withActor } from "@/server/auth/authorization";
import { canReviewHostedToursPackages } from "@/server/quotations/hosted-tours-package";
import { quotationStaff } from "@/server/quotations/oversight";
import { automaticQuotationPublicationEnabled } from "@/server/quotations/publication-policy";
import { checkoutStaff } from "@/server/checkout/orders";
import { checkoutOperationsPath } from "@/features/checkout/contract";
import { editorialFixturesEnabled } from "@/server/editorial/environment";

export const metadata: Metadata = { title: "Platform operations · Ghumioo", robots: accountRobots };

const base = "/operations/foundation";
export default async function OperationsLayout({ children }: { children: ReactNode }) {
  const operator = await withActor(await headers(), async (client, actor) => {
    const platform = await hasPlatformAccess(client, actor);
    if (operatorMfaRequired() && !platform) return null;
    const quotations = Boolean(await quotationStaff(client, actor.id));
    const checkout = await checkoutStaff(client, actor.id);
    if (!platform && !quotations && !checkout) return null;
    const geographic = platform && Boolean(activeMatchingRuntime()) && await hasGeographicOperator(client, actor.id);
    const locationVerification = platform && (geographicVerificationEnabled() || Boolean(activeMatchingRuntime())) && await hasLocationVerificationOperator(client, actor.id);
    const notifications = platform && await hasNotificationOperator(client, actor.id);
    const packageExceptions = platform && await canReviewHostedToursPackages(client,actor);
    return { name: actor.name, platform, quotations, checkout, geographic, locationVerification, notifications, packageExceptions };
  }).catch((error: unknown) => {
    if (error instanceof FoundationError && (error.code === "unauthenticated" || error.code === "forbidden")) return null;
    throw error;
  });
  // Individual pages enforce authorization and preserve their own sign-in return URL.
  if (!operator) return children;

  return <div data-workspace-shell="operations" className="flex flex-1 flex-col bg-(--workspace-canvas)">
    <WorkspaceHeader name="Operations" home={operator.platform ? base : operator.quotations ? `${base}/quotations` : checkoutOperationsPath} main="operations-main">
      <PrivateLink fullPage className={workspaceLink} href="/account/security" aria-label="Account security">
        Security
      </PrivateLink>
      <PrivateLink fullPage className={workspaceLink} href="/account" aria-label="Personal account">
        <span className="sm:hidden">Account</span><span className="hidden sm:inline">Personal account</span>
      </PrivateLink>
      <SignOutButton />
    </WorkspaceHeader>
    <WorkspaceColumns main="operations-main" context={<>
        <div className="bg-brand-navy px-3 py-2.5 text-white lg:p-4">
          <p className="wrap-anywhere text-label font-semibold">{operator.name}</p>
          <p className="mt-0.5 text-xs text-white/85">{operator.platform ? "Platform administrator" : operator.quotations ? "Quotation staff" : "Payment order reviewer"}</p>
        </div>
        <OperationsNavigation packageExceptions={operator.packageExceptions} checkout={operator.checkout} geographic={operator.geographic} locationVerification={operator.locationVerification} notifications={operator.notifications} quotationMode={operator.quotations ? "management"
          : automaticQuotationPublicationEnabled() ? "hidden" : "legacy"} platform={operator.platform}
          websiteContent={editorialFixturesEnabled()} />
    </>}>
      {children}
    </WorkspaceColumns>
  </div>;
}
