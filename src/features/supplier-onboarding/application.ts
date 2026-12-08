import { z } from "zod";
import { categories } from "@/config/categories";
import { destinations } from "@/config/destinations";
import { attributesIssue, attributesSchema } from "@/features/service-scope/contract";

export const applicationsPath = "/partners/apply";
export const reviewPath = "/operations/foundation/supplier-applications";
export const applicationPath = (id: string) => `/partners/application/${id}`;
export const supplierPath = (id: string) => `/supplier/${id}`;

export const applicationLabels = {
  draft: "Draft",
  submitted: "Submitted",
  under_review: "Under review",
  action_required: "Action required",
  approved: "Approved",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
} as const;

export type ApplicationStatus = keyof typeof applicationLabels;

export const applicationEvents = {
  submit: "Application submitted",
  begin_review: "Review started",
  request_corrections: "Corrections requested",
  approve: "Application approved",
  reject: "Application rejected",
  withdraw: "Application withdrawn",
} as const;

export const applicantActions = ["submit", "withdraw"] as const;
export const reviewActions = ["begin_review", "request_corrections", "approve", "reject"] as const;
export type ReviewAction = typeof reviewActions[number];
export type ApplicationAction = keyof typeof applicationEvents;

export function canEditApplication(status: ApplicationStatus) {
  return status === "draft" || status === "action_required";
}

export const applicationSteps = ["Business information", "Business contact", "Services and coverage", "Verification requirements", "Review"] as const;
export const businessTypes = ["Individual business", "Company", "Partnership or cooperative", "Other organization"] as const;
export const applicantRelationships = ["Owner", "Director", "Authorized representative"] as const;

export const topicByTemplate = {
  experience: "Operator capability, service scope and operating areas",
  ticket: "Authority to offer admission and applicable venue or event conditions",
  stay: "Accommodation operation, property information and capacity",
  transfer: "Transport operation, route coverage and vehicle capacity",
  rental: "Rental operation, vehicle classes and applicable operating conditions",
  "group-transport": "Group transport operation, fleet capacity and route coverage",
  appointment: "Service provider capability, appointment services and premises",
} satisfies Record<(typeof categories)[number]["template"], string>;

const plain = (max: number) => z.string().trim().max(max, `Use at most ${max} characters.`)
  .refine((value) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value), "Remove unsupported control characters.");
const legalName = plain(100).refine((value) => !value || /[\p{L}\p{N}]/u.test(value), "Enter a business name.");
const choice = <const T extends readonly [string, ...string[]]>(values: T) => z.union([z.literal(""), z.enum(values)]);
const categoryId = z.enum(categories.map(({ id }) => id));
const destinationId = z.enum(destinations.map(({ id }) => id));
const serviceProfile = z.strictObject({
  category: categoryId,
  destinations: z.array(destinationId).max(destinations.length),
  coverage: plain(240),
  attributes: attributesSchema,
});
export type ServiceProfile = z.infer<typeof serviceProfile>;

export const applicationSchema = z.strictObject({
  legalName,
  tradingName: legalName,
  businessType: choice(businessTypes),
  registration: plain(120),
  description: plain(1200),
  relationship: choice(applicantRelationships),
  contactName: plain(100),
  contactEmail: plain(254).refine((value) => !value || z.email().safeParse(value).success, "Enter a valid business email."),
  phone: plain(26).refine((value) => !value || (/^\+?[\d ()-]+$/.test(value) && value.replace(/\D/g, "").length >= 7 && value.replace(/\D/g, "").length <= 15), "Enter a phone number with 7 to 15 digits."),
  website: plain(240).refine((value) => {
    if (!value) return true;
    if (!URL.canParse(value)) return false;
    const parsed = new URL(value);
    return ["https:", "http:"].includes(parsed.protocol) && !parsed.username && !parsed.password;
  }, "Enter a full website address starting with https:// or http://."),
  address: plain(300),
  categories: z.array(categoryId).max(categories.length),
  destinations: z.array(destinationId).max(destinations.length),
  coverage: plain(500),
  capability: plain(800),
  capacity: z.number().int().min(1).max(100_000).nullable(),
  profiles: z.array(serviceProfile).max(categories.length).optional(),
  evidenceAcknowledged: z.boolean(),
  step: z.number().int().min(0).max(applicationSteps.length - 1),
}).superRefine((value, context) => {
  if (new Set(value.categories).size !== value.categories.length) context.addIssue({ code: "custom", path: ["categories"], message: "Choose each category once." });
  if (new Set(value.destinations).size !== value.destinations.length) context.addIssue({ code: "custom", path: ["destinations"], message: "Choose each destination once." });
  const profiles = value.profiles ?? [];
  if (new Set(profiles.map(({ category }) => category)).size !== profiles.length) {
    context.addIssue({ code: "custom", path: ["profiles"], message: "Save one profile per service category." });
  }
  for (const profile of profiles) {
    const message = !value.categories.includes(profile.category) ? "Choose a category before adding its operating profile." :
      new Set(profile.destinations).size !== profile.destinations.length ? "Choose each destination once per service." :
      attributesIssue(profile.category, "supplier", profile.attributes);
    if (message) context.addIssue({ code: "custom", path: ["profiles"], message });
  }
});

export type ApplicationDraft = z.infer<typeof applicationSchema>;

export function blankApplication(): ApplicationDraft {
  return {
    legalName: "", tradingName: "", businessType: "", registration: "", description: "", relationship: "",
    contactName: "", contactEmail: "", phone: "", website: "", address: "", categories: [], destinations: [],
    coverage: "", capability: "", capacity: null, evidenceAcknowledged: false, step: 0,
  };
}

export function applicationStepIssue(draft: ApplicationDraft, step: number) {
  if (step === 0 && (!draft.legalName || !draft.businessType || !draft.description || !draft.relationship)) {
    return "Enter the legal business name, business type, description and your relationship to the business.";
  }
  if (step === 1 && (!draft.contactName || !draft.contactEmail || !draft.phone || !draft.address)) {
    return "Enter the authorized contact’s name, business email, phone and business address.";
  }
  if (step === 2) {
    if (!draft.categories.length) return "Choose at least one service category.";
    if (draft.profiles) {
      for (const category of draft.categories) {
        const profile = draft.profiles.find((item) => item.category === category);
        if (!profile || (!profile.destinations.length && !profile.coverage)) {
          return `Choose a destination or enter a service area for ${categories.find(({ id }) => id === category)?.name}.`;
        }
      }
    } else if ((!draft.destinations.length && !draft.coverage) || !draft.capability) {
      return "Choose a destination or enter a service area, and describe your capabilities.";
    }
  }
  if (step === 3 && !draft.evidenceAcknowledged) return "Confirm that you have reviewed the verification guidance.";
}

export function applicationSubmissionIssue(draft: ApplicationDraft) {
  for (let step = 0; step < applicationSteps.length - 1; step++) {
    const issue = applicationStepIssue(draft, step);
    if (issue) return issue;
  }
}
