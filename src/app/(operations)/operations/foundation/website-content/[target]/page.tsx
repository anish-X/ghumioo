import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { MutationForm } from "@/components/accounts/mutation-form";
import { ConfirmAction } from "@/components/authenticated/confirm-action";
import { PrivateLink } from "@/components/authenticated/private-link";
import { EditorialFields } from "@/components/editorial/fields";
import { OperationsPage, OperationsPanel, operationLink } from "@/components/operations/layout";
import { categories } from "@/config/categories";
import { categoryDefaults } from "@/features/editorial/category-view";
import { contentSchema, editablePage, helpDefaults, homeDefaults, websiteContentPath } from "@/features/editorial/contract";
import { formValues } from "@/features/editorial/fields";
import { protectedPage } from "@/server/auth/protected-page";
import { releaseWebsiteRevision, saveWebsiteDraft } from "@/server/editorial/actions";
import { editorialEntry } from "@/server/editorial/content";

const date = new Intl.DateTimeFormat("en-NP", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kathmandu" });

export default async function EditorialPage({ params }: PageProps<"/operations/foundation/website-content/[target]">) {
  const { target } = await params;
  const page = editablePage(target);
  if (!page) notFound();
  const path = `${websiteContentPath}/${page.id}`;
  const { draft, version, history } = await protectedPage(editorialEntry(await headers(), page.id), path);
  const category = categories.find(({ id }) => id === page.id);
  const baseline = category ? categoryDefaults(category) : page.id === "home" ? homeDefaults : helpDefaults;
  const initial = contentSchema(page.id).safeParse(draft?.content).data ?? baseline;
  const published = history[0]?.selectedVersion;
  const canPublish = draft && draft.version !== published;

  return <OperationsPage title={`Edit ${page.label}`} intro={published ? `Published revision ${published}` : "The public page uses its built-in content."}
    back={<PrivateLink className={operationLink} href={websiteContentPath}>All editable pages</PrivateLink>}>
    <OperationsPanel className="space-y-4">
      <h2 className="text-card-title font-title">{draft ? `Saved revision ${draft.version}` : "Draft"}</h2>
      <MutationForm label="Save draft" variant="default" preserveValues action={saveWebsiteDraft.bind(null, page.id, version)}>
        <EditorialFields key={draft?.version ?? 0} target={page.id} initial={formValues(initial)} />
      </MutationForm>
    </OperationsPanel>
    <OperationsPanel className="space-y-3">
      <h2 className="text-card-title font-title">Preview and publish</h2>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <PrivateLink href={`${path}/preview/${draft?.version ?? "baseline"}`} className={operationLink}>
          {draft ? "Preview saved revision" : "Preview built-in content"}
        </PrivateLink>
        <a href={page.path} className={operationLink}>Open public page</a>
        {canPublish && <ConfirmAction key={version} label="Publish revision" confirm="Confirm publication"
          description={`Publish saved revision ${draft.version} to the public page in this local test environment.`}
          action={releaseWebsiteRevision.bind(null, page.id, version, draft.version, "published")} />}
      </div>
    </OperationsPanel>
    <OperationsPanel className="space-y-3">
      <h2 className="text-card-title font-title">Publishing history</h2>
      {!history.length ? <p className="text-label text-muted-foreground">No revisions have been published yet.</p> :
        <ul className="divide-y">
          {history.map((event, index) => <li key={event.version} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
            <p className="text-label">
              {event.action === "published" ? "Published" : "Restored"} revision {event.selectedVersion}
              <span className="block text-meta text-muted-foreground">
                {date.format(new Date(event.createdAt))} Nepal time{index === 0 ? " · Current" : ""}
              </span>
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <PrivateLink href={`${path}/preview/${event.selectedVersion}`} className={operationLink}>Preview revision {event.selectedVersion}</PrivateLink>
              {event.selectedVersion !== published && index === history.findIndex(item => item.selectedVersion === event.selectedVersion) &&
                <ConfirmAction label={`Restore revision ${event.selectedVersion}`} confirm="Confirm restoration"
                description={`Replace the current published content with revision ${event.selectedVersion}.`}
                action={releaseWebsiteRevision.bind(null, page.id, version, event.selectedVersion, "restored")} />}
            </div>
          </li>)}
        </ul>}
    </OperationsPanel>
  </OperationsPage>;
}
