import { headers } from "next/headers";
import Link from "next/link";
import { z } from "zod";
import { OperatorAmbiguousResolver } from "@/components/notifications/operator-ambiguous-resolver";
import {
  OperationsPage,
  OperationsPageLinks,
  OperationsPanel,
  operationLink,
} from "@/components/operations/layout";
import {
  notificationChannels,
  notificationStates,
  type NotificationChannel,
  type NotificationState,
} from "@/features/notifications/contract";
import { protectedPage } from "@/server/auth/protected-page";
import {
  notificationOperationsPath,
  readOperatorNotificationDashboard,
  readOperatorNotificationJobDetail,
} from "@/server/notifications/diagnostics";

function readable(value: string | null): string {
  if (!value) return "—";
  return value.replaceAll("_", " ");
}

function formatNpt(date: Date | null): string {
  if (!date) return "—";
  return `${new Date(date).toLocaleString("en-US", {
    timeZone: "Asia/Kathmandu",
    dateStyle: "medium",
    timeStyle: "medium",
  })} NPT`;
}

function toneClass(tone: "neutral" | "info" | "success" | "warning" | "danger"): string {
  switch (tone) {
    case "success":
      return "border border-emerald-200 bg-emerald-50 text-emerald-800";
    case "warning":
      return "border border-amber-200 bg-amber-50 text-amber-900";
    case "danger":
      return "border border-red-200 bg-red-50 text-red-800";
    case "info":
      return "border border-blue-200 bg-blue-50 text-blue-900";
    default:
      return "border border-border bg-muted text-foreground";
  }
}

function buildFilterUrl(
  params: Record<string, string | number | undefined>,
  overrides: Record<string, string | number | undefined> = {},
): string {
  const merged = { ...params, ...overrides };
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) {
    if (value !== undefined && value !== "") {
      query.set(key, String(value));
    }
  }
  const str = query.toString();
  return str ? `${notificationOperationsPath}?${str}` : notificationOperationsPath;
}

