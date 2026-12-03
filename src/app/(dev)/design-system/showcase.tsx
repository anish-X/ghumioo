import Image from "next/image";
import { CheckCircle2, CircleAlert, TriangleAlert } from "lucide-react";
import { Separator } from "@/components/ui/separator";
import { ControlExamples, OverlayExamples } from "./examples";

const semanticColours = [
  ["Ink", "--foreground", "bg-foreground"],
  ["Muted text", "--muted-foreground", "bg-muted-foreground"],
  ["Surface", "--background", "bg-background"],
  ["Muted surface", "--muted", "bg-muted"],
  ["Primary action", "--primary", "bg-primary"],
  ["Warm surface", "--secondary", "bg-secondary"],
  ["Focus and links", "--ring", "bg-ring"],
  ["Divider", "--border", "bg-border"],
  ["Control border", "--input", "bg-input"],
  ["Success", "--success", "bg-success"],
  ["Warning", "--warning", "bg-warning"],
  ["Error", "--destructive", "bg-destructive"],
] as const;

const brandColours = [
  ["Navy", "bg-brand-navy"],
  ["Orange", "bg-brand-orange"],
  ["Yellow", "bg-brand-yellow"],
  ["Pink", "bg-brand-pink"],
  ["Cyan", "bg-brand-cyan"],
  ["Blue", "bg-brand-blue"],
  ["Warm gradient", "bg-(image:--brand-warm)"],
  ["Cool gradient", "bg-(image:--brand-cool)"],
] as const;

const typeScale = [
  ["Hero", "Plan a trip through Nepal", "text-hero font-bold tracking-tight"],
  ["Page title", "Explore Pokhara", "text-title font-bold tracking-tight"],
  ["Section title", "Things to do nearby", "text-section font-title"],
  ["Card title", "Sunrise at Sarangkot", "text-card-title font-title"],
  ["Body", "Choose a destination, date and group size.", "text-body"],
  ["Label", "Travel date", "text-label font-medium"],
  ["Metadata", "From NPR 3,500 per guest", "text-meta font-medium tabular-nums"],
] as const;

const imageFrames = [
  ["Hero", "3:1", "aspect-hero"],
  ["Destination", "4:5", "aspect-destination"],
  ["Activity", "3:2", "aspect-activity"],
  ["Stay", "4:3", "aspect-stay"],
  ["Vehicle", "8:5", "aspect-vehicle"],
  ["Gallery", "16:9", "aspect-gallery"],
] as const;

