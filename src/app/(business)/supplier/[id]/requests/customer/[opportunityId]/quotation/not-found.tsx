import Link from "next/link";
import { AccountPanel } from "@/components/accounts/account-layout";
import { Button } from "@/components/ui/button";

export default function UnavailableQuotation() {
  return <AccountPanel title="Quotation unavailable" intro="Open an active opportunity from your supplier workspace.">
    <Button asChild><Link href="/supplier" prefetch={false}>Supplier workspaces</Link></Button>
  </AccountPanel>;
}
