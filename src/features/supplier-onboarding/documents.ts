export const documentKinds = ["business_registration", "tax_registration", "operating_licence"] as const;
export type DocumentKind = (typeof documentKinds)[number];

export const documentLabels: Record<DocumentKind, string> = {
  business_registration: "Business registration certificate",
  tax_registration: "PAN/VAT registration evidence",
  operating_licence: "Category operating licence",
};

export const documentFixtureVariants = ["clean", "blocked", "scan_unavailable", "invalid"] as const;
export const documentFixtureLabels: Record<(typeof documentFixtureVariants)[number], string> = {
  clean: "Clean sample PDF",
  blocked: "Sample flagged by simulated scan",
  scan_unavailable: "Sample with unavailable scan",
  invalid: "Invalid sample file",
};

export const documentCorrections = ["unreadable", "wrong_document", "outdated"] as const;
export type DocumentCorrection = (typeof documentCorrections)[number];
export const documentCorrectionLabels: Record<DocumentCorrection, string> = {
  unreadable: "Provide a readable copy.",
  wrong_document: "Provide the document for this type and category.",
  outdated: "Provide a current copy.",
};
