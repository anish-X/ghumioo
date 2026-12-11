import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ConfirmAction } from "@/components/authenticated/confirm-action";
import { MutationForm } from "@/components/accounts/mutation-form";
import { OperatorLocationReview } from "@/components/geographic-matching/operator-location-review";
import { opportunityCategoryName } from "@/components/opportunities/details";
import { OperationsPage, OperationsPanel } from "@/components/operations/layout";
import { isPackageMatchingPolicy, isRetryableMatchingPolicy, isServiceMatchingPolicy } from "@/features/geographic-matching/policy";
import { opportunityCategory } from "@/features/opportunities/contract";
import { serviceLocationLabels } from "@/features/geographic-matching/service-location";
import { protectedPage } from "@/server/auth/protected-page";
import { retryFixtureJob, revokeGeographicLocation } from "@/server/geographic-matching/actions";
import { readOperatorLocationQueue } from "@/server/geographic-matching/locations";
import { activeMatchingRuntime } from "@/server/geographic-matching/policy";
import { geographicOperationsPath, readGeographicOperations } from "@/server/geographic-matching/workspaces";

const readable = (value: string) => value.replaceAll("_", " ");

export default async function GeographicFixtureOperations({ searchParams }: PageProps<"/operations/foundation/geographic-matching">) {
  const [{ run }, requestHeaders] = await Promise.all([searchParams, headers()]);
  if (run !== undefined && !z.uuid().safeParse(run).success) notFound();
  const id = typeof run === "string" ? run : undefined;
  const matchingActive = Boolean(activeMatchingRuntime());

  const [queue, fixtureOps] = await Promise.all([
    protectedPage(readOperatorLocationQueue(requestHeaders), geographicOperationsPath),
    matchingActive
      ? readGeographicOperations(requestHeaders, id).catch(() => null)
      : Promise.resolve(null),
  ]);

  return (
    <OperationsPage
      title={id ? "Match run details" : "Geographic location verification"}
      intro={
        fixtureOps
          ? fixtureOps.mode === "automatic"
            ? "Review supplier operating locations, Nepal reference localities, and automatic geographic match runs."
            : "Review supplier operating locations, Nepal reference localities, and shadow geographic match runs."
          : "Inspect and verify supplier operating locations and Nepal geographic reference localities."
      }
    >
      {id && (
        <Link href={geographicOperationsPath} prefetch={false} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">
          Back to geographic operations
        </Link>
      )}

      {!id && (
        <OperationsPanel>
          <OperatorLocationReview
            submissions={queue.submissions}
            referencePlaces={queue.referencePlaces}
            readinessSummary={queue.readinessSummary}
            imports={queue.imports}
          />
        </OperationsPanel>
      )}

      {fixtureOps && (
        <>
          {!id && (
            <OperationsPanel className="space-y-2">
              <h2 className="text-card-title font-title">Fixture location summary</h2>
              <p className="text-label">
                {fixtureOps.coverage?.approved ?? 0} approved · {fixtureOps.coverage?.pending ?? 0} pending · {fixtureOps.coverage?.revoked ?? 0} revoked
              </p>
              {fixtureOps.locations.length > 0 && (
                <details className="space-y-2 rounded-lg border p-3">
                  <summary className="focus-ring inline-flex min-h-11 cursor-pointer items-center font-semibold">
                    Fixture operating locations
                  </summary>
                  <ul className="divide-y">
                    {fixtureOps.locations.map((location) => (
                      <li key={location.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-label">
                        <span>
                          {location.locality} · Revision {location.revision} · {location.status}
                        </span>
                        {location.status === "Approved" && (
                          <ConfirmAction
                            label="Revoke location"
                            confirm="Revoke fixture location"
                            description="The branch and opportunities issued from it will become unavailable."
                            action={revokeGeographicLocation.bind(null, location.id)}
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </OperationsPanel>
          )}
          <OperationsPanel className="space-y-3">
            <h2 className="text-card-title font-title">{id ? "Service and eligibility" : "Match runs"}</h2>
            {!fixtureOps.jobs.length ? (
              <p className="text-label text-muted-foreground">No matching jobs have been recorded.</p>
            ) : (
              <ul className="divide-y">
                {fixtureOps.jobs.map((job) => {
                  const category = opportunityCategory.safeParse(job.category).data;
                  const servicePolicy = isServiceMatchingPolicy(job.policy);
                  const packagePolicy = isPackageMatchingPolicy(job.policy);
                  const serviceAnchor = servicePolicy || packagePolicy;
                  const retryable = isRetryableMatchingPolicy(job.policy);
                  return (
                    <li key={job.id} className="space-y-2 py-3">
                      <h3 className="font-semibold">
                        {category ? opportunityCategoryName(category) : "Requested service"} · {readable(job.status)}
                      </h3>
                      <p className="text-label text-muted-foreground">
                        Run {job.id.slice(0, 8)} · {job.mode} · {job.policy}
                      </p>
                      <p className="text-label">
                        {packagePolicy ? "Trip starting location" : servicePolicy && category ? serviceLocationLabels[category] : "Historical trip origin"} · {job.locality ?? "Unresolved"}
                      </p>
                      <p className="text-label">
                        {serviceAnchor ? job.service : job.origin} eligible suppliers · {job.issued} issued
                        {id && <> · {job.skipped} skipped after revalidation</>}
                        {!serviceAnchor && <> · {job.alternate} historical shadow candidates</>}
                      </p>
                      {job.reason && <p className="text-label">{readable(job.reason)}</p>}
                      {!id && (
                        <Link
                          href={`${geographicOperationsPath}?run=${job.id}`}
                          prefetch={false}
                          className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link"
                          aria-label={`View match run details for ${category ? opportunityCategoryName(category) : "service"} ${job.id.slice(0, 8)}`}
                        >
                          View match run details
                        </Link>
                      )}
                      {job.status === "failed" && retryable && (
                        <MutationForm action={retryFixtureJob.bind(null, job.id)} label="Retry match" />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </OperationsPanel>
          <OperationsPanel className="space-y-2">
            <h2 className="text-card-title font-title">Notification delivery states</h2>
            {fixtureOps.delivery.length ? (
              <ul className="grid gap-2 sm:grid-cols-2">
                {fixtureOps.delivery.map((row) => (
                  <li key={`${row.channel}:${row.state}`} className="text-label">
                    {readable(row.channel)} · {readable(row.state)} · {row.count}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-label text-muted-foreground">No delivery records yet.</p>
            )}
          </OperationsPanel>
        </>
      )}
    </OperationsPage>
  );
}
