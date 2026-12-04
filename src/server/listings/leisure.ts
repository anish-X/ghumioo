import { categories, isLeisureCategory } from "@/config/categories";
import { leisureFixtures } from "@/data/fixtures/leisure/catalogue";
import { leisurePackage } from "@/features/catalogue/leisure/selection";

export const leisureListings = categories.filter(isLeisureCategory).flatMap((category) => {
  const content = leisureFixtures[category.id];

  return content.examples.map((source) => {
    const destination = content.destinations.find(({ id }) => id === source.destination);
    const classification = content.formats.find(({ id }) => id === source.format);
    if (!destination || !classification) throw new Error(`Invalid leisure fixture: ${category.id}/${source.id}`);

    return {
      id: `${source.kind === "pool" ? "pool" : "wellness"}-${source.id}`,
      slug: source.title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      family: "leisure" as const,
      category,
      source,
      destination,
      classification,
      gallery: [source.media],
      package: leisurePackage(source),
      description: source.kind === "pool"
        ? `${classification.label} in ${source.area}, ${destination.label}. Compare the example pass, rates and visit preferences.`
        : source.inclusions,
    };
  });
});

export type LeisureProduct = (typeof leisureListings)[number];

export function findLeisureListing(category: LeisureProduct["category"]["id"], sourceId: string) {
  const listing = leisureListings.find(({ category: itemCategory, source }) => itemCategory.id === category && source.id === sourceId);
  if (!listing) throw new Error(`Unknown leisure fixture: ${category}/${sourceId}`);
  return listing;
}
