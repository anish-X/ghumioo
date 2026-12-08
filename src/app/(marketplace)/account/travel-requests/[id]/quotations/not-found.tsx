import Link from "next/link";
import { AccountPanel } from "@/components/accounts/account-layout";
import { requestsPath } from "@/features/travel-requests/planning";

export default function ComparisonNotFound() {
  return (
    <AccountPanel title="Quotation unavailable" intro="Open your travel request to check for current quotations.">
      <Link prefetch={false} href={requestsPath} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Go to my travel requests</Link>
    </AccountPanel>
  );
}
