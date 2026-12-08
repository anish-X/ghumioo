import type { Metadata } from "next";
import { headers } from "next/headers";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { PrivateLink } from "@/components/authenticated/private-link";
import { SelectionSummary } from "@/components/quotations/customer-selection";
import { QuotationComparisonLine } from "@/components/quotations/customer-comparison";
import { comparisonStatusCopy, customerComparisonPath } from "@/features/quotations/customer-comparison";
import { requestsPath } from "@/features/travel-requests/planning";
import { protectedPage } from "@/server/auth/protected-page";
import { readCustomerComparison } from "@/server/quotations/customer-comparison";

import { TripReviewLink } from "@/components/quotations/trip-review";
import { fixtureAcceptanceEnabled } from "@/server/quotations/acceptance";

export const metadata: Metadata = { title: "Compare anonymous offers · Ghumioo", robots: accountRobots };

export default async function CompareQuotationsPage({ params, searchParams }: PageProps<"/account/travel-requests/[id]/quotations">) {
  const [{ id }, query, requestHeaders] = await Promise.all([params, searchParams, headers()]);
  const path = customerComparisonPath(id);
  const { count, lines, status, revision, summary } = await protectedPage(readCustomerComparison(requestHeaders, id), path);
  const highestFirst = query.sort === "price-high";
  const progress = comparisonStatusCopy[status];

  return (
    <AccountPanel title="Compare anonymous offers" wide>
      <nav aria-label="Travel request actions" className="flex flex-wrap items-center justify-between gap-2">
        <PrivateLink href={`${requestsPath}/${id}`} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Back to travel request</PrivateLink>
        {fixtureAcceptanceEnabled() && <TripReviewLink request={id} variant="outline" />}
      </nav>
      <section className={count ? "space-y-1" : "space-y-2 rounded-xl border bg-muted p-4"} aria-labelledby="comparison-progress">
        <h2 id="comparison-progress" className="text-card-title font-title">{count} current {count === 1 ? "offer" : "offers"}</h2>
        {count ? <p className="text-label text-muted-foreground">Compare prices and terms within each service.</p> : <>
          <span className="text-label font-semibold">{progress.label}</span>
          <p className="text-label text-muted-foreground">{progress.message}</p>
        </>}
      </section>
      <SelectionSummary summary={summary} />
      {count > 0 && <nav aria-label="Sort quotations by total price" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label">
        <span className="font-semibold">Total price per service</span>
        <a aria-current={!highestFirst ? "true" : undefined} href={path}
          className={`focus-ring inline-flex min-h-11 items-center rounded-lg border px-3 ${!highestFirst ? "bg-muted font-semibold" : "text-link"}`}>Lowest first</a>
        <a aria-current={highestFirst ? "true" : undefined} href={`${path}?sort=price-high`}
          className={`focus-ring inline-flex min-h-11 items-center rounded-lg border px-3 ${highestFirst ? "bg-muted font-semibold" : "text-link"}`}>Highest first</a>
      </nav>}
      {lines.map((line) =>
        <QuotationComparisonLine key={line.category} requestId={id} revision={revision} line={line} highestFirst={highestFirst} closed={status === "closed"} />)}
    </AccountPanel>
  );
}
