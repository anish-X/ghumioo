import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { accountRobots } from "@/components/accounts/account-layout";
import { AccountField, MutationForm } from "@/components/accounts/mutation-form";
import { OperationsPage, OperationsPanel, operationLink } from "@/components/operations/layout";
import { reviewPath } from "@/features/supplier-onboarding/application";
import { protectedPage } from "@/server/auth/protected-page";
import { supplierVoiceReviewPath } from "@/server/supplier-onboarding/config";
import { recordSupplierVoiceProof } from "@/server/supplier-onboarding/voice-actions";
import { readSupplierVoiceCall } from "@/server/supplier-onboarding/voice-verification";

export const metadata: Metadata = { title: "Verify supplier mobile · Ghumioo", robots: accountRobots };

export default async function SupplierPhoneReview() {
  const call = await protectedPage(readSupplierVoiceCall(await headers()), supplierVoiceReviewPath);
  return <OperationsPage title="Verify supplier mobile" intro="Place an outbound call to the supplier’s saved mobile number.">
    <Link className={operationLink} href={reviewPath} prefetch={false}>Back to supplier applications</Link>
    <OperationsPanel className="max-w-lg space-y-4">
      {call?.state === "pending" ? <>
        <p className="text-body">Number to call <strong className="whitespace-nowrap" dir="ltr">{call.phone}</strong></p>
        <MutationForm key={call.id} action={recordSupplierVoiceProof.bind(null, call.id)} label="Verify number" variant="default">
          <AccountField label="Code received during the call" name="code" inputMode="numeric" autoComplete="off" pattern="[0-9]{8}" maxLength={8} />
          <label className="flex min-h-touch items-center gap-3 text-label">
            <input className="focus-ring size-5 shrink-0" required type="checkbox" name="called" />
            I called the saved number and the supplier read this code to me.
          </label>
        </MutationForm>
      </> : call?.state === "verified" ? <p role="status" className="text-body">Supplier mobile number verified.</p>
        : <p className="text-body">No active call code. Ask the supplier to generate one, then refresh this page.</p>}
    </OperationsPanel>
  </OperationsPage>;
}
