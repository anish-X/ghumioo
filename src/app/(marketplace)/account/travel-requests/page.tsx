import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { Button } from "@/components/ui/button";
import { placeLabel } from "@/features/travel-requests/draft";
import { formatRequestBudget, newRequestPath, requestsPath, requestStatusLabels } from "@/features/travel-requests/planning";
import { formatTransportDate } from "@/features/catalogue/transport/search";
import { protectedPage } from "@/server/auth/protected-page";
import { listTravelRequests } from "@/server/travel-requests/requests";

export const metadata: Metadata = { title: "My travel requests · Ghumioo", robots: accountRobots };

const updated = new Intl.DateTimeFormat("en-NP", { dateStyle: "medium", timeZone: "Asia/Kathmandu" });

export default async function TravelRequestsPage() {
  const requests = await protectedPage(listTravelRequests(await headers()), requestsPath);
  const counts = { draft: 0, submitted: 0, cancelled: 0 };
  for (const request of requests) counts[request.status]++;
  return (
    <AccountPanel title="My travel requests" intro="Continue a private draft or check the status of a request.">
      <Button asChild><Link href={newRequestPath}>Start a trip plan</Link></Button>
      <dl className="grid grid-cols-3 gap-2 rounded-xl border p-3 sm:p-4">
        {Object.entries(counts).map(([status, count]) => (
          <div key={status} className="space-y-1">
            <dt className="text-label text-muted-foreground">{requestStatusLabels[status as keyof typeof counts]}</dt>
            <dd className="text-card-title font-title">{count}</dd>
          </div>
        ))}
      </dl>
      {requests.length ? <ul className="space-y-3">
        {requests.map(({ id, status, updatedAt, destination, departure, returnDate, duration, travellers, budgetMinor }) => (
          <li key={id} className="space-y-2 rounded-xl border p-4">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <h2 className="min-w-0 break-words text-card-title font-title">{placeLabel(destination) || "Untitled trip"}</h2>
              <p className="text-label font-semibold">{requestStatusLabels[status]}</p>
            </div>
            <p className="text-label text-muted-foreground">
              {departure ? formatTransportDate(departure) : "Flexible dates"}
              {returnDate ? ` – ${formatTransportDate(returnDate)}` : duration ? ` · ${duration} ${duration === 1 ? "day" : "days"}` : ""}
              {` · ${travellers} ${travellers === 1 ? "traveller" : "travellers"}`}
            </p>
            <p className="text-label">{budgetMinor ? formatRequestBudget(budgetMinor) : "Budget undecided"}</p>
            <p className="text-label text-muted-foreground">Updated {updated.format(updatedAt)}</p>
            <div className="flex flex-wrap gap-3">
              {status === "draft" && <Button asChild variant="outline"><Link href={`${requestsPath}/${id}/edit`}>Continue editing</Link></Button>}
              <Button asChild variant="link"><Link href={`${requestsPath}/${id}`}>View request</Link></Button>
            </div>
          </li>
        ))}
      </ul> : <p className="rounded-xl bg-muted p-4 text-body text-muted-foreground">You haven’t started a travel request yet. Create a private draft when you’re ready to plan.</p>}
    </AccountPanel>
  );
}
