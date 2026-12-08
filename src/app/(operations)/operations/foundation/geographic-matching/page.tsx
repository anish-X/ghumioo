import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ConfirmAction } from "@/components/authenticated/confirm-action";
import { MutationForm } from "@/components/accounts/mutation-form";
import { opportunityCategoryName } from "@/components/opportunities/details";
import { OperationsPage, OperationsPanel } from "@/components/operations/layout";
import { opportunityCategory } from "@/features/opportunities/contract";
import { serviceLocationLabels } from "@/features/geographic-matching/service-location";
import { protectedPage } from "@/server/auth/protected-page";
import { retryFixtureJob, revokeGeographicLocation } from "@/server/geographic-matching/actions";
import { geographicOperationsPath, readGeographicOperations } from "@/server/geographic-matching/workspaces";

const readable = (value: string) => value.replaceAll("_", " ");

export default async function GeographicFixtureOperations({ searchParams }: PageProps<"/operations/foundation/geographic-matching">) {
  const [{ run }, requestHeaders] = await Promise.all([searchParams, headers()]);
  if (run !== undefined && !z.uuid().safeParse(run).success) notFound();
  const id = typeof run === "string" ? run : undefined;
  const { jobs, delivery, coverage, locations, mode } = await protectedPage(readGeographicOperations(requestHeaders, id), geographicOperationsPath);
  return <OperationsPage title={id ? "Match run details" : "Geographic matching"} intro={mode === "automatic"
    ? "Automatic matching uses the verified service location for each line." : "Shadow matching records eligible suppliers for inspection."}>
    {id && <Link href={geographicOperationsPath} prefetch={false} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Back to geographic matching</Link>}
    {!id && <OperationsPanel className="space-y-2">
      <h2 className="text-card-title font-title">Operating location review</h2>
      <p className="text-label">{coverage?.approved ?? 0} approved · {coverage?.pending ?? 0} pending · {coverage?.revoked ?? 0} revoked</p>
      {locations.length > 0 && <details className="space-y-2 rounded-lg border p-3">
        <summary className="focus-ring inline-flex min-h-11 cursor-pointer items-center font-semibold">Review operating locations</summary>
        <ul className="divide-y">{locations.map(location => <li key={location.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-label">
          <span>{location.locality} · Revision {location.revision} · {location.status}</span>
          {location.status === "Approved" && <ConfirmAction label="Revoke location" confirm="Revoke fixture location"
            description="The branch and opportunities issued from it will become unavailable."
            action={revokeGeographicLocation.bind(null, location.id)} />}
        </li>)}</ul>
      </details>}
    </OperationsPanel>}
    <OperationsPanel className="space-y-3">
      <h2 className="text-card-title font-title">{id ? "Service and eligibility" : "Match runs"}</h2>
      {!jobs.length ? <p className="text-label text-muted-foreground">No matching jobs have been recorded.</p> :
        <ul className="divide-y">{jobs.map(job => {
          const category = opportunityCategory.safeParse(job.category).data;
          const servicePolicy = job.policy === "service-50000-wgs84-fixture-v2";
          return <li key={job.id} className="space-y-2 py-3">
            <h3 className="font-semibold">{category ? opportunityCategoryName(category) : "Requested service"} · {readable(job.status)}</h3>
            <p className="text-label text-muted-foreground">Run {job.id.slice(0, 8)} · {job.mode}</p>
            <p className="text-label">{servicePolicy && category ? serviceLocationLabels[category] : "Historical trip origin"} · {job.locality ?? "Unresolved"}</p>
            <p className="text-label">{servicePolicy ? job.service : job.origin} eligible suppliers · {job.issued} issued
              {id && <> · {job.skipped} skipped after revalidation</>}{!servicePolicy && <> · {job.alternate} historical shadow candidates</>}</p>
            {job.reason && <p className="text-label">{readable(job.reason)}</p>}
            {!id && <Link href={`${geographicOperationsPath}?run=${job.id}`} prefetch={false}
              className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link"
              aria-label={`View match run details for ${category ? opportunityCategoryName(category) : "service"} ${job.id.slice(0, 8)}`}>View match run details</Link>}
            {job.status === "failed" && servicePolicy && <MutationForm action={retryFixtureJob.bind(null, job.id)} label="Retry match" />}
          </li>;
        })}</ul>}
    </OperationsPanel>
    <OperationsPanel className="space-y-2">
      <h2 className="text-card-title font-title">Notification delivery states</h2>
      {delivery.length ? <ul className="grid gap-2 sm:grid-cols-2">{delivery.map(row => <li key={`${row.channel}:${row.state}`}
        className="text-label">{readable(row.channel)} · {readable(row.state)} · {row.count}</li>)}</ul> :
        <p className="text-label text-muted-foreground">No delivery records yet.</p>}
    </OperationsPanel>
  </OperationsPage>;
}
