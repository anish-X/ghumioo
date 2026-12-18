import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { PrivateLink } from "@/components/authenticated/private-link";
import { operationLink } from "@/components/operations/layout";
import { categories } from "@/config/categories";
import { CategoryView } from "@/features/editorial/category-view";
import { categorySchema, editablePage, helpSchema, homeSchema, websiteContentPath } from "@/features/editorial/contract";
import { HelpView } from "@/features/editorial/help-view";
import { HomeView } from "@/features/editorial/home-view";
import { protectedPage } from "@/server/auth/protected-page";
import { editorialPreview } from "@/server/editorial/content";

export default async function EditorialPreviewPage({ params }: PageProps<"/operations/foundation/website-content/[target]/preview/[revision]">) {
  const { target, revision } = await params;
  const page = editablePage(target);
  if (!page) notFound();
  const path = `${websiteContentPath}/${page.id}`;
  const { content } = await protectedPage(editorialPreview(await headers(), page.id, revision), `${path}/preview/${revision}`);
  const category = categories.find(({ id }) => id === page.id);
  const categoryContent = categorySchema.safeParse(content).data;
  return <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-x-4 rounded-xl border bg-card px-4 py-2">
      <p className="text-label font-semibold">{revision === "baseline" ? "Private preview of built-in content" : `Private preview of revision ${revision}`}</p>
      <PrivateLink className={operationLink} href={path}>Back to editor</PrivateLink>
    </div>
    {categoryContent && <dl className="space-y-1 rounded-xl border bg-card p-4 text-label">
      <dt className="font-semibold">Search engine title</dt>
      <dd className="wrap-anywhere">{categoryContent.seoTitle}</dd>
      <dt className="font-semibold">Search engine description</dt>
      <dd className="wrap-anywhere">{categoryContent.seoDescription}</dd>
    </dl>}
    {category ? <CategoryView category={category} editorial={categoryContent} />
      : page.id === "home" ? <HomeView editorial={homeSchema.safeParse(content).data} />
        : <HelpView editorial={helpSchema.safeParse(content).data} />}
  </div>;
}
