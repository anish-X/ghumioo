import Link from "next/link";
import { AccountPanel } from "@/components/accounts/account-layout";
import { Container } from "@/components/layout/layout";
import { Button } from "@/components/ui/button";

export default function UnavailableSupplierWorkspace() {
  return (
    <Container className="py-section">
      <AccountPanel title="Supplier workspace unavailable" intro="Check your active organization access from your workspace list.">
        <Button asChild><Link href="/supplier">Back to supplier workspaces</Link></Button>
      </AccountPanel>
    </Container>
  );
}
