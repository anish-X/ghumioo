import { announcementDestinations, heroOptions, type CategoryContent, type HelpContent, type HomeContent, type EditorialTarget } from "./contract";

type Field = { name: string; label: string; max?: number; multiline?: boolean; optional?: boolean; options?: Record<string, string> };
const introduction: Field[] = [
  { name: "heading", label: "Page heading", max: 72 },
  { name: "description", label: "Introduction", max: 220, multiline: true },
];

export const editorialFields: Record<"home" | "help" | "category", readonly Field[]> = {
  home: [
    ...introduction,
    { name: "heroAsset", label: "Hero image", options: heroOptions },
    { name: "ideasTitle", label: "Travel ideas section title", max: 55 },
    { name: "experiencesTitle", label: "Featured experiences section title", max: 55 },
    { name: "staysTitle", label: "Featured stays section title", max: 55 },
    { name: "partnersLabel", label: "Supplier link label", max: 32 },
    { name: "announcement", label: "Homepage announcement", max: 160, multiline: true, optional: true },
    { name: "announcementDestination", label: "Announcement destination", options: Object.fromEntries(
      Object.entries(announcementDestinations).map(([key, { label }]) => [key, label]),
    ) },
  ],
  help: [
    ...introduction,
    ...(["finding", "trips", "quotations"] as const).flatMap((key, index) => {
      const label = ["Browsing", "Trips", "Quotations"][index];
      return [
        { name: `${key}.title`, label: `${label} topic title`, max: 70 },
        { name: `${key}.description`, label: `${label} topic explanation`, max: 260, multiline: true },
        { name: `${key}.label`, label: `${label} link label`, max: 40 },
      ];
    }),
  ],
  category: [
    ...introduction,
    { name: "seoTitle", label: "Search engine title", max: 64 },
    { name: "seoDescription", label: "Search engine description", max: 180, multiline: true },
  ],
};

export function fieldsFor(target: EditorialTarget) {
  return editorialFields[target === "home" || target === "help" ? target : "category"];
}

export function formValues(content: HomeContent | HelpContent | CategoryContent): Record<string, string> {
  return Object.fromEntries(Object.entries(content).flatMap(([key, value]) =>
    typeof value === "string" ? [[key, value]] : Object.entries(value).map(([field, text]) => [`${key}.${field}`, text]),
  ));
}

export function editorialFieldsFromForm(target: EditorialTarget, form: FormData) {
  const entries = Object.fromEntries(fieldsFor(target).map(({ name }) => [name, form.get(name)]));
  if (target !== "help") return entries;
  return {
    heading: entries.heading, description: entries.description,
    finding: { title: entries["finding.title"], description: entries["finding.description"], label: entries["finding.label"] },
    trips: { title: entries["trips.title"], description: entries["trips.description"], label: entries["trips.label"] },
    quotations: { title: entries["quotations.title"], description: entries["quotations.description"], label: entries["quotations.label"] },
  };
}
