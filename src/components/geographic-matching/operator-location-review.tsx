"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, MapPin, ShieldAlert, XCircle } from "lucide-react";
import { opportunityCategoryName } from "@/components/opportunities/details";
import { opportunityCategory } from "@/features/opportunities/contract";
import type { LocationValidationSummary } from "@/features/geographic-matching/validation";
import { reviewReferencePlaceAction, reviewSupplierBranchAction } from "@/server/geographic-matching/actions";
import type {
  BranchChangeType,
  LocationEventItem,
  ReferencePlaceOption,
  ReferenceReadinessSummary,
} from "@/server/geographic-matching/locations";

type SubmissionItem = {
  id: string;
  branchId: string;
  revision: number;
  changeType: BranchChangeType;
  organizationId: string;
  organizationName: string;
  supplierVerification: string;
  supplierEligibility: string;
  branchName: string;
  businessAddress: string;
  placeKey: string;
  placeRevision: number;
  locality: string;
  district: string | null;
  province: string | null;
  placeLatitude: number;
  placeLongitude: number;
  placeVerificationStatus: string;
  placeIsBroadCentroid: boolean;
  latitude: number;
  longitude: number;
  coordinatePrecisionMetres: number | null;
  coordinateSource: string;
  locationProvenance: string;
  status: string;
  supportingEvidence: string;
  validationSummary: LocationValidationSummary | Record<string, unknown>;
  reviewNotes: string;
  submittedAt: string | null;
  approvedAt: string | null;
  revokedAt: string | null;
  coverage: { category: string; localities: string[]; unitCapacity: number | null; partyCapacity: number | null }[];
  events: LocationEventItem[];
};

type PlaceReviewItem = ReferencePlaceOption & {
  precisionMetres: number | null;
  verifiedAt: string | null;
};

type DatasetImportItem = {
  id: string;
  sourceName: string;
  datasetVersion: string;
  license: string;
  attribution: string;
  checksumSha256: string;
  crs: string;
  recordCount: number;
  importedAt: string;
};

