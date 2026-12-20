import "server-only";
import Link from "next/link";
import { MutationForm } from "@/components/accounts/mutation-form";
import { Button } from "@/components/ui/button";
import { categories } from "@/config/categories";
import { applicationPath, reviewPath } from "@/features/supplier-onboarding/application";
import { documentCorrectionLabels, documentCorrections, documentFixtureLabels, documentFixtureVariants,
  documentKinds, documentLabels } from "@/features/supplier-onboarding/documents";
import { FoundationError } from "@/server/auth/authorization";
import { protectedPage } from "@/server/auth/protected-page";
import { operatorSecurityLink } from "@/server/auth/return-path";
import { addDocumentFixture, clearRetainedFixtures, decideDocumentFixture, scanDocumentFixture } from "@/server/supplier-onboarding/document-actions";
import { supplierDocumentFixturesEnabled } from "@/server/supplier-onboarding/document-fixtures";
import { readSupplierDocuments } from "@/server/supplier-onboarding/documents";

type Document = Awaited<ReturnType<typeof readSupplierDocuments>>["documents"][number];
const date = new Intl.DateTimeFormat("en-NP", { dateStyle: "medium", timeZone: "Asia/Kathmandu" });
const scanLabels = { pending: "Quarantined", clean: "Scan passed", blocked: "Blocked by scan", failed: "Scan unavailable" };

function DocumentStatus({ document }: { document: Document }) {
  return <div className="space-y-1 text-label">
    <p className="font-semibold">
      {document.purged ? "File removed" : document.expired ? "Expired" : document.current ? scanLabels[document.scan] : "Previous version"}
    </p>
    {document.decision && <p>{document.decision === "approved" ? "Document approved" : "Correction requested"}</p>}
    {document.correctionReason && <p className="text-muted-foreground">{documentCorrectionLabels[document.correctionReason]}</p>}
    <p className="text-muted-foreground">
      {document.expiresAt && <>Evidence expires {date.format(document.expiresAt)}. </>}
      Retention ends {date.format(document.retainUntil)}.
    </p>
  </div>;
}

export async function SupplierDocumentPanel({ request, applicationId, revision, categoryIds = [], reviewer = false }: {
  request: Headers;
  applicationId: string;
  revision: number;
  categoryIds?: readonly string[];
  reviewer?: boolean;
}) {
  if (!supplierDocumentFixturesEnabled()) return null;
  const path = reviewer ? `${reviewPath}/${applicationId}` : applicationPath(applicationId);
  const result = await protectedPage(readSupplierDocuments(request, applicationId, reviewer).catch((error: unknown) => {
    if (reviewer && error instanceof FoundationError && error.code === "operator_mfa") return null;
    throw error;
  }), path);
  const current = result?.documents.filter(document => document.current) ?? [];
  const history = result?.documents.filter(document => !document.current) ?? [];

  return <section id="verification-documents" aria-labelledby="verification-documents-title" className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
    <header className="space-y-1">
      <h2 id="verification-documents-title" className="text-section-title font-title">Verification documents</h2>
      <p className="text-label text-muted-foreground">{reviewer
        ? "Review synthetic evidence for this application revision. Document decisions are separate from application approval."
        : "Local test using generated samples. Save your application details before adding evidence to the revision."}</p>
    </header>
    {!result ? <Button asChild variant="outline" className="min-h-touch">
      <Link href={operatorSecurityLink(path, "recent")}>Verify authenticator app to review documents</Link>
    </Button> : result.revision !== revision ? <p role="status" className="text-label">The application revision changed. Reload to see its documents.</p> : <>
      {current.length ? <ul className="divide-y border-y">
        {current.map(document => {
          const title = documentLabels[document.kind];
          const category = categories.find(item => item.id === document.category)?.name;
          return <li key={document.id} className="min-w-0 space-y-3 py-4">
            <div className="space-y-1">
              <h3 className="wrap-anywhere text-card-title font-title">{title}</h3>
              <p className="text-label text-muted-foreground">{category && `${category} · `}Version {document.version} · Application revision {document.revision}</p>
            </div>
            <DocumentStatus document={document} />
            {document.canScan && <MutationForm label="Run simulated scan" action={scanDocumentFixture.bind(null, applicationId, document.id)} />}
            {document.canOpen && <div className="space-y-3">
              <a href={`${path}/documents/${document.id}`} download
                className="focus-ring inline-flex min-h-touch items-center rounded-md text-label font-semibold text-link">Download synthetic PDF</a>
              {!document.decision && <div className="grid items-start gap-4 sm:grid-cols-2">
                <MutationForm label="Approve document" action={decideDocumentFixture.bind(null, applicationId, document.id, "approved")} />
                <MutationForm label="Request document correction" action={decideDocumentFixture.bind(null, applicationId, document.id, "corrections_requested")}>
                  <label className="block space-y-1 text-label font-semibold">Correction reason
                    <select name="reason" className="form-control h-control w-full" defaultValue="" required>
                      <option value="">Choose a reason</option>
                      {documentCorrections.map(reason => <option key={reason} value={reason}>{documentCorrectionLabels[reason]}</option>)}
                    </select>
                  </label>
                </MutationForm>
              </div>}
            </div>}
          </li>;
        })}
      </ul> : <p className="text-label text-muted-foreground">No synthetic documents for this revision.</p>}
      {result.canAttach && <MutationForm label="Add sample document" variant="default" action={addDocumentFixture.bind(null, applicationId, revision)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block min-w-0 space-y-1 text-label font-semibold">Document type
            <select className="form-control h-control w-full" name="kind">
              {documentKinds.map(kind => <option value={kind} key={kind}>{documentLabels[kind]}</option>)}
            </select>
          </label>
          <label className="block min-w-0 space-y-1 text-label font-semibold">Category for operating licence
            <select className="form-control h-control w-full" name="category">
              <option value="">No category</option>
              {categories.filter(category => categoryIds.includes(category.id)).map(category =>
                <option value={category.id} key={category.id}>{category.name}</option>)}
            </select>
          </label>
        </div>
        <label className="block max-w-md space-y-1 text-label font-semibold">Synthetic sample
          <select className="form-control h-control w-full" name="variant">
            {documentFixtureVariants.map(variant => <option value={variant} key={variant}>{documentFixtureLabels[variant]}</option>)}
          </select>
        </label>
      </MutationForm>}
      {history.length > 0 && <details className="rounded-lg border px-3">
        <summary className="focus-ring min-h-touch cursor-pointer py-3 text-label font-semibold">Previous document versions</summary>
        <ul className="divide-y border-t">
          {history.map(document => <li key={document.id} className="space-y-1 py-3">
            <h3 className="text-label font-semibold">{documentLabels[document.kind]} · Version {document.version} · Revision {document.revision}</h3>
            <DocumentStatus document={document} />
          </li>)}
        </ul>
      </details>}
      {result.canPurge && <MutationForm label="Remove files past retention" action={clearRetainedFixtures.bind(null, applicationId)} />}
    </>}
  </section>;
}
