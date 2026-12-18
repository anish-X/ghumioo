import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { ArrowRight, Bell, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { accountRobots } from "@/components/accounts/account-layout";
import { PrivateLink } from "@/components/authenticated/private-link";
import { WorkspaceMetrics } from "@/components/authenticated/workspace-metrics";
import { OpportunityTime, opportunityCategoryName } from "@/components/opportunities/details";
import { OpportunityStatus, expiringQuotationWindow } from "@/components/supplier-onboarding/activity-queue";
import { opportunitiesPath } from "@/features/opportunities/contract";
import { quotationPath, supplierQuotationsPath } from "@/features/quotations/contract";
import { supplierPath } from "@/features/supplier-onboarding/application";
import { protectedPage } from "@/server/auth/protected-page";
import { supplierListingDraftsEnabled } from "@/server/listings/supplier-drafts";
import { readPendingAvailability, fixtureAcceptanceEnabled } from "@/server/quotations/acceptance";
import { readSupplierActivity } from "@/server/opportunities/supplier";
import { readSupplierWorkspace } from "@/server/supplier-onboarding/workspaces";

export const metadata: Metadata = { title: "Supplier workspace · Ghumioo", robots: accountRobots };

export default async function SupplierOverview({ params }: PageProps<"/supplier/[id]">) {
  const [{ id }, requestHeaders] = await Promise.all([params, headers()]);
  const path = supplierPath(id);
  const opportunities = opportunitiesPath(id);
  const quotations = supplierQuotationsPath(id);
  const { org, role, details, verification, eligibility } = await protectedPage(readSupplierWorkspace(requestHeaders, id), path);
  const [activity, pending] = role !== "member" ? await protectedPage(Promise.all([
    readSupplierActivity(requestHeaders, id), readPendingAvailability(requestHeaders, id),
  ]), path) : [null, []] as const;
  const now = activity ? +activity.checkedAt : 0;
  const rows = activity?.rows ?? [];
  const nextPackage = rows.find(({ isPackage, packageDecision }) => isPackage &&
    (packageDecision === undefined || packageDecision === "Availability requested"));
  const submitted = rows.flatMap(({ quotation }) => quotation?.latest?.status === "Submitted" ? [quotation.latest] : []);
  const metrics = [
    { title: "New opportunities", total: rows.filter(({ quotation }) => !quotation).length, detail: "Awaiting a quotation draft", href: `${opportunities}?status=none` },
    { title: "Active opportunities", total: rows.length, detail: "Open for this organization", href: opportunities },
    { title: "Draft quotations", total: rows.filter(({ quotation }) => quotation?.hasDraft).length, detail: "Private to this organization", href: `${quotations}?status=draft` },
    { title: "Submitted quotations", total: submitted.length, detail: "Current offers", href: `${quotations}?status=submitted` },
    { title: "Expiring quotations", total: submitted.filter(({ validUntil }) => +validUntil - now <= expiringQuotationWindow).length, detail: "Within the next 24 hours", href: `${quotations}?status=expiring` },
  ];
  const recent = rows.map(({ id: grantId, projection, quotation, sharedAt }) => {
    const latest = quotation?.latest;
    const date = quotation?.hasDraft ? quotation.updatedAt : latest?.withdrawnAt ?? latest?.submittedAt ?? sharedAt;
    const title = quotation?.hasDraft ? latest ? "Revision draft updated" : "Quotation draft updated"
      : latest?.withdrawnAt ? "Quotation withdrawn" : latest ? "Quotation submitted" : "Opportunity shared";
    return { id: grantId, date, title, category: projection.category, href: quotation ? quotationPath(id, grantId) : `${opportunities}/${grantId}` };
  }).sort((a, b) => +b.date - +a.date).slice(0, 6);

  const ready = verification === "verified" && eligibility === "eligible" && Boolean(details?.profiles?.length);
  return <section className="min-w-0 space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3 border-b pb-4">
      <div className="min-w-0 space-y-1">
        <h1 className="wrap-anywhere text-title font-bold tracking-tight">{org.display_name}</h1>
        <p className="text-label text-muted-foreground">{role === "member"
          ? "Review this organization’s business profile and your team access."
          : "Manage requests and quotations for this business."}</p>
      </div>
      {activity?.available && <Button asChild size="sm" className="min-h-touch">
        <PrivateLink href={opportunities}>Open opportunities <ArrowRight aria-hidden /></PrivateLink>
      </Button>}
    </header>
    {nextPackage && <section aria-labelledby="workspace-packages" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/40 p-4">
      <div className="min-w-0 space-y-1">
        <h2 id="workspace-packages" className="text-card-title font-title">Complete trip packages</h2>
        <p className="text-label text-muted-foreground">Review the shared itinerary and quote its services together.</p>
      </div>
      <Button asChild variant="outline" size="sm" className="min-h-touch">
        <PrivateLink href={quotationPath(id, nextPackage.id)}>Open package quotation <ArrowRight aria-hidden /></PrivateLink>
      </Button>
    </section>}
    {activity?.available && fixtureAcceptanceEnabled() && pending.length > 0 && <section aria-labelledby="workspace-availability" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/25 bg-warning-surface p-4">
      <div className="flex min-w-0 items-start gap-3">
        <Bell aria-hidden className="mt-0.5 size-5 shrink-0 text-link" />
        <div>
          <h2 id="workspace-availability" className="text-card-title font-title">Availability requests</h2>
          <p className="text-label text-muted-foreground">{pending.length} {pending.length === 1 ? "request awaits" : "requests await"} your response.</p>
        </div>
      </div>
      <PrivateLink href={`${path}/notifications#availability-inbox`} className="focus-ring inline-flex min-h-touch items-center gap-2 text-label font-semibold text-link">Review availability requests <ArrowRight aria-hidden className="size-4" /></PrivateLink>
    </section>}
    {activity?.available && <WorkspaceMetrics label="Opportunity and quotation counts" metrics={metrics} />}
    {activity && !activity.available && <section className="rounded-xl border bg-card p-4">
      <h2 className="text-card-title font-title">Opportunity and quotation access is closed</h2>
      <p className="mt-1 text-label text-muted-foreground">This environment keeps traveller request sharing closed.</p>
    </section>}
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
      <section id="verification-and-eligibility" className="scroll-mt-6 min-w-0 space-y-3 rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex items-center gap-2 border-b pb-3">
          <ShieldCheck className="size-5 shrink-0 text-link" aria-hidden />
          <h2 className="text-card-title font-title">Verification and eligibility</h2>
        </div>
        <dl className="space-y-2 text-label">
          <div className="flex flex-wrap items-center justify-between gap-2"><dt>Business verification</dt>
            <dd><OpportunityStatus status={verification === "verified" ? "Verified" : verification === "pending" ? "Pending" : "Rejected"} /></dd></div>
          <div className="flex flex-wrap items-center justify-between gap-2"><dt>Commercial eligibility</dt>
            <dd><OpportunityStatus status={eligibility === "eligible" ? "Eligible" : "Ineligible"} /></dd></div>
        </dl>
        {ready ? <p className="text-label text-muted-foreground">Your approved service coverage determines which trips can be shared with you.</p>
          : <ul className="list-disc space-y-1 pl-4 text-label text-muted-foreground">
            {verification !== "verified" && <li>{verification === "pending" ? "Wait for platform operations to complete business verification." : "Contact support for help with your business verification."}</li>}
            {eligibility !== "eligible" && <li>Contact support to review your commercial eligibility.</li>}
            {!details?.profiles?.length && <li>Review your business profile for approved category and destination coverage.</li>}
          </ul>}
        <Link id="business-profile" href={`${path}/business`} prefetch={false} className="focus-ring inline-flex min-h-touch items-center gap-1 text-label font-semibold text-link">View business profile <ArrowRight aria-hidden className="size-4" /></Link>
        {role !== "member" && verification === "verified" && eligibility === "eligible" &&
          supplierListingDraftsEnabled(details?.categories ?? []) && (
          <div><PrivateLink href={`${path}/listings`} className="focus-ring inline-flex min-h-touch items-center gap-1 text-label font-semibold text-link">Manage listing drafts <ArrowRight aria-hidden className="size-4" /></PrivateLink></div>
        )}
      </section>
      {activity?.available && <section className="min-w-0 rounded-xl border bg-card p-4 sm:p-5" aria-labelledby="recent-activity">
        <h2 id="recent-activity" className="border-b pb-3 text-card-title font-title">Recent activity</h2>
        {recent.length ? <ul className="divide-y">
          {recent.map(({ id, date, title, category, href }) => <li key={id}>
            <Link href={href} prefetch={false} className="focus-ring flex min-h-touch flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md py-2.5 text-label hover:text-link">
              <span className="min-w-0"><strong>{title}</strong><span className="block text-xs text-muted-foreground">{opportunityCategoryName(category)}</span></span>
              <span className="text-xs text-muted-foreground"><OpportunityTime date={date} /></span>
            </Link>
          </li>)}
        </ul> : <p className="pt-3 text-label text-muted-foreground">Shared opportunities and quotation updates will appear here.</p>}
      </section>}
    </div>
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
      <div className="min-w-0">
        <h2 className="text-card-title font-title">Team and permissions</h2>
        <p className="text-label text-muted-foreground">Your role is <span className="capitalize">{role}</span>.</p>
      </div>
      <Button asChild variant="outline" size="sm" className="min-h-touch max-w-full whitespace-normal text-left">
        <Link href={`${path}/team`} prefetch={false}>View team and permissions <ArrowRight aria-hidden /></Link>
      </Button>
    </section>
  </section>;
}
