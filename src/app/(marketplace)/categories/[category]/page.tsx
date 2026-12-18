import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { categories } from "@/config/categories";
import { categorySchema } from "@/features/editorial/contract";
import { CategoryView, categoryDefaults } from "@/features/editorial/category-view";
import { publishedEditorialContent } from "@/server/editorial/content";

type CategoryPageProps = PageProps<"/categories/[category]">;

export const dynamicParams = false;

export function generateStaticParams() {
  return categories.map(({ id }) => ({ category: id }));
}

async function getCategory(params: CategoryPageProps["params"]) {
  const { category } = await params;
  const entry = categories.find(({ id }) => id === category);
  if (!entry) notFound();
  return entry;
}

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const category = await getCategory(params);
  const content = categorySchema.safeParse(await publishedEditorialContent(category.id)).data ?? categoryDefaults(category);
  const title = `${content.seoTitle} · Ghumioo`;
  const description = content.seoDescription;
  return {
    title,
    description,
    alternates: { canonical: category.route },
    openGraph: { title, description, type: "website", locale: "en_NP" },
  };
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const category = await getCategory(params);
  const editorial = categorySchema.safeParse(await publishedEditorialContent(category.id)).data;
  return <CategoryView category={category} editorial={editorial} />;
}
