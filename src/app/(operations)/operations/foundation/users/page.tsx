import { headers } from "next/headers";
import { AccountField, AccountSelect, MutationForm } from "@/components/accounts/mutation-form";
import { OperationsPage, OperationsPanel } from "@/components/operations/layout";
import { changeAccountStatus } from "@/server/accounts/actions";
import { requirePlatformAccess, withActor } from "@/server/auth/authorization";
import { protectedPage } from "@/server/auth/protected-page";

export default async function UserAdministration() {
  await protectedPage(withActor(await headers(), (client, actor) => requirePlatformAccess(client, actor)), "/operations/foundation/users");
  return <OperationsPage title="User administration" intro="Suspend or reinstate a customer account by verified email address.">
    <OperationsPanel className="max-w-lg space-y-3">
      <h2 className="text-card-title font-title">Customer account status</h2>
      <p className="text-label text-muted-foreground">Suspension revokes the customer’s existing sessions. Platform administrator accounts cannot be changed from this screen.</p>
      <MutationForm action={changeAccountStatus} label="Save account status">
        <AccountField label="Customer email" name="email" type="email" maxLength={254} />
        <AccountSelect name="status" label="Account status" options={["suspended", "active"]} />
      </MutationForm>
    </OperationsPanel>
  </OperationsPage>;
}
