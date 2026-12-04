import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketplaceStatus } from "@/components/marketplace/shell/marketplace-status";
import { getPlannedMarketplacePage, marketplaceLinks, plannedMarketplacePaths } from "@/config/marketplace-navigation";

interface HoldingPageProps {
  params: Promise<{ destination: string[] }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return plannedMarketplacePaths.filter((href) => href !== marketplaceLinks.quotations.href).map((href) => ({ destination: href.slice(1).split("/") }));
}

async function getPage(params: HoldingPageProps["params"]) {
  const { destination } = await params;
  const page = getPlannedMarketplacePage(`/${destination.join("/")}`);
  if (!page) notFound();
  return page;
}

export async function generateMetadata({ params }: HoldingPageProps): Promise<Metadata> {
  const { title } = await getPage(params);
  return { title: `${title} · Ghumioo`, robots: { index: false, follow: true } };
}

export default async function PlannedMarketplacePage({ params }: HoldingPageProps) {
  const status = await getPage(params);
  return <MarketplaceStatus {...status} />;
}