export function OperatorLocationReview({
  submissions,
  referencePlaces,
  readinessSummary,
  imports,
}: {
  submissions: SubmissionItem[];
  referencePlaces: PlaceReviewItem[];
  readinessSummary: ReferenceReadinessSummary;
  imports: DatasetImportItem[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [precisionByPlace, setPrecisionByPlace] = useState<Record<string, string>>({});
  const [basisByPlace, setBasisByPlace] = useState<
    Record<string, "operator_field_verification" | "official_survey_reference" | "corroborated_multiple_sources">
  >({});
  const [feedback, setFeedback] = useState<{ error?: boolean; message: string; reverifyHref?: string } | null>(null);

  function runBranchDecision(locationId: string, decision: "start_review" | "approve" | "request_changes" | "reject" | "revoke") {
    setFeedback(null);
    startTransition(async () => {
      const result = await reviewSupplierBranchAction({
        locationId,
        decision,
        notes: notesById[locationId] ?? "",
      });
      setFeedback(result);
      if (!result.error) {
        setNotesById((prev) => ({ ...prev, [locationId]: "" }));
        router.refresh();
      }
    });
  }

  function runPlaceDecision(placeKey: string, revision: number, decision: "verify" | "reject" | "retire") {
    setFeedback(null);
    const key = `${placeKey}:${revision}`;
    const precision = Number(precisionByPlace[key] ?? "250");
    const accuracyBasis = basisByPlace[key] ?? "corroborated_multiple_sources";
    startTransition(async () => {
      const result = await reviewReferencePlaceAction({
        placeKey,
        revision,
        decision,
        ...(decision === "verify" ? { precisionMetres: precision, accuracyBasis } : {}),
        notes: "",
      });
      setFeedback(result);
      if (!result.error) router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role={feedback.error ? "alert" : "status"}
          className={`space-y-2 rounded-xl border p-3 text-label ${
            feedback.error
              ? "border-red-300 bg-red-50 text-red-900"
              : "border-emerald-300 bg-emerald-50 text-emerald-950"
          }`}
        >
          <p>{feedback.message}</p>
          {feedback.reverifyHref && (
            <Link href={feedback.reverifyHref} className="focus-ring inline-flex min-h-11 items-center font-semibold underline">
              Verify authenticator to continue
            </Link>
          )}
        </div>
      )}

      {/* Supplier Branch Verification Queue */}
      <section className="space-y-3" aria-label="Supplier operating location review queue">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-card-title font-title">Supplier operating locations</h2>
          <p className="text-xs text-muted-foreground">
            Approval, correction requests, rejections, and revocations require recent 5-minute authenticator-app assurance and unconflicted operator authority.
          </p>
        </div>

        {!submissions.length ? (
          <p className="rounded-lg border p-4 text-label text-muted-foreground">
            No supplier operating location submissions are currently queued.
          </p>
        ) : (
          <ul className="space-y-4">
            {submissions.map((item) => {
              const summary = item.validationSummary as Partial<LocationValidationSummary>;
              const flags = Array.isArray(summary.flags) ? summary.flags : [];
              const isActionable = ["submitted", "under_review"].includes(item.status);
              const isApproved = item.status === "approved" && !item.revokedAt;

              return (
                <li key={item.id} className="space-y-3 rounded-xl border bg-card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b pb-3">
                    <div>
                      <h3 className="font-semibold">
                        {item.organizationName} — {item.branchName}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Revision {item.revision} · Change: {item.changeType.replaceAll("_", " ")} · Supplier: {item.supplierVerification} / {item.supplierEligibility} · Provenance: {item.locationProvenance}
                      </p>
                    </div>
                    <span className="rounded-full border bg-muted px-2.5 py-0.5 text-xs font-semibold capitalize">
                      {item.status.replaceAll("_", " ")}
                    </span>
                  </div>

                  <div className="grid gap-3 text-label md:grid-cols-2">
                    <div className="space-y-1">
                      <p className="flex items-start gap-1.5">
                        <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                        <span>
                          <strong>Address:</strong> {item.businessAddress || "Not provided"}
                        </span>
                      </p>
                      <p className="font-mono text-xs">
                        <strong>Branch coords:</strong> {item.latitude.toFixed(5)}, {item.longitude.toFixed(5)}
                        {item.coordinatePrecisionMetres ? ` (±${item.coordinatePrecisionMetres}m)` : ""} · {item.coordinateSource.replaceAll("_", " ")}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        <strong>Reference locality:</strong> {item.locality}
                        {[item.district, item.province].filter(Boolean).length
                          ? ` (${[item.district, item.province].filter(Boolean).join(", ")})`
                          : ""}{" "}
                        · {item.placeLatitude.toFixed(5)}, {item.placeLongitude.toFixed(5)} · {item.placeVerificationStatus}
                        {item.placeIsBroadCentroid ? " [Broad centroid]" : ""}
                      </p>
                    </div>

                    <div className="space-y-1 rounded-lg border bg-muted/20 p-3 text-xs">
                      <p className="font-semibold">Automated geographic checks</p>
                      <p>
                        Nepal polygon boundary: <strong>{summary.withinNepalBoundary ?? "unavailable"}</strong>
                        {summary.matchedDistrict ? ` · Matched district: ${summary.matchedDistrict}` : ""}
                      </p>
                      <p>
                        District consistency: <strong>{summary.districtConsistent ?? "unavailable"}</strong>
                        {typeof summary.distanceToReferenceMetres === "number"
                          ? ` · Distance to reference: ${(summary.distanceToReferenceMetres / 1000).toFixed(2)} km`
                          : ""}
                      </p>
                      {flags.length > 0 && (
                        <p className="flex items-center gap-1 text-amber-900">
                          <ShieldAlert aria-hidden className="size-3.5 shrink-0" />
                          Flags: {flags.join(", ")}
                        </p>
                      )}
                    </div>
                  </div>

                  {item.supportingEvidence && (
                    <p className="rounded-lg border bg-muted/30 p-2.5 text-xs">
                      <strong>Supplier supporting evidence (private):</strong> {item.supportingEvidence}
                    </p>
                  )}

                  {item.coverage.length > 0 && (
                    <div className="text-xs text-muted-foreground">
                      <strong>Requested coverage:</strong>{" "}
                      {item.coverage
                        .map((c) => {
                          const cat = opportunityCategory.safeParse(c.category).data;
                          return `${cat ? opportunityCategoryName(cat) : c.category} (${c.localities.join(", ")})`;
                        })
                        .join(" · ")}
                    </div>
                  )}

                  {item.reviewNotes && (
                    <p className="text-xs text-muted-foreground">
                      <strong>Last review note:</strong> {item.reviewNotes}
                    </p>
                  )}

                  {(isActionable || isApproved) && item.locationProvenance !== "reviewed-synthetic-fixture" && (
                    <div className="space-y-2 border-t pt-3">
                      <label className="block space-y-1 text-xs">
                        <span className="font-semibold">Operator review note (required for changes requested, reject, or revoke)</span>
                        <input
                          type="text"
                          value={notesById[item.id] ?? ""}
                          onChange={(e) => setNotesById((prev) => ({ ...prev, [item.id]: e.target.value }))}
                          placeholder="Document verification check or correction needed"
                          className="focus-ring min-h-11 w-full rounded-lg border bg-background px-3 py-2 text-label"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {item.status === "submitted" && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => runBranchDecision(item.id, "start_review")}
                            className="focus-ring inline-flex min-h-11 items-center rounded-lg border px-3 text-label font-semibold"
                          >
                            Start review
                          </button>
                        )}
                        {isActionable && (
                          <>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => runBranchDecision(item.id, "approve")}
                              className="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-label font-semibold text-white"
                            >
                              <CheckCircle2 aria-hidden className="size-4" />
                              Approve location
                            </button>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => runBranchDecision(item.id, "request_changes")}
                              className="focus-ring inline-flex min-h-11 items-center rounded-lg border border-amber-400 bg-amber-50 px-3 text-label font-semibold text-amber-950"
                            >
                              Request changes
                            </button>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => runBranchDecision(item.id, "reject")}
                              className="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 text-label font-semibold text-red-900"
                            >
                              <XCircle aria-hidden className="size-4" />
                              Reject
                            </button>
                          </>
                        )}
                        {isApproved && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => runBranchDecision(item.id, "revoke")}
                            className="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 text-label font-semibold text-red-900"
                          >
                            <XCircle aria-hidden className="size-4" />
                            Revoke location
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {item.events.length > 0 && (
                    <details className="border-t pt-2 text-xs">
                      <summary className="focus-ring inline-flex min-h-11 cursor-pointer items-center font-semibold">
                        Verification and revision history ({item.events.length})
                      </summary>
                      <ul className="space-y-1 pt-1 text-muted-foreground">
                        {item.events.map((ev) => (
                          <li key={ev.id}>
                            <span className="font-semibold capitalize">{ev.action.replaceAll("_", " ")}</span> ({ev.actorRole}) · Rev {ev.revision}
                            {ev.notes ? ` — ${ev.notes}` : ""}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Imported Nepal Reference Locality Review */}
      <details className="rounded-xl border bg-card p-4">
        <summary className="focus-ring inline-flex min-h-11 cursor-pointer items-center text-card-title font-title">
          Nepal reference locality verification ({readinessSummary.verified} verified · {readinessSummary.imported} imported · {readinessSummary.uncertain} uncertain)
        </summary>
        <p className="mt-1 text-xs text-muted-foreground">
          Priority destinations verified: <strong>{readinessSummary.priorityVerified} / {readinessSummary.priorityTotal}</strong> · Broad centroids (ineligible): <strong>{readinessSummary.broadCentroid}</strong> · Retired: <strong>{readinessSummary.retired}</strong>. Decimal precision alone never establishes accuracy; an explicit review basis is required before verification.
        </p>
        {!referencePlaces.length ? (
          <p className="mt-3 text-label text-muted-foreground">No Nepal reference localities have been imported yet.</p>
        ) : (
          <ul className="mt-3 divide-y">
            {referencePlaces.map((place) => {
              const key = `${place.placeKey}:${place.revision}`;
              const eligibleToVerify =
                !place.isBroadCentroid &&
                place.verificationStatus !== "verified" &&
                place.verificationStatus !== "uncertain";
              return (
                <li key={key} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-label">
                  <div>
                    <p className="font-semibold">
                      {place.locality}
                      {place.nepaliName ? ` (${place.nepaliName})` : ""} · <span className="font-mono text-xs">{place.placeKey}</span>
                      {place.isPriorityDestination ? " · [Priority destination]" : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {[place.district, place.province].filter(Boolean).join(", ")} · {place.latitude.toFixed(5)}, {place.longitude.toFixed(5)} ·{" "}
                      {place.verificationStatus} · accuracy basis: {place.accuracyBasis.replaceAll("_", " ")}
                      {place.isBroadCentroid ? " · Broad centroid (ineligible as matching anchor)" : ""}
                    </p>
                    {place.uncertaintyReason && (
                      <p className="text-xs text-amber-900">Quarantined: {place.uncertaintyReason}</p>
                    )}
                  </div>
                  {eligibleToVerify && (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1 text-xs">
                        <span>Accuracy basis</span>
                        <select
                          value={basisByPlace[key] ?? "corroborated_multiple_sources"}
                          onChange={(e) =>
                            setBasisByPlace((prev) => ({
                              ...prev,
                              [key]: e.target.value as
                                | "operator_field_verification"
                                | "official_survey_reference"
                                | "corroborated_multiple_sources",
                            }))
                          }
                          className="focus-ring min-h-11 rounded border bg-background px-2 py-1"
                        >
                          <option value="corroborated_multiple_sources">Corroborated multiple sources</option>
                          <option value="official_survey_reference">Official survey reference</option>
                          <option value="operator_field_verification">Operator field verification</option>
                        </select>
                      </label>
                      <label className="inline-flex items-center gap-1 text-xs">
                        <span>Accuracy (m)</span>
                        <input
                          type="number"
                          min={1}
                          max={1000}
                          value={precisionByPlace[key] ?? "250"}
                          onChange={(e) => setPrecisionByPlace((prev) => ({ ...prev, [key]: e.target.value }))}
                          className="focus-ring min-h-11 w-20 rounded border px-2 py-1"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => runPlaceDecision(place.placeKey, place.revision, "verify")}
                        className="focus-ring inline-flex min-h-11 items-center rounded-lg bg-brand-navy px-3 text-xs font-semibold text-white"
                      >
                        Verify locality
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </details>

      {/* Dataset Provenance & Attribution */}
      <details className="rounded-xl border bg-card p-4">
        <summary className="focus-ring inline-flex min-h-11 cursor-pointer items-center text-card-title font-title">
          Imported geographic datasets &amp; attribution ({imports.length})
        </summary>
        {!imports.length ? (
          <p className="mt-2 text-label text-muted-foreground">No reference dataset imports recorded yet.</p>
        ) : (
          <ul className="mt-3 divide-y text-xs">
            {imports.map((imp) => (
              <li key={imp.id} className="space-y-0.5 py-2">
                <p className="font-semibold">
                  {imp.sourceName} (v{imp.datasetVersion}) · {imp.recordCount} records
                </p>
                <p className="text-muted-foreground">
                  {imp.license} · {imp.crs} · SHA-256: <span className="font-mono">{imp.checksumSha256.slice(0, 16)}…</span>
                </p>
                <p className="text-muted-foreground">Attribution: {imp.attribution}</p>
              </li>
            ))}
          </ul>
        )}
      </details>
    </div>
  );
}
