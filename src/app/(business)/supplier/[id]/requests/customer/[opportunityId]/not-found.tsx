import Link from "next/link";
import { AccountPanel } from "@/components/accounts/account-layout";
import { Button } from "@/components/ui/button";

export default function UnavailableOpportunity() {
  return <AccountPanel title="Opportunity unavailable" intro="Check for other active opportunities in your supplier workspace.">
    <Button asChild><Link href="/supplier" prefetch={false}>Supplier workspaces</Link></Button>
  </AccountPanel>;
}
