import { FoundationError } from "@/server/auth/authorization";
import { openSupplierDocument } from "@/server/supplier-onboarding/documents";

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "sandbox",
};

export async function GET(request: Request, { params }: RouteContext<"/operations/foundation/supplier-applications/[id]/documents/[documentId]">) {
  try {
    if (request.headers.get("sec-fetch-site") !== "cross-site") {
      const { id, documentId } = await params;
      const bytes = await openSupplierDocument(request.headers, id, documentId);
      return new Response(new Uint8Array(bytes), { headers: {
        ...privateHeaders,
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="ghumioo-synthetic-document.pdf"',
      } });
    }
  } catch (error) {
    if (!(error instanceof FoundationError)) {
      console.error("Supplier document retrieval failed.");
      return new Response("Document unavailable.", { status: 503, headers: privateHeaders });
    }
  }
  return new Response("Document unavailable.", { status: 404, headers: privateHeaders });
}