export default async function OperatorNotificationDashboard({
  searchParams,
}: PageProps<"/operations/foundation/notifications">) {
  const [rawParams, requestHeaders] = await Promise.all([searchParams, headers()]);
  const pick = (key: string) => {
    const val = rawParams[key];
    return typeof val === "string" && val.trim() ? val.trim() : undefined;
  };

  const selectedJobId = pick("job");
  const channelParam = pick("channel");
  const stateParam = pick("state");
  const organizationId = pick("organizationId");
  const opportunityId = pick("opportunityId");
  const sinceHours = pick("sinceHours");
  const reason = pick("reason");
  const providerName = pick("providerName");
  const deliveryMode = pick("deliveryMode");
  const page = pick("page");

  const validChannel = notificationChannels.includes(channelParam as NotificationChannel)
    ? (channelParam as NotificationChannel)
    : undefined;
  const validState = notificationStates.includes(stateParam as NotificationState)
    ? (stateParam as NotificationState)
    : undefined;
  const validOrgId = organizationId && z.uuid().safeParse(organizationId).success ? organizationId : undefined;
  const validOppId = opportunityId && z.uuid().safeParse(opportunityId).success ? opportunityId : undefined;
  const validProvider =
    providerName === "simulated-resend" || providerName === "simulated-sparrow-sms" ? providerName : undefined;
  const validDeliveryMode = deliveryMode === "local_simulated" ? deliveryMode : undefined;

  const dashboard = await protectedPage(
    readOperatorNotificationDashboard(requestHeaders, {
      channel: validChannel,
      state: validState,
      organizationId: validOrgId,
      opportunityId: validOppId,
      sinceHours: sinceHours ? Number(sinceHours) : undefined,
      reason,
      providerName: validProvider,
      deliveryMode: validDeliveryMode,
      page: page ? Number(page) : 1,
      pageSize: 20,
    }),
    notificationOperationsPath,
  );

  const selectedDetail =
    selectedJobId && z.uuid().safeParse(selectedJobId).success
      ? await readOperatorNotificationJobDetail(requestHeaders, selectedJobId).catch(() => null)
      : null;

  const currentQuery = {
    channel: dashboard.filters.channel,
    state: dashboard.filters.state,
    organizationId: dashboard.filters.organizationId,
    opportunityId: dashboard.filters.opportunityId,
    sinceHours: dashboard.filters.sinceHours,
    reason: dashboard.filters.reason,
    providerName: dashboard.filters.providerName,
    deliveryMode: dashboard.filters.deliveryMode,
  };

  const { snapshot } = dashboard;

  return (
    <OperationsPage
      title="Notification operations"
      intro="Privacy-safe Stage 1 monitoring and audited resolution for durable asynchronous supplier notifications. Raw destinations, OTPs, message bodies, and customer details are never exposed here."
    >
      {/* Stage 1 Local Simulation Banner */}
      <OperationsPanel className="border-amber-300 bg-amber-50/70 text-amber-950">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-semibold">
              {dashboard.localSimulationActive
                ? "Stage 1 Local Simulation — Live Provider Delivery Disabled"
                : "Stage 1 Simulation Gate Closed — Live Provider Delivery Disabled"}
            </p>
            <p className="text-xs leading-relaxed text-amber-900">
              Provider acceptance counts represent isolated local simulator acceptance only, never confirmed live
              email or handset SMS delivery.
            </p>
          </div>
          <span className="inline-flex shrink-0 self-start rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold">
            {dashboard.capabilities.canResolveAmbiguous ? "Inspect + Resolve" : "Inspect only"}
          </span>
        </div>
      </OperationsPanel>

      {/* Operational Overview Metrics */}
      <OperationsPanel className="space-y-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
          <h2 className="text-card-title font-title">Queue and worker overview</h2>
          <p className="text-xs text-muted-foreground">Snapshot: {formatNpt(snapshot.checkedAt)}</p>
        </div>

        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "Pending", value: snapshot.countsByState.PENDING },
            { label: "Claimed", value: snapshot.countsByState.CLAIMED },
            { label: "Dispatching", value: snapshot.countsByState.DISPATCHING },
            { label: "Retries / deferred", value: snapshot.countsByState.RETRY_SCHEDULED },
            { label: "Simulated accepted", value: snapshot.countsByState.PROVIDER_ACCEPTED },
            { label: "Suppressed", value: snapshot.countsByState.SUPPRESSED },
            { label: "Failed terminally", value: snapshot.countsByState.FAILED_TERMINAL },
            { label: "Ambiguous (quarantined)", value: snapshot.countsByState.AMBIGUOUS },
          ].map((metric) => (
            <div key={metric.label} className="rounded-lg border bg-background p-3">
              <dt className="text-xs text-muted-foreground">{metric.label}</dt>
              <dd className="mt-1 text-xl font-bold tracking-tight text-foreground">{metric.value}</dd>
            </div>
          ))}
        </dl>

        <div className="grid gap-3 border-t pt-3 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs text-muted-foreground">Pending intents &amp; due retries</p>
            <p className="font-semibold">
              {snapshot.pendingIntents} pending intents · {snapshot.dueRetryJobs} due retries
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Oldest pending queue age</p>
            <p className="font-semibold">
              {snapshot.oldestPendingAgeSeconds !== null ? `${snapshot.oldestPendingAgeSeconds}s` : "Queue empty"}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Channel totals (Email / SMS)</p>
            <p className="font-semibold">
              Email: {snapshot.channelSummary.email.total} ({snapshot.channelSummary.email.accepted} sim-accepted) ·
              SMS: {snapshot.channelSummary.sms.total} ({snapshot.channelSummary.sms.accepted} sim-accepted)
            </p>
          </div>
        </div>

        {/* Worker heartbeats */}
        <div className="space-y-2 border-t pt-3">
          <h3 className="text-sm font-semibold text-foreground">Worker heartbeats</h3>
          {!snapshot.workers.length ? (
            <p className="text-label text-muted-foreground">No notification worker heartbeats recorded yet.</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {snapshot.workers.map((worker) => (
                <li
                  key={worker.workerId}
                  className="flex flex-col gap-1 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-0.5">
                    <p className="font-semibold text-foreground">
                      {worker.workerId}{" "}
                      <span className="rounded bg-muted px-1.5 py-0.5 font-normal uppercase">{worker.status}</span>
                    </p>
                    <p className="text-muted-foreground">
                      Processed {worker.processedCount} · Accepted {worker.acceptedCount} · Suppressed{" "}
                      {worker.suppressedCount} · Retried {worker.retriedCount} · Failed {worker.failedCount} ·
                      Ambiguous {worker.ambiguousCount}
                    </p>
                  </div>
                  <p className="text-muted-foreground">Last heartbeat: {formatNpt(worker.lastHeartbeatAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </OperationsPanel>

      {/* Selected Job Inspection & Ambiguous Resolution */}
      {selectedDetail && (
        <OperationsPanel className="space-y-4 border-brand-navy/30">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <h2 className="text-card-title font-title">
                Job inspection · {selectedDetail.job.channel.toUpperCase()}
              </h2>
              <p className="wrap-anywhere font-mono text-xs text-muted-foreground">
                Job {selectedDetail.job.id} · Org {selectedDetail.job.organizationName} (
                {selectedDetail.job.organizationId})
              </p>
            </div>
            <Link href={buildFilterUrl(currentQuery)} prefetch={false} className={operationLink}>
              Close inspection
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded px-2.5 py-0.5 text-xs font-semibold ${toneClass(selectedDetail.job.statusTone)}`}>
              {selectedDetail.job.statusLabel}
            </span>
            <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium">
              Mode: {selectedDetail.job.deliveryMode}
            </span>
            <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium">
              Attempts: {selectedDetail.job.attemptCount}/{selectedDetail.job.maxAttempts}
            </span>
            <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium">
              Fencing token: {selectedDetail.job.fencingToken}
            </span>
          </div>

          <dl className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">Opportunity ID</dt>
              <dd className="wrap-anywhere font-mono font-medium">{selectedDetail.job.opportunityId}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Policy / Template</dt>
              <dd className="wrap-anywhere font-medium">
                {selectedDetail.job.matchPolicy} · {selectedDetail.job.templateKey}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Provider / Reference</dt>
              <dd className="wrap-anywhere font-mono font-medium">
                {selectedDetail.job.providerName ?? "—"} / {selectedDetail.job.providerRef ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Sanitized suppression / failure reason</dt>
              <dd className="font-medium">
                {readable(selectedDetail.job.suppressionReason ?? selectedDetail.job.lastFailureCode)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Next attempt / Expiration</dt>
              <dd className="font-medium">
                {formatNpt(selectedDetail.job.nextAttemptAt)} · Expires {formatNpt(selectedDetail.job.expiresAt)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Correlation ID</dt>
              <dd className="wrap-anywhere font-mono font-medium">{selectedDetail.job.correlationId}</dd>
            </div>
          </dl>

          {selectedDetail.job.state === "AMBIGUOUS" && (
            <OperatorAmbiguousResolver
              jobId={selectedDetail.job.id}
              channel={selectedDetail.job.channel}
              fencingToken={selectedDetail.job.fencingToken}
              canResolveAmbiguous={selectedDetail.capabilities.canResolveAmbiguous}
              canResendAmbiguousEmail={selectedDetail.job.canResendAmbiguousEmail}
            />
          )}

          <div className="space-y-2 border-t pt-3">
            <h3 className="text-sm font-semibold text-foreground">
              Sanitized attempt history ({selectedDetail.job.attempts.length})
            </h3>
            {!selectedDetail.job.attempts.length ? (
              <p className="text-label text-muted-foreground">No attempt records yet.</p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {selectedDetail.job.attempts.map((attempt, index) => (
                  <li key={`${attempt.attemptNumber}-${attempt.fencingToken}-${index}`} className="space-y-1 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-foreground">
                        Attempt #{attempt.attemptNumber} · {attempt.outcome} · {attempt.providerName}{" "}
                        {attempt.simulated ? "(simulated)" : ""}
                      </p>
                      <span className="font-mono text-muted-foreground">fence={attempt.fencingToken}</span>
                    </div>
                    <p className="text-muted-foreground">
                      Worker: {attempt.workerId}
                      {attempt.failureCode ? ` · Code: ${readable(attempt.failureCode)}` : ""}
                      {attempt.providerRef ? ` · Ref: ${attempt.providerRef}` : ""}
                      {attempt.durationMs !== null ? ` · ${attempt.durationMs}ms` : ""}
                    </p>
                    <p className="text-muted-foreground">
                      Started: {formatNpt(attempt.startedAt)}
                      {attempt.completedAt ? ` · Completed: ${formatNpt(attempt.completedAt)}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </OperationsPanel>
      )}

      {/* Bounded Filters & Paginated Job List */}
      <OperationsPanel className="space-y-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
          <h2 className="text-card-title font-title">Notification jobs</h2>
          <p className="text-xs text-muted-foreground">
            Showing {dashboard.jobs.length} of {dashboard.totalMatchingJobs} matching jobs (page{" "}
            {dashboard.filters.page} of {dashboard.totalPages})
          </p>
        </div>

        <form method="GET" action={notificationOperationsPath} className="grid gap-3 rounded-lg border bg-background p-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <label htmlFor="filter-channel" className="text-xs font-semibold">
              Channel
            </label>
            <select
              id="filter-channel"
              name="channel"
              defaultValue={dashboard.filters.channel ?? ""}
              className="form-control h-10 w-full text-sm"
            >
              <option value="">All channels</option>
              <option value="email">Email</option>
              <option value="sms">SMS</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="filter-state" className="text-xs font-semibold">
              State
            </label>
            <select
              id="filter-state"
              name="state"
              defaultValue={dashboard.filters.state ?? ""}
              className="form-control h-10 w-full text-sm"
            >
              <option value="">All states</option>
              {notificationStates.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="filter-provider" className="text-xs font-semibold">
              Simulated provider
            </label>
            <select
              id="filter-provider"
              name="providerName"
              defaultValue={dashboard.filters.providerName ?? ""}
              className="form-control h-10 w-full text-sm"
            >
              <option value="">All providers</option>
              <option value="simulated-resend">simulated-resend</option>
              <option value="simulated-sparrow-sms">simulated-sparrow-sms</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="filter-hours" className="text-xs font-semibold">
              Time range
            </label>
            <select
              id="filter-hours"
              name="sinceHours"
              defaultValue={dashboard.filters.sinceHours ? String(dashboard.filters.sinceHours) : ""}
              className="form-control h-10 w-full text-sm"
            >
              <option value="">All time</option>
              <option value="1">Last 1 hour</option>
              <option value="24">Last 24 hours</option>
              <option value="168">Last 7 days</option>
              <option value="720">Last 30 days</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="filter-reason" className="text-xs font-semibold">
              Sanitized reason
            </label>
            <select
              id="filter-reason"
              name="reason"
              defaultValue={dashboard.filters.reason ?? ""}
              className="form-control h-10 w-full text-sm"
            >
              <option value="">Any reason</option>
              {dashboard.availableReasons.map((r) => (
                <option key={r} value={r}>
                  {readable(r)}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="filter-org" className="text-xs font-semibold">
              Organization UUID
            </label>
            <input
              id="filter-org"
              name="organizationId"
              type="text"
              defaultValue={dashboard.filters.organizationId ?? ""}
              placeholder="Optional UUID"
              className="form-control h-10 w-full text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="filter-opp" className="text-xs font-semibold">
              Opportunity UUID
            </label>
            <input
              id="filter-opp"
              name="opportunityId"
              type="text"
              defaultValue={dashboard.filters.opportunityId ?? ""}
              placeholder="Optional UUID"
              className="form-control h-10 w-full text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="filter-mode" className="text-xs font-semibold">
              Delivery mode
            </label>
            <select
              id="filter-mode"
              name="deliveryMode"
              defaultValue={dashboard.filters.deliveryMode ?? ""}
              className="form-control h-10 w-full text-sm"
            >
              <option value="">All modes</option>
              <option value="local_simulated">local_simulated</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
            <button
              type="submit"
              className="focus-ring inline-flex min-h-11 items-center justify-center rounded-md bg-brand-navy px-4 py-2 text-sm font-semibold text-white hover:bg-brand-navy/90"
            >
              Apply filters
            </button>
            <Link href={notificationOperationsPath} prefetch={false} className={operationLink}>
              Reset filters
            </Link>
          </div>
        </form>

        {!dashboard.jobs.length ? (
          <p className="text-label text-muted-foreground">No notification jobs match the current filters.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {dashboard.jobs.map((job) => (
              <li
                key={job.id}
                className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-muted px-2 py-0.5 text-xs font-semibold uppercase">
                      {job.channel}
                    </span>
                    <span className={`rounded px-2 py-0.5 text-xs font-semibold ${toneClass(job.statusTone)}`}>
                      {job.statusLabel}
                    </span>
                    <span className="text-xs font-semibold text-foreground">{job.organizationName}</span>
                  </div>
                  <p className="wrap-anywhere text-xs text-muted-foreground">
                    Job {job.id.slice(0, 8)} · Opportunity {job.opportunityId.slice(0, 8)} · Attempts{" "}
                    {job.attemptCount}/{job.maxAttempts} · Mode {job.deliveryMode}
                    {job.providerName ? ` · ${job.providerName}` : ""}
                    {job.suppressionReason ? ` · Suppressed: ${readable(job.suppressionReason)}` : ""}
                    {job.lastFailureCode ? ` · Code: ${readable(job.lastFailureCode)}` : ""}
                  </p>
                  <p className="text-xs text-muted-foreground">Updated: {formatNpt(job.updatedAt)}</p>
                </div>
                <div className="shrink-0">
                  <Link
                    href={buildFilterUrl(currentQuery, { page: dashboard.filters.page, job: job.id })}
                    prefetch={false}
                    className={operationLink}
                    aria-label={`Inspect job ${job.id.slice(0, 8)} (${job.channel})`}
                  >
                    Inspect job
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}

        <OperationsPageLinks
          label="Notification job pagination"
          previous={
            dashboard.filters.page > 1
              ? buildFilterUrl(currentQuery, { page: dashboard.filters.page - 1 })
              : undefined
          }
          next={
            dashboard.filters.page < dashboard.totalPages
              ? buildFilterUrl(currentQuery, { page: dashboard.filters.page + 1 })
              : undefined
          }
        />
      </OperationsPanel>
    </OperationsPage>
  );
}
