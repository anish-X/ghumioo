import { headers } from "next/headers";
import { OperationsPage, OperationsPanel, operationLink } from "@/components/operations/layout";
import { PrivateLink } from "@/components/authenticated/private-link";
import { editablePages, websiteContentPath } from "@/features/editorial/contract";
import { protectedPage } from "@/server/auth/protected-page";
import { editorialIndex } from "@/server/editorial/content";

export default async function WebsiteContentPage() {
  const rows = await protectedPage(editorialIndex(await headers()), websiteContentPath);
  return <OperationsPage title="Website content" intro="Edit the homepage, Help and category landings in this local test environment.">
    <OperationsPanel className="p-0 sm:p-0">
      <ul className="divide-y">
        {editablePages.map(page => {
          const row = rows.find(({ target }) => target === page.id);
          return <li key={page.id} className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-2 sm:px-5">
            <PrivateLink href={`${websiteContentPath}/${page.id}`} className={operationLink}>{page.label}</PrivateLink>
            <span className="text-label text-muted-foreground">
              {row?.published ? `Published revision ${row.published}` : "Built-in content"}
              {row?.draft && row.draft !== row.published ? ` · Saved revision ${row.draft}` : ""}
            </span>
          </li>;
        })}
      </ul>
    </OperationsPanel>
  </OperationsPage>;
}