export function DesignSystemShowcase() {
  return (
    <>
      <header className="border-b bg-background">
        <div className="page-container flex min-h-18 flex-wrap items-center justify-between gap-x-6">
          <div className="flex items-center gap-3">
            <Image src="/brand/logo.png" width={40} height={40} alt="" className="rounded-md" unoptimized />
            <span className="text-card-title font-bold">Ghumioo</span>
          </div>
          <nav aria-label="Design system sections" className="flex flex-wrap gap-x-4 sm:gap-x-6">
            <a href="#tokens" className="flex min-h-touch items-center rounded-sm text-label font-semibold hover:text-link">Tokens</a>
            <a href="#controls" className="flex min-h-touch items-center rounded-sm text-label font-semibold hover:text-link">Controls</a>
            <a href="#overlays" className="flex min-h-touch items-center rounded-sm text-label font-semibold hover:text-link">Overlays</a>
          </nav>
        </div>
      </header>
      <main id="showcase" className="page-container space-y-section py-8 lg:py-12">
        <div className="rounded-2xl border bg-secondary px-6 py-8 sm:px-8 lg:px-10 lg:py-10">
          <h1 className="text-hero font-bold tracking-tight">Design system</h1>
          <p className="mt-3 max-w-prose text-body text-muted-foreground">
            Tokens and interactive primitives for Ghumioo’s travel marketplace.
          </p>
        </div>

        <section id="tokens" aria-labelledby="tokens-title" className="scroll-mt-6 space-y-6">
          <h2 id="tokens-title" className="text-section font-title">Colour and brand</h2>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6 lg:gap-4">
            {semanticColours.map(([label, token, swatch]) => (
              <div key={token} className="overflow-hidden rounded-xl border bg-card">
                <div className={`h-14 border-b ${swatch}`} aria-hidden="true" />
                <div className="px-3 py-2.5">
                  <dt className="text-label font-semibold">{label}</dt>
                  <dd className="break-all font-mono text-meta text-muted-foreground">{token}</dd>
                </div>
              </div>
            ))}
          </dl>
          <ul className="grid grid-cols-4 gap-3 lg:grid-cols-8">
            {brandColours.map(([label, swatch]) => (
              <li key={label} className="min-w-0 space-y-1.5">
                <div className={`h-9 rounded-md border ${swatch}`} aria-hidden="true" />
                <span className="block text-meta font-medium text-muted-foreground">{label}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="type-title" className="space-y-6">
          <h2 id="type-title" className="text-section font-title">Typography</h2>
          <dl className="divide-y rounded-xl border px-4 sm:px-6">
            {typeScale.map(([label, sample, style]) => (
              <div key={label} className="grid gap-1 py-4 sm:grid-cols-[8rem_minmax(0,1fr)] sm:items-baseline sm:gap-4">
                <dt className="text-label font-medium text-muted-foreground">{label}</dt>
                <dd className={style}>{sample}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="layout-title" className="space-y-6">
          <h2 id="layout-title" className="text-section font-title">Layout and shape</h2>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border p-4">
              <dt className="text-card-title font-title">Content widths</dt>
              <dd className="mt-2 text-label text-muted-foreground">1200 px page · 800 px search · 256 px filters · 320 px booking</dd>
            </div>
            <div className="rounded-xl border p-4">
              <dt className="text-card-title font-title">Spacing</dt>
              <dd className="mt-2 text-label tabular-nums text-muted-foreground">4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80 px</dd>
            </div>
            <div className="rounded-xl border p-4">
              <dt className="text-card-title font-title">Corners</dt>
              <dd className="mt-2 text-label text-muted-foreground">8 px tags · 12 px controls · 16 px cards · 24 px hero</dd>
            </div>
            <div className="rounded-xl border p-4">
              <dt className="text-card-title font-title">Responsive tiers</dt>
              <dd className="mt-2 text-label text-muted-foreground">Phone below 640 px · tablet from 640 px · desktop from 1024 px</dd>
            </div>
          </dl>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {imageFrames.map(([label, ratio, style]) => (
              <figure key={label} className="min-w-0">
                <div className={`w-full rounded-lg border bg-muted ${style}`} aria-hidden="true" />
                <figcaption className="mt-2 flex flex-wrap justify-between gap-x-2 text-label">
                  <span className="font-semibold">{label}</span>
                  <span className="tabular-nums text-muted-foreground">{ratio}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        <section id="controls" aria-labelledby="controls-title" className="scroll-mt-6 space-y-6">
          <h2 id="controls-title" className="text-section font-title">Buttons and form controls</h2>
          <ControlExamples />
        </section>

        <section id="overlays" aria-labelledby="overlays-title" className="scroll-mt-6 space-y-6">
          <h2 id="overlays-title" className="text-section font-title">Overlays and navigation</h2>
          <OverlayExamples />
        </section>

        <section aria-labelledby="feedback-title" className="space-y-6">
          <h2 id="feedback-title" className="text-section font-title">Feedback</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <p className="flex items-center gap-2 rounded-lg bg-success-surface p-4 text-label font-semibold text-success">
              <CheckCircle2 className="size-5 shrink-0" aria-hidden /> Success
            </p>
            <p className="flex items-center gap-2 rounded-lg bg-warning-surface p-4 text-label font-semibold text-warning">
              <TriangleAlert className="size-5 shrink-0" aria-hidden /> Warning
            </p>
            <p className="flex items-center gap-2 rounded-lg bg-destructive-surface p-4 text-label font-semibold text-destructive">
              <CircleAlert className="size-5 shrink-0" aria-hidden /> Error
            </p>
          </div>
          <Separator />
          <p className="text-label text-muted-foreground">
            Feedback transitions use 120 ms. Overlays fade in over 180 ms and out over 120 ms. Reduced motion removes these transitions.
          </p>
        </section>
      </main>
    </>
  );
}
