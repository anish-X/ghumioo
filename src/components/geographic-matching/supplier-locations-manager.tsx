"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Crosshair, MapPin, Plus, RotateCcw, Search, Send } from "lucide-react";
import { opportunityCategoryName } from "@/components/opportunities/details";
import { opportunityCategory, type OpportunityCategory } from "@/features/opportunities/contract";
import { estimatePrecisionFromDecimalInput, type LocationValidationSummary } from "@/features/geographic-matching/validation";
import {
  closeSupplierBranchAction,
  saveSupplierBranchDraftAction,
  searchSupplierReferencePlacesAction,
  submitSupplierBranchAction,
} from "@/server/geographic-matching/actions";
import type { BranchChangeType, LocationEventItem, ReferencePlaceOption } from "@/server/geographic-matching/locations";

export type SupplierLocationItem = {
  id: string;
  branchId: string;
  revision: number;
  changeType: BranchChangeType;
  branchName: string;
  businessAddress: string;
  placeKey: string;
  placeRevision: number;
  locality: string;
  nepaliName: string | null;
  district: string | null;
  province: string | null;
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
  coverage: {
    category: string;
    localityKeys: string[];
    localities: string[];
    unitCapacity: number | null;
    partyCapacity: number | null;
    capabilities: string[];
  }[];
  events: LocationEventItem[];
};

const statusLabels: Record<string, string> = {
  draft: "Draft",
  submitted: "Submitted for review",
  under_review: "Under review",
  approved: "Verified and approved",
  changes_requested: "Changes requested",
  rejected: "Rejected",
  revoked: "Revoked",
};

const statusStyles: Record<string, string> = {
  draft: "border-border bg-muted text-foreground",
  submitted: "border-amber-300 bg-amber-50 text-amber-950",
  under_review: "border-sky-300 bg-sky-50 text-sky-950",
  approved: "border-emerald-300 bg-emerald-50 text-emerald-950",
  changes_requested: "border-orange-300 bg-orange-50 text-orange-950",
  rejected: "border-red-300 bg-red-50 text-red-950",
  revoked: "border-border bg-muted text-muted-foreground",
};

// Offline-safe Nepal coordinate canvas (longitude 80..89, latitude 26..31).
function projectToCanvas(lat: number, lon: number) {
  const x = ((lon - 80) / 9) * 360;
  const y = ((31 - lat) / 5) * 200;
  return { x: Math.max(4, Math.min(356, x)), y: Math.max(4, Math.min(196, y)) };
}

