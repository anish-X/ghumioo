import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MutationForm } from "@/components/accounts/mutation-form";
import { OperationsPage, OperationsPanel, operationLink } from "@/components/operations/layout";
import { InternalQuotation } from "@/components/operations/quotation-oversight";
import { opportunityCategoryName } from "@/components/opportunities/details";
import { CustomerQuotationDetails } from "@/components/quotations/customer-comparison";
import { protectedPage } from "@/server/auth/protected-page";
import { submitOfferReview } from "@/server/quotations/publication-actions";
import { publicationPath, readPublicationReview } from "@/server/quotations/publication";
import { readInternalQuotation } from "@/server/quotations/oversight";
import { automaticQuotationPublicationEnabled } from "@/server/quotations/publication-policy";
import { maxQuotationVersions } from "@/features/quotations/contract";

export default async function FixtureOfferReview({ params, searchParams }: PageProps<"/operations/foundation/quotations/[sourceId]">) {
  const [{ sourceId }, requestHeaders] = await Promise.all([params, headers()]);
  if (automaticQuotationPublicationEnabled()) {
    const { version, archive } = await searchParams;
    if (version !== undefined && (typeof version !== "string" || !/^[1-9]\d?$/.test(version) ||
      Number(version) > maxQuotationVersions)) notFound();
    const quotation = await protectedPage(readInternalQuotation(requestHeaders,sourceId,version ? Number(version) : undefined, archive === "1"), `${publicationPath}/${sourceId}`);
    return <InternalQuotation {...quotation} />;
  }
  const { category, version, decision, reviewable, preview } = await protectedPage(
    readPublicationReview(requestHeaders, sourceId), `${publicationPath}/${sourceId}`,
  );
  const command = (next: Parameters<typeof submitOfferReview>[0]["decision"]) =>
    submitOfferReview.bind(null, { sourceId, version, decision: next });

  return <OperationsPage title="Review anonymous offer" intro={`${opportunityCategoryName(category)} · Submitted version ${version}`}>
    <Link href={publicationPath} prefetch={false} className={operationLink}>Back to assigned quotations</Link>
    {preview ? <CustomerQuotationDetails category={category} quotation={{ ...preview, id: "", label: "Offer preview", version }} />
      : <OperationsPanel className="space-y-2"><h2 className="text-card-title font-title">Publication unavailable</h2>
        <p className="text-label text-muted-foreground">This version has unsupported terms, has expired or is no longer eligible. Eligible replacements require a new supplier version.</p>
      </OperationsPanel>}
    <OperationsPanel className="space-y-3">
      <h2 className="text-card-title font-title">Publication decision</h2>
      <p className="text-label text-muted-foreground">Fixture pass-through pricing. Review the exact preview before publishing.</p>
      <div className="flex flex-wrap items-start gap-2">
        {!decision && reviewable && <>
          {preview && <MutationForm action={command("publish")} label="Publish anonymous offer" variant="default" />}
          <MutationForm action={command("hold")} label="Hold version" />
          <MutationForm action={command("reject")} label="Reject version" />
        </>}
        {decision === "publish" && <MutationForm action={command("unpublish")} label="Unpublish offer" />}
        {decision && <p role="status" className="self-center text-label">{decision === "publish" ? "Published" : decision === "hold" ? "Held for supplier revision" : decision === "reject" ? "Rejected" : "Unpublished"}</p>}
      </div>
    </OperationsPanel>
  </OperationsPage>;
}
