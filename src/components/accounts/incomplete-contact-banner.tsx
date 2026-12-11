import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AccountContactSummary } from "@/server/auth/contact-authorization";
import { verifyPhoneLink } from "@/server/auth/return-path";

export function IncompleteContactBanner({
  contact,
  nextPath,
}: {
  contact: AccountContactSummary;
  nextPath: string;
}) {
  if (contact.phoneVerified) return null;

  const isMissing = contact.phoneStatus === "missing";
  const href = verifyPhoneLink(nextPath);

  return (
    <aside
      aria-label="Mobile verification required for marketplace actions"
      className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50/70 p-4 text-foreground sm:flex-row sm:items-start sm:justify-between"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <ShieldAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-amber-700" />
        <div className="min-w-0 space-y-1">
          <p className="text-label font-semibold">
            {isMissing
              ? "Add and verify your mobile number"
              : `Verify your mobile number (${contact.phoneMasked})`}
          </p>
          <p className="text-xs text-muted-foreground">
            {isMissing
              ? "Your existing account can browse, save drafts, and manage recovery actions. Add and verify your mobile number before submitting travel requests, supplier applications, quotations, or accepting offers."
              : "You can browse and save drafts now. Complete mobile verification before submitting travel requests, supplier applications, quotations, or accepting offers."}
          </p>
        </div>
      </div>
      <Button asChild size="sm" className="min-h-touch w-full shrink-0 sm:w-auto">
        <Link href={href}>{isMissing ? "Add mobile number" : "Verify mobile number"}</Link>
      </Button>
    </aside>
  );
}
