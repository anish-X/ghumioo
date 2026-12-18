import "server-only";
import { createHash } from "node:crypto";
import { documentFixtureVariants } from "@/features/supplier-onboarding/documents";
import { foundationConfig } from "@/server/database/environment";

const maxBytes = 5 * 1024 * 1024;
export const fixtureDocumentMime = "application/pdf";
type Variant = (typeof documentFixtureVariants)[number];

export function supplierDocumentFixturesEnabled() {
  if (process.env.GHUMIOO_SUPPLIER_DOCUMENT_FIXTURES !== "true") return false;
  const settings = foundationConfig();
  return Boolean(settings?.isolatedTest && !settings.vercel && !settings.demo && !settings.staging &&
    !settings.database.search && !settings.database.hash);
}

export function fixtureDocumentValid(mediaType: string, bytes: Buffer) {
  return mediaType === fixtureDocumentMime && bytes.length <= maxBytes &&
    bytes.subarray(0, 8).toString("ascii") === "%PDF-1.4" &&
    bytes.subarray(-6).toString("ascii") === "%%EOF\n";
}

export function documentDigest(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest();
}

// A minimal PDF built entirely from fixed strings. No customer input reaches its content.
function samplePdf(text: string) {
  const stream = `BT /F1 20 Tf 54 735 Td (Ghumioo synthetic verification fixture) Tj 0 -32 Td (${text}) Tj ET\n`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = Buffer.byteLength(pdf);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.map(offset =>
    `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "ascii");
}

const samples: Record<Variant, Buffer> = {
  clean: samplePdf("Clean sample. Contains synthetic data only."),
  blocked: samplePdf("Simulated blocked sample. Contains synthetic data only."),
  scan_unavailable: samplePdf("Simulated scanner outage. Contains synthetic data only."),
  invalid: Buffer.from("Invalid synthetic document."),
};

export function fixtureDocument(variant: Variant) {
  return Buffer.from(samples[variant]);
}

export function scanFixtureDocument(bytes: Buffer): "clean" | "blocked" | "failed" {
  if (!fixtureDocumentValid(fixtureDocumentMime, bytes)) return "failed";
  if (bytes.equals(samples.clean)) return "clean";
  return bytes.equals(samples.blocked) ? "blocked" : "failed";
}
