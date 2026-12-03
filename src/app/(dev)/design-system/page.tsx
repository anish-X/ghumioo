import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = {
  title: "Design system · Ghumioo",
  robots: { index: false, follow: false },
};

export default async function DesignSystemPage() {
  if (process.env.NODE_ENV !== "development") {
    notFound();
  }

  const { DesignSystemShowcase } = await import("./showcase");
  return <DesignSystemShowcase />;
}
