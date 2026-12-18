import { homeSchema } from "@/features/editorial/contract";
import { HomeView } from "@/features/editorial/home-view";
import { publishedEditorialContent } from "@/server/editorial/content";

export default async function Home() {
  return <HomeView editorial={homeSchema.safeParse(await publishedEditorialContent("home")).data} />;
}
