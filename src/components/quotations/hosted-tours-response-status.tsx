import { OpportunityTime, opportunityCategoryName } from "@/components/opportunities/details";
import { consumerQuotationCategories } from "@/config/category-capabilities";
import type { HostedToursResponse } from "@/server/quotations/hosted-tours-traveller-response";

export function HostedToursResponseStatus({ response }: { response: HostedToursResponse }) {
  const message = {
    pending: response.kind === "reconfirmation" ? "Availability reconfirmation requested" : "Follow-up requested",
    acknowledged: "The supplier acknowledged the follow-up",
    confirmed: "Availability reconfirmed for the complete itinerary",
    declined: "The supplier could not reconfirm availability",
    confirmation_unavailable: "The availability confirmation is no longer current",
  }[response.status];
  return <div className="space-y-2">
    <p className="text-label font-semibold" role="status">{message}</p>
    <p className="text-label text-muted-foreground">Requested <OpportunityTime date={response.requestedAt} /></p>
    {response.schedules && Object.keys(response.schedules).length > 0 && <dl className="space-y-1 text-label">
      {consumerQuotationCategories.flatMap(category => {
        const dates = response.schedules?.[category];
        return dates ? [<div key={category} className="flex flex-wrap gap-x-2">
          <dt className="font-medium">{opportunityCategoryName(category)}</dt>
          <dd><time dateTime={dates.start}>{dates.start}</time> to <time dateTime={dates.end}>{dates.end}</time></dd>
        </div>] : [];
      })}
    </dl>}
  </div>;
}
