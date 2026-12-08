import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { NavigationMutationForm } from "@/components/accounts/navigation-mutation-form";
import { placeLabel } from "@/features/travel-requests/draft";
import { newRequestPath, requestsPath } from "@/features/travel-requests/planning";
import { withActor } from "@/server/auth/authorization";
import { protectedPage } from "@/server/auth/protected-page";
import { safeReturnPath } from "@/server/auth/return-path";
import { startRequest } from "@/server/travel-requests/actions";
import { planningSeed } from "@/server/travel-requests/seed";

export const metadata: Metadata = { title: "Start a private trip plan · Ghumioo", robots: accountRobots };

export default async function NewRequest({ searchParams }: PageProps<"/account/travel-requests/new">) {
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    if (["plan", "source", "origin", "destination", "fromDate", "fromTime", "passengers", "bags", "vehicle", "itinerary", "listing", "duration", "service", "budget"].includes(key) &&
        typeof value === "string" && value.length <= 100) params.set(key, value);
  }
  const next = safeReturnPath(`${newRequestPath}?${params}`);
  await protectedPage(withActor(await headers(), async () => undefined), next);
  const { draft, source } = planningSeed(raw);

  return (
    <AccountPanel title="Start a private trip plan" intro="Create a draft so you can save your itinerary and come back to it later.">
      {placeLabel(draft.destination) && <p className="text-body">Planning for <strong>{placeLabel(draft.destination)}</strong> · {draft.adults} {draft.adults === 1 ? "traveller" : "travellers"}</p>}
      {source === "bus-rentals" && <p className="text-body text-muted-foreground">Your charter preferences will carry into the draft. You can edit the route, timings and group needs.</p>}
      <NavigationMutationForm label="Create private draft" action={startRequest.bind(null, randomUUID(), next)} />
      <Link href={requestsPath} className="focus-ring text-label font-semibold text-link">Open my travel requests</Link>
    </AccountPanel>
  );
}