export function SupplierLocationsManager({
  organizationId,
  approvedCategories,
  initialReferencePlaces,
  locations,
}: {
  organizationId: string;
  approvedCategories: OpportunityCategory[];
  initialReferencePlaces: ReferencePlaceOption[];
  locations: SupplierLocationItem[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [showForm, setShowForm] = useState(locations.length === 0 && approvedCategories.length > 0);
  const [editingLocationId, setEditingLocationId] = useState<string | undefined>();
  const [reviseBranchId, setReviseBranchId] = useState<string | undefined>();
  const [changeType, setChangeType] = useState<BranchChangeType>("initial");
  const [closingLocationId, setClosingLocationId] = useState<string | null>(null);
  const [closeReason, setCloseReason] = useState("");

  const [branchName, setBranchName] = useState("");
  const [businessAddress, setBusinessAddress] = useState("");
  const [placeQuery, setPlaceQuery] = useState("");
  const [placeResults, setPlaceResults] = useState<ReferencePlaceOption[]>(initialReferencePlaces);
  const [selectedPlace, setSelectedPlace] = useState<ReferencePlaceOption | null>(initialReferencePlaces[0] ?? null);
  const [latitudeText, setLatitudeText] = useState(initialReferencePlaces[0] ? initialReferencePlaces[0].latitude.toFixed(5) : "");
  const [longitudeText, setLongitudeText] = useState(initialReferencePlaces[0] ? initialReferencePlaces[0].longitude.toFixed(5) : "");
  const [coordinateSource, setCoordinateSource] = useState<"manual_entry" | "map_selection" | "browser_geolocation">("manual_entry");
  const [supportingEvidence, setSupportingEvidence] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<OpportunityCategory[]>(
    approvedCategories.length ? [approvedCategories[0]!] : [],
  );
  const [unitCapacity, setUnitCapacity] = useState("10");
  const [partyCapacity, setPartyCapacity] = useState("40");
  const [feedback, setFeedback] = useState<{ error?: boolean; message: string } | null>(null);
  const [geoHelperMessage, setGeoHelperMessage] = useState<string | null>(null);

  const estimatedPrecision = estimatePrecisionFromDecimalInput(latitudeText, longitudeText);
  const parsedLat = Number(latitudeText);
  const parsedLon = Number(longitudeText);
  const hasValidPreviewPoint =
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLon) &&
    parsedLat >= 26 &&
    parsedLat <= 31 &&
    parsedLon >= 80 &&
    parsedLon <= 89;

  function resetForNewBranch() {
    setEditingLocationId(undefined);
    setReviseBranchId(undefined);
    setChangeType("initial");
    setBranchName("");
    setBusinessAddress("");
    const first = initialReferencePlaces[0] ?? null;
    setSelectedPlace(first);
    setLatitudeText(first ? first.latitude.toFixed(5) : "");
    setLongitudeText(first ? first.longitude.toFixed(5) : "");
    setCoordinateSource("manual_entry");
    setSupportingEvidence("");
    setSelectedCategories(approvedCategories.length ? [approvedCategories[0]!] : []);
    setUnitCapacity("10");
    setPartyCapacity("40");
    setFeedback(null);
    setShowForm(true);
  }

  function loadLocationIntoForm(loc: SupplierLocationItem, mode: "edit" | "revise", presetChangeType?: BranchChangeType) {
    setEditingLocationId(mode === "edit" ? loc.id : undefined);
    setReviseBranchId(mode === "revise" ? loc.branchId : undefined);
    setChangeType(
      presetChangeType ??
        (mode === "revise"
          ? loc.status === "approved"
            ? "non_geographic_correction"
            : "material_relocation"
          : loc.changeType),
    );
    setBranchName(loc.branchName);
    setBusinessAddress(loc.businessAddress);
    const match = placeResults.find((p) => p.placeKey === loc.placeKey) ?? {
      placeKey: loc.placeKey,
      revision: loc.placeRevision,
      locality: loc.locality,
      nepaliName: loc.nepaliName,
      district: loc.district,
      province: loc.province,
      municipality: null,
      adminLevel: "locality",
      latitude: loc.latitude,
      longitude: loc.longitude,
      isBroadCentroid: false,
      isPriorityDestination: false,
      verificationStatus: "verified",
      uncertaintyReason: "",
      accuracyBasis: "corroborated_multiple_sources" as const,
      provenance: "geonames-cc-by-4",
    };
    setSelectedPlace(match);
    setLatitudeText(loc.latitude.toFixed(5));
    setLongitudeText(loc.longitude.toFixed(5));
    setCoordinateSource("manual_entry");
    setSupportingEvidence(loc.supportingEvidence);
    const cats = loc.coverage
      .map((c) => opportunityCategory.safeParse(c.category).data)
      .filter((c): c is OpportunityCategory => Boolean(c && approvedCategories.includes(c)));
    setSelectedCategories(cats.length ? cats : approvedCategories.slice(0, 1));
    setUnitCapacity(loc.coverage[0]?.unitCapacity ? String(loc.coverage[0].unitCapacity) : "10");
    setPartyCapacity(loc.coverage[0]?.partyCapacity ? String(loc.coverage[0].partyCapacity) : "40");
    setFeedback(null);
    setShowForm(true);
  }

  function handleSearchPlaces() {
    startTransition(async () => {
      const result = await searchSupplierReferencePlacesAction(organizationId, placeQuery);
      if (result.error) {
        setFeedback({ error: true, message: result.error });
        return;
      }
      setPlaceResults(result.places);
      if (result.places.length === 1) {
        const only = result.places[0]!;
        setSelectedPlace(only);
      }
    });
  }

  function handleBrowserLocation() {
    setGeoHelperMessage(null);
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGeoHelperMessage("Browser geolocation is unavailable in this environment. Enter coordinates manually.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(5));
        const lon = Number(position.coords.longitude.toFixed(5));
        if (lat < 26 || lat > 31 || lon < 80 || lon > 89) {
          setGeoHelperMessage("Detected coordinates fall outside Nepal. Enter your actual Nepal branch coordinates manually.");
          return;
        }
        setLatitudeText(lat.toFixed(5));
        setLongitudeText(lon.toFixed(5));
        setCoordinateSource("browser_geolocation");
        setGeoHelperMessage("Coordinates populated from browser geolocation. Confirm accuracy before saving; geolocation does not verify business ownership.");
      },
      () => {
        setGeoHelperMessage("Browser location permission was declined or unavailable. Enter your branch coordinates manually.");
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 },
    );
  }

  function handleCanvasClick(event: React.MouseEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const xRatio = (event.clientX - rect.left) / rect.width;
    const yRatio = (event.clientY - rect.top) / rect.height;
    const lon = Number((80 + xRatio * 9).toFixed(5));
    const lat = Number((31 - yRatio * 5).toFixed(5));
    if (lat >= 26 && lat <= 31 && lon >= 80 && lon <= 89) {
      setLatitudeText(lat.toFixed(5));
      setLongitudeText(lon.toFixed(5));
      setCoordinateSource("map_selection");
    }
  }

  function toggleCategory(cat: OpportunityCategory) {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((item) => item !== cat) : [...prev, cat],
    );
  }

  function handleSaveDraft(submitAfterSave: boolean) {
    setFeedback(null);
    if (!selectedPlace) {
      setFeedback({ error: true, message: "Select a Nepal reference locality first." });
      return;
    }
    if (!selectedCategories.length) {
      setFeedback({ error: true, message: "Select at least one approved service category for this branch." });
      return;
    }
    const lat = Number(latitudeText);
    const lon = Number(longitudeText);
    const unitCap = unitCapacity.trim() ? Number(unitCapacity) : null;
    const partyCap = partyCapacity.trim() ? Number(partyCapacity) : null;

    startTransition(async () => {
      const saved = await saveSupplierBranchDraftAction(organizationId, {
        ...(editingLocationId ? { locationId: editingLocationId } : {}),
        ...(reviseBranchId ? { reviseBranchId } : {}),
        changeType,
        branchName,
        businessAddress,
        placeKey: selectedPlace.placeKey,
        latitude: lat,
        longitude: lon,
        coordinatePrecisionMetres: estimatedPrecision && estimatedPrecision <= 1000 ? estimatedPrecision : null,
        coordinateSource,
        supportingEvidence,
        coverage: selectedCategories.map((category) => ({
          category,
          localityKeys: [selectedPlace.placeKey],
          unitCapacity: Number.isInteger(unitCap) && unitCap! > 0 ? unitCap : null,
          partyCapacity: Number.isInteger(partyCap) && partyCap! > 0 ? partyCap : null,
          capabilities: [],
        })),
      });

      if (saved.error || !saved.locationId) {
        setFeedback({ error: true, message: saved.message });
        return;
      }

      if (submitAfterSave) {
        const submitted = await submitSupplierBranchAction(organizationId, saved.locationId);
        setFeedback(submitted);
        if (!submitted.error) {
          setShowForm(false);
          setEditingLocationId(undefined);
          setReviseBranchId(undefined);
          router.refresh();
        }
        return;
      }

      setEditingLocationId(saved.locationId);
      setReviseBranchId(undefined);
      setFeedback(saved);
      router.refresh();
    });
  }

  function handleSubmitExisting(locationId: string) {
    setFeedback(null);
    startTransition(async () => {
      const result = await submitSupplierBranchAction(organizationId, locationId);
      setFeedback(result);
      if (!result.error) router.refresh();
    });
  }

  function handleCloseBranch(locationId: string) {
    setFeedback(null);
    startTransition(async () => {
      const result = await closeSupplierBranchAction(organizationId, locationId, closeReason);
      setFeedback(result);
      if (!result.error) {
        setClosingLocationId(null);
        setCloseReason("");
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role={feedback.error ? "alert" : "status"}
          className={`rounded-xl border p-3 text-label ${
            feedback.error
              ? "border-red-300 bg-red-50 text-red-900"
              : "border-emerald-300 bg-emerald-50 text-emerald-950"
          }`}
        >
          {feedback.message}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-label text-muted-foreground">
          Each operating branch is reviewed by Ghumioo before becoming eligible for geographic matching. Approved branches cannot be edited in place—submit a new revision for material changes.
        </p>
        {approvedCategories.length > 0 && (
          <button
            type="button"
            onClick={resetForNewBranch}
            className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand-navy px-4 py-2 text-label font-semibold text-white hover:opacity-95"
          >
            <Plus aria-hidden className="size-4" />
            Add operating branch
          </button>
        )}
      </div>

      {approvedCategories.length === 0 && (
        <p className="rounded-xl border bg-muted/40 p-4 text-label text-muted-foreground">
          Your supplier organization does not currently have approved service categories. Complete supplier onboarding approval before submitting operating branches.
        </p>
      )}

      {showForm && approvedCategories.length > 0 && (
        <section aria-label="Operating branch form" className="space-y-5 rounded-xl border bg-card p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <div>
              <h2 className="text-card-title font-title">
                {reviseBranchId ? "Submit new branch revision" : editingLocationId ? "Edit branch draft" : "New operating branch"}
              </h2>
              <p className="text-xs text-muted-foreground">
                Provide your actual operating branch coordinates separately from the reference locality.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="focus-ring inline-flex min-h-11 items-center rounded-lg border px-3 text-label"
            >
              Close
            </button>
          </div>

          {reviseBranchId && (
            <fieldset className="space-y-2 rounded-lg border bg-muted/20 p-3 text-label">
              <legend className="font-semibold">Reason for this branch revision</legend>
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="radio"
                  name="branch-change-type"
                  checked={changeType === "non_geographic_correction"}
                  onChange={() => setChangeType("non_geographic_correction")}
                  className="mt-1 size-4"
                />
                <span>
                  <strong>Non-geographic correction</strong> — Update branch name, address wording, notes, or coverage without moving operating coordinates (&le; 100 m). Your current approved location stays eligible until review.
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="radio"
                  name="branch-change-type"
                  checked={changeType === "material_relocation"}
                  onChange={() => setChangeType("material_relocation")}
                  className="mt-1 size-4"
                />
                <span>
                  <strong>Material relocation (effective immediately)</strong> — This branch has moved to new coordinates or a new locality. Submitting ends eligibility at the old coordinates immediately while the replacement awaits review.
                </span>
              </label>
              <p className="text-xs text-muted-foreground">
                Future-effective scheduled relocations are not enabled yet. Submit a relocation once the move takes effect, or add a separate branch if operating both locations.
              </p>
            </fieldset>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 text-label">
              <span className="font-semibold">Branch name</span>
              <input
                type="text"
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
                placeholder="e.g. Pokhara Lakeside Dispatch Office"
                className="focus-ring min-h-11 w-full rounded-lg border bg-background px-3 py-2"
                required
              />
            </label>
            <label className="space-y-1.5 text-label">
              <span className="font-semibold">Business street address</span>
              <input
                type="text"
                value={businessAddress}
                onChange={(e) => setBusinessAddress(e.target.value)}
                placeholder="e.g. Ward 6, Lakeside Road, Pokhara"
                className="focus-ring min-h-11 w-full rounded-lg border bg-background px-3 py-2"
                required
              />
            </label>
          </div>

          {/* Local Nepal Reference Locality Search */}
          <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-[200px] flex-1 space-y-1.5 text-label">
                <span className="font-semibold">Search Nepal reference locality (local gazetteer)</span>
                <input
                  type="search"
                  value={placeQuery}
                  onChange={(e) => setPlaceQuery(e.target.value)}
                  placeholder="Search English or Nepali name, district, or province"
                  className="focus-ring min-h-11 w-full rounded-lg border bg-background px-3 py-2"
                />
              </label>
              <button
                type="button"
                onClick={handleSearchPlaces}
                disabled={isPending}
                className="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-lg border bg-background px-4 text-label font-semibold"
              >
                <Search aria-hidden className="size-4" />
                Search
              </button>
            </div>

            <label className="block space-y-1.5 text-label">
              <span className="font-semibold">Selected reference locality</span>
              <select
                value={selectedPlace?.placeKey ?? ""}
                onChange={(e) => {
                  const found = placeResults.find((p) => p.placeKey === e.target.value) ?? null;
                  setSelectedPlace(found);
                }}
                className="focus-ring min-h-11 w-full rounded-lg border bg-background px-3 py-2"
              >
                <option value="">Choose a Nepal reference locality</option>
                {placeResults.map((place) => (
                  <option key={`${place.placeKey}:${place.revision}`} value={place.placeKey}>
                    {place.locality}
                    {place.nepaliName ? ` (${place.nepaliName})` : ""}
                    {place.district ? ` · ${place.district}` : ""}
                    {place.province ? `, ${place.province}` : ""}
                    {place.isBroadCentroid ? " [Administrative area]" : ""}
                  </option>
                ))}
              </select>
            </label>
            {selectedPlace && (
              <p className="text-xs text-muted-foreground">
                Reference locality center: {selectedPlace.latitude.toFixed(5)}, {selectedPlace.longitude.toFixed(5)} · Status: {selectedPlace.verificationStatus}
                {selectedPlace.isBroadCentroid ? " · Broad administrative centroid (not a precise branch coordinate)." : ""}
              </p>
            )}
          </div>

          {/* Coordinate Selection + Offline-Safe Coordinate Canvas */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1.5 text-label">
                  <span className="font-semibold">Branch latitude (WGS84)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={latitudeText}
                    onChange={(e) => {
                      setLatitudeText(e.target.value);
                      setCoordinateSource("manual_entry");
                    }}
                    placeholder="28.20960"
                    className="focus-ring min-h-11 w-full rounded-lg border bg-background px-3 py-2 font-mono"
                  />
                </label>
                <label className="space-y-1.5 text-label">
                  <span className="font-semibold">Branch longitude (WGS84)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={longitudeText}
                    onChange={(e) => {
                      setLongitudeText(e.target.value);
                      setCoordinateSource("manual_entry");
                    }}
                    placeholder="83.98560"
                    className="focus-ring min-h-11 w-full rounded-lg border bg-background px-3 py-2 font-mono"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleBrowserLocation}
                  className="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-lg border bg-background px-3 text-label"
                >
                  <Crosshair aria-hidden className="size-4" />
                  Use browser location (optional)
                </button>
                <span className="text-xs text-muted-foreground">
                  Source: {coordinateSource.replaceAll("_", " ")}
                  {estimatedPrecision !== undefined
                    ? ` · Input decimal resolution ≤ ${estimatedPrecision} m (formatting precision only; not proof of accuracy)`
                    : ""}
                </span>
              </div>
              {geoHelperMessage && <p className="text-xs text-muted-foreground">{geoHelperMessage}</p>}
              {estimatedPrecision !== undefined && estimatedPrecision > 1000 && (
                <p className="text-xs font-semibold text-red-700">
                  Enter at least 3 decimal places (≤ 1,000 m precision) so your branch can be verified.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <p className="text-label font-semibold">Nepal coordinate preview (offline-safe)</p>
              <svg
                viewBox="0 0 360 200"
                role="img"
                aria-label="Interactive Nepal coordinate selector (80°E to 89°E, 26°N to 31°N)"
                onClick={handleCanvasClick}
                className="h-44 w-full cursor-crosshair rounded-lg border bg-slate-50"
              >
                <rect x="0" y="0" width="360" height="200" fill="#f8fafc" />
                {[1, 2, 3, 4].map((i) => (
                  <line key={`h-${i}`} x1="0" y1={i * 40} x2="360" y2={i * 40} stroke="#e2e8f0" strokeWidth="1" />
                ))}
                {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                  <line key={`v-${i}`} x1={i * 40} y1="0" x2={i * 40} y2="200" stroke="#e2e8f0" strokeWidth="1" />
                ))}
                <text x="8" y="16" fontSize="10" fill="#64748b">31°N, 80°E</text>
                <text x="292" y="192" fontSize="10" fill="#64748b">26°N, 89°E</text>
                {selectedPlace && (() => {
                  const refPt = projectToCanvas(selectedPlace.latitude, selectedPlace.longitude);
                  return (
                    <g>
                      <circle cx={refPt.x} cy={refPt.y} r="5" fill="none" stroke="#1e3a8a" strokeWidth="2" />
                      <title>Reference locality: {selectedPlace.locality}</title>
                    </g>
                  );
                })()}
                {hasValidPreviewPoint && (() => {
                  const pt = projectToCanvas(parsedLat, parsedLon);
                  return (
                    <g>
                      <circle cx={pt.x} cy={pt.y} r="6" fill="#f97316" stroke="#ffffff" strokeWidth="2" />
                      <title>Selected branch coordinates: {parsedLat.toFixed(5)}, {parsedLon.toFixed(5)}</title>
                    </g>
                  );
                })()}
              </svg>
              <p className="text-xs text-muted-foreground">
                Orange pin: your branch coordinates · Navy ring: reference locality center. Click anywhere on the grid or enter exact coordinates manually.
              </p>
            </div>
          </div>

          {/* Approved Category Coverage */}
          <fieldset className="space-y-2">
            <legend className="text-label font-semibold">Approved service categories at this branch</legend>
            <div className="flex flex-wrap gap-2">
              {approvedCategories.map((cat) => {
                const checked = selectedCategories.includes(cat);
                return (
                  <label
                    key={cat}
                    className={`focus-ring inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-label ${
                      checked ? "border-brand-navy bg-brand-navy/5 font-semibold" : "bg-background"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCategory(cat)}
                      className="size-4"
                    />
                    {opportunityCategoryName(cat)}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 text-label">
              <span className="font-semibold">Unit capacity per request (optional)</span>
              <input
                type="number"
                min={1}
                max={100000}
                value={unitCapacity}
                onChange={(e) => setUnitCapacity(e.target.value)}
                className="focus-ring min-h-11 w-full rounded-lg border bg-background px-3 py-2"
              />
            </label>
            <label className="space-y-1.5 text-label">
              <span className="font-semibold">Party capacity (optional)</span>
              <input
                type="number"
                min={1}
                max={100000}
                value={partyCapacity}
                onChange={(e) => setPartyCapacity(e.target.value)}
                className="focus-ring min-h-11 w-full rounded-lg border bg-background px-3 py-2"
              />
            </label>
          </div>

          <label className="block space-y-1.5 text-label">
            <span className="font-semibold">Supporting verification notes (private to Ghumioo reviewers)</span>
            <textarea
              rows={3}
              value={supportingEvidence}
              onChange={(e) => setSupportingEvidence(e.target.value)}
              placeholder="Landmark details, registration office reference, or operating hours to assist Ghumioo review."
              className="focus-ring w-full rounded-lg border bg-background px-3 py-2"
            />
          </label>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              disabled={isPending}
              onClick={() => handleSaveDraft(false)}
              className="focus-ring inline-flex min-h-11 items-center rounded-lg border bg-background px-4 text-label font-semibold"
            >
              Save draft
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => handleSaveDraft(true)}
              className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand-navy px-4 text-label font-semibold text-white"
            >
              <Send aria-hidden className="size-4" />
              Save and submit for verification
            </button>
          </div>
        </section>
      )}

      {/* Existing Branches List */}
      {!locations.length ? (
        <p className="rounded-xl border p-4 text-label text-muted-foreground">
          Your workspace has no operating locations yet. Add a branch draft above and submit it for Ghumioo verification.
        </p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {locations.map((location) => {
            const canEdit = ["draft", "changes_requested"].includes(location.status) && location.locationProvenance !== "reviewed-synthetic-fixture";
            const canRevise = ["approved", "rejected", "revoked"].includes(location.status) && location.locationProvenance !== "reviewed-synthetic-fixture";
            return (
              <li key={location.id} className="flex flex-col justify-between space-y-3 rounded-xl border bg-card p-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-card-title font-title">{location.branchName}</h3>
                      <p className="text-label text-muted-foreground">
                        {location.locality}
                        {[location.district, location.province].filter(Boolean).length
                          ? ` · ${[location.district, location.province].filter(Boolean).join(", ")}`
                          : ""}
                      </p>
                    </div>
                    <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusStyles[location.status] ?? statusStyles.draft}`}>
                      {statusLabels[location.status] ?? location.status}
                    </span>
                  </div>

                  {location.businessAddress && (
                    <p className="flex items-start gap-1.5 text-label">
                      <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      <span>{location.businessAddress}</span>
                    </p>
                  )}

                  <p className="font-mono text-xs text-muted-foreground">
                    Coordinates: {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)} · Revision {location.revision}
                    {location.locationProvenance === "reviewed-synthetic-fixture" ? " · Synthetic fixture" : ""}
                  </p>

                  {location.reviewNotes && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs text-amber-950">
                      <span className="font-semibold">Ghumioo review note:</span> {location.reviewNotes}
                    </div>
                  )}

                  {location.coverage.length > 0 && (
                    <ul className="divide-y border-t pt-1">
                      {location.coverage.map((scope) => {
                        const cat = opportunityCategory.safeParse(scope.category).data;
                        return (
                          <li key={scope.category} className="py-1.5 text-label">
                            <p className="font-semibold">{cat ? opportunityCategoryName(cat) : scope.category}</p>
                            <p className="text-xs text-muted-foreground">
                              {scope.localities.join(", ")}
                              {scope.unitCapacity !== null ? ` · Units: ${scope.unitCapacity}` : ""}
                              {scope.partyCapacity !== null ? ` · Party: ${scope.partyCapacity}` : ""}
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={() => loadLocationIntoForm(location, "edit")}
                        className="focus-ring inline-flex min-h-11 items-center rounded-lg border px-3 text-label font-semibold"
                      >
                        Edit draft
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleSubmitExisting(location.id)}
                        className="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand-navy px-3 text-label font-semibold text-white"
                      >
                        <Send aria-hidden className="size-3.5" />
                        Submit for review
                      </button>
                    </>
                  )}
                  {canRevise && (
                    <div className="flex flex-wrap items-center gap-2">
                      {location.status === "approved" && (
                        <>
                          <button
                            type="button"
                            onClick={() => loadLocationIntoForm(location, "revise", "non_geographic_correction")}
                            className="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-label font-semibold"
                          >
                            <RotateCcw aria-hidden className="size-3.5" />
                            Correct details
                          </button>
                          <button
                            type="button"
                            onClick={() => loadLocationIntoForm(location, "revise", "material_relocation")}
                            className="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-50 px-3 text-label font-semibold text-amber-950"
                          >
                            Declare relocation
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setClosingLocationId(location.id);
                              setCloseReason("");
                            }}
                            className="focus-ring inline-flex min-h-11 items-center rounded-lg border border-red-300 bg-red-50 px-3 text-label font-semibold text-red-900"
                          >
                            Close branch
                          </button>
                        </>
                      )}
                      {location.status !== "approved" && (
                        <button
                          type="button"
                          onClick={() => loadLocationIntoForm(location, "revise", "material_relocation")}
                          className="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-label font-semibold"
                        >
                          <RotateCcw aria-hidden className="size-3.5" />
                          Submit new revision
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {closingLocationId === location.id && (
                  <div className="space-y-2 rounded-lg border border-red-200 bg-red-50/50 p-3 text-label">
                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-red-950">Reason for closing this operating branch</span>
                      <input
                        type="text"
                        value={closeReason}
                        onChange={(e) => setCloseReason(e.target.value)}
                        placeholder="e.g. Branch permanently closed"
                        className="focus-ring min-h-11 w-full rounded-lg border bg-background px-3 py-2 text-label"
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleCloseBranch(location.id)}
                        className="focus-ring inline-flex min-h-11 items-center rounded-lg bg-red-700 px-3 text-xs font-semibold text-white"
                      >
                        Confirm branch closure
                      </button>
                      <button
                        type="button"
                        onClick={() => setClosingLocationId(null)}
                        className="focus-ring inline-flex min-h-11 items-center rounded-lg border bg-background px-3 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
