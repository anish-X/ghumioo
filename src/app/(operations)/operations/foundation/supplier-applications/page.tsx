import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { OperationsPage, OperationsPanel, operationLink } from "@/components/operations/layout";
import { ReviewQueue } from "@/components/supplier-onboarding/review-queue";
import { reviewPath } from "@/features/supplier-onboarding/application";
import { protectedPage } from "@/server/auth/protected-page";
import { listReviewApplications } from "@/server/supplier-onboarding/applications";
import { supplierVoicePilotApplication, supplierVoiceReviewPath } from "@/server/supplier-onboarding/config";

export const metadata: Metadata = { title: "Supplier review queue · Ghumioo" };

export default async function SupplierReviewQueue() {
  const result = await protectedPage(listReviewApplications(await headers(), { search: "", status: "", offset: 0 }), reviewPath);
  return (
    <OperationsPage title="Supplier review queue" intro="Open a submitted application to review the applicant’s business and service scope.">
      {supplierVoicePilotApplication() && <Link className={operationLink} href={supplierVoiceReviewPath} prefetch={false}>Verify supplier mobile by call</Link>}
      <OperationsPanel>
        <ReviewQueue initial={result.rows.map(({ id, businessName, status, updatedAt }) => ({ id, businessName, status, updatedAt }))} initialHasNext={result.hasNext} />
      </OperationsPanel>
    </OperationsPage>
  );
}
