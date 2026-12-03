import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = {
  title: "Marketplace components · Ghumioo",
  robots: { index: false, follow: false },
};

export default async function ComponentsPage() {
  if (process.env.NODE_ENV !== "development") notFound();

  const { ComponentsShowcase } = await import("./showcase");
  return <ComponentsShowcase />;
}
