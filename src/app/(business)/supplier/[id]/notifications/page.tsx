import { headers } from "next/headers";
import { Bell, CalendarCheck } from "lucide-react";
import { AccountPanel } from "@/components/accounts/account-layout";
import { MutationForm } from "@/components/accounts/mutation-form";
import { PrivateLink } from "@/components/authenticated/private-link";
import { SupplierNotificationSettings } from "@/components/notifications/supplier-notification-settings";
import { OpportunityTime, opportunityCategoryName } from "@/components/opportunities/details";
import { selectionDates } from "@/components/quotations/trip-review";
import { opportunitiesPath } from "@/features/opportunities/contract";
import { quotationPath } from "@/features/quotations/contract";
import { FoundationError } from "@/server/auth/authorization";
import { protectedPage } from "@/server/auth/protected-page";
import { updateFixtureInbox } from "@/server/geographic-matching/actions";
import { opportunityNotice } from "@/server/geographic-matching/notices";
import { readMarketplaceInbox } from "@/server/geographic-matching/workspaces";
import { readSupplierNotificationManagement } from "@/server/notifications/management";
import { readPendingAvailability } from "@/server/quotations/acceptance";

export default async function SupplierNotifications({ params }: PageProps<"/supplier/[id]/notifications">) {
  const { id } = await params;
  const request = await headers();
  const management = await protectedPage(
    readSupplierNotificationManagement(request, id),
    `/supplier/${id}/notifications`,
  );

  // Inbox and pending availability require an active organization; suspended orgs
  // still render the read-only notification management view above.
  const [inbox, pending] =
    management.organizationStatus === "active"
      ? await Promise.all([
          readMarketplaceInbox(request, id).catch((error: unknown) => {
            if (error instanceof FoundationError && error.code === "missing") {
              return { notices: [], preferences: { email: true, sms: true } };
            }
            throw error;
          }),
          readPendingAvailability(request, id).catch((error: unknown) => {
            if (error instanceof FoundationError && error.code === "missing") {
              return [];
            }
            throw error;
          }),
        ])
      : [{ notices: [], preferences: { email: true, sms: true } }, []];

  const { notices } = inbox;
  const unread = notices.filter((notice) => !notice.read).length;

  return (
    <AccountPanel
      title="Opportunity notifications"
      intro="Review opportunity inbox updates, manage personal delivery preferences, and configure your organization's primary SMS recipient."
      wide
    >
      {pending.length > 0 && (
        <section aria-labelledby="availability-inbox" className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
          <h2 id="availability-inbox" className="flex items-center gap-2 text-card-title font-title">
            <CalendarCheck aria-hidden className="size-5 text-link" /> Availability requests
          </h2>
          <ul className="divide-y">
            {pending.map(({ opportunity, category, dates }) => (
              <li key={opportunity} className="py-2">
                <p className="text-label">
                  {opportunityCategoryName(category)} · {selectionDates(dates)}
                </p>
                <PrivateLink
                  href={quotationPath(id, opportunity)}
                  className="focus-ring inline-flex min-h-11 items-center font-semibold text-link"
                >
                  Review availability request
                </PrivateLink>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="notice-inbox" className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="notice-inbox" className="flex items-center gap-2 text-card-title font-title">
            <Bell aria-hidden className="size-5 text-link" /> In-app inbox
          </h2>
          <p className="text-label text-muted-foreground">
            {unread} unread of {notices.length} shown
          </p>
        </div>
        {!notices.length ? (
          <p className="text-label text-muted-foreground">You have no opportunity notifications.</p>
        ) : (
          <ul className="divide-y">
            {notices.map((notice) => (
              <li key={notice.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">
                    {!notice.opportunityId
                      ? "Opportunity closed"
                      : notice.read
                        ? "Travel opportunity"
                        : "New travel opportunity"}
                  </p>
                  {!notice.read && (
                    <span className="rounded-md bg-accent px-2 py-0.5 text-xs font-semibold text-link">
                      Unread
                    </span>
                  )}
                </div>
                <p className="text-label text-muted-foreground">
                  {notice.opportunityId ? opportunityNotice : "This opportunity is no longer available."}
                </p>
                <p className="text-label text-muted-foreground">
                  <OpportunityTime date={notice.createdAt} />
                </p>
                <div className="flex flex-wrap items-start gap-3">
                  {notice.opportunityId && (
                    <PrivateLink
                      className="focus-ring inline-flex min-h-11 items-center font-semibold text-link"
                      href={`${opportunitiesPath(id)}/${notice.opportunityId}`}
                    >
                      Open opportunity
                    </PrivateLink>
                  )}
                  {!notice.read && (
                    <MutationForm
                      action={updateFixtureInbox.bind(null, id, { kind: "read", id: notice.id })}
                      label="Mark as read"
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <SupplierNotificationSettings data={management} />
    </AccountPanel>
  );
}
