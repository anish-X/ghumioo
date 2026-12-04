import { BusFront, CircleDot, Footprints, MapPin, Route, Utensils } from "lucide-react";

const stagesByAction = [
  [/^meet\b/i, MapPin, "Meeting point"],
  [/^pick[ -]?up\b/i, BusFront, "Pickup"],
  [/^return\b/i, Route, "Return"],
  [/^(drive|travel|transfer)\b/i, Route, "Travel"],
  [/^(stop|visit)\b/i, MapPin, "Stop"],
  [/^(lunch|dinner|breakfast|meal)\b/i, Utensils, "Meal"],
  [/^(explore|walk|climb|paddle)\b/i, Footprints, "Activity"],
] as const;

export function ItineraryTimeline({ stages }: { stages: readonly string[] }) {
  return (
    <ol className="space-y-0">
      {stages.map((name, index) => {
        const [, Icon = CircleDot, label] = stagesByAction.find(([pattern]) => pattern.test(name)) ?? [];
        return (
          <li key={index} className="relative grid grid-cols-[2.25rem_minmax(0,1fr)] items-start gap-3 pb-5 last:pb-0">
            {index < stages.length - 1 && <span aria-hidden className="absolute top-8 bottom-0 left-[1.0625rem] border-l border-primary/35" />}
            <span className="relative grid size-9 place-items-center rounded-full bg-selected text-primary">
              <Icon className="size-4" aria-hidden />
            </span>
            <div className="pb-1">
              {label && <p className="text-meta font-semibold text-muted-foreground">{label}</p>}
              <p className="mt-0.5 text-body font-medium">{name}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
