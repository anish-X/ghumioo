import { headers } from "next/headers";
import Link from "next/link";
import { OperationsPage, OperationsPanel, operationLink } from "@/components/operations/layout";
import { reviewPath } from "@/features/supplier-onboarding/application";
import { requirePlatformAccess, withActor } from "@/server/auth/authorization";
import { protectedPage } from "@/server/auth/protected-page";

export default async function OperationsActivity() {
  await protectedPage(withActor(await headers(), (client, actor) => requirePlatformAccess(client, actor)), "/operations/foundation/activity");
  return <OperationsPage title="Audit and activity">
    <OperationsPanel className="space-y-2">
      <h2 className="text-card-title font-title">Operational history</h2>
      <p className="text-body text-muted-foreground">View the recorded actions on supplier applications and opportunity grants.</p>
      <div className="flex flex-wrap gap-x-5">
        <Link className={operationLink} href={reviewPath} prefetch={false}>Supplier application history</Link>
        <Link className={operationLink} href="/operations/foundation/grants" prefetch={false}>Opportunity history</Link>
      </div>
      <p className="text-label text-muted-foreground">The platform-wide audit viewer is unavailable pending an approved audit access policy.</p>
    </OperationsPanel>
  </OperationsPage>;
}
