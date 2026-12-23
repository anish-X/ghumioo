import { opportunityCategoryName, ProjectedService } from "@/components/opportunities/details";
import { BusinessDetails } from "@/components/supplier-onboarding/application-summary";
import { destinationOption } from "@/config/destinations";
import type { ServiceDateRange } from "@/features/quotations/acceptance";
import { quotationMoney } from "@/features/quotations/contract";
import { serviceFields } from "@/features/service-scope/contract";
import type { PackageProjection } from "@/server/opportunities/packages";
import type { packageServiceTerms } from "@/server/quotations/package-quotations";

export function PackageRequirements({ trip, compact = false }: { trip: PackageProjection; compact?: boolean }) {
  return <div className="space-y-3">
    <BusinessDetails compact entries={[
      ["Trip start",destinationOption(trip.start).label],
      ["Destinations",trip.destinations.map(place => destinationOption(place).label).join(", ")],
    ]} />
    <div className="divide-y border-t border-b">
      {trip.services.map(service => {
        const entries = serviceFields(service.category,"request").flatMap(({ key,label }) => {
          const value = service.attributes[key];
          return value === undefined ? [] : [[label,Array.isArray(value) ? value.join(", ") : String(value)] as const];
        });
        return <details key={service.category} open={compact ? undefined : true} className="py-1">
          <summary className="focus-ring min-h-touch cursor-pointer rounded-md px-1 py-3 text-label font-semibold">
            {opportunityCategoryName(service.category)}
            {service.required && <span className="ml-2 text-xs font-normal text-muted-foreground">Required</span>}
          </summary>
          <div className="space-y-2 px-1 pb-3">
            <ProjectedService projection={service} matchingLocation={service.matchingLocation} compact={compact} />
            {entries.length > 0 && <BusinessDetails entries={entries} compact={compact} />}
          </div>
        </details>;
      })}
    </div>
  </div>;
}

export function PackageOfferTerms({ services, confirmed = false, schedules }: {
  services: (Omit<ReturnType<typeof packageServiceTerms>[number], "allocation"> & { allocation?: number })[]; confirmed?: boolean; schedules?: Record<string, ServiceDateRange> | null;
}) {
  const conditional = !confirmed && services.some(line => line.availability === "conditional");
  const itemized = services.some(line => line.allocation !== undefined);
  return <div className="space-y-2">
    <p className="text-label font-semibold">{conditional ? "Reconfirmation required" : "Supplier-confirmed availability"}</p>
    <p className="text-label text-muted-foreground">{conditional
      ? "The marked services require reconfirmation for the complete package."
      : "The agency confirms availability for every requested service. Inventory is still unreserved."}</p>
    <ul className="divide-y rounded-lg border px-3">
      {services.map(line => {
        const dates = schedules?.[line.category];
        return <li key={line.category} className="grid gap-x-3 gap-y-1 py-2 text-label sm:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <p className="font-medium">{opportunityCategoryName(line.category)}</p>
          <p className="text-xs text-muted-foreground">{conditional && line.availability === "conditional" ? "Reconfirm availability" : "Availability confirmed"}</p>
          {dates && <p className="text-xs text-muted-foreground">
            Confirmed dates {dates.start} to {dates.end}
          </p>}
        </div>
        {line.allocation !== undefined && <p className="font-medium tabular-nums">{quotationMoney(line.allocation)}</p>}
      </li>;
      })}
    </ul>
    <p className="text-label text-muted-foreground">{itemized ? "Itemized amounts explain the complete package price." : "One total covers all included services."}</p>
  </div>;
}
