import type { Metadata } from "next";
import { helpSchema } from "@/features/editorial/contract";
import { HelpView } from "@/features/editorial/help-view";
import { publishedEditorialContent } from "@/server/editorial/content";

export const metadata: Metadata = { title: "Help · Ghumioo" };

export default async function HelpPage() {
  return <HelpView editorial={helpSchema.safeParse(await publishedEditorialContent("help")).data} />;
}
