import type { ReactNode } from "react";

export function LandingSection({ title, intro, children, id }: { title: string; intro?: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="space-y-5">
      <header className="max-w-2xl space-y-2">
        <h2 className="text-section-title font-title">{title}</h2>
        {intro && <p className="text-body text-muted-foreground">{intro}</p>}
      </header>
      {children}
    </section>
  );
}

export function LandingFaq({ entries }: { entries: readonly (readonly [string, string])[] }) {
  return (
    <LandingSection title="Frequently asked questions">
      <div className="max-w-3xl divide-y border-y">
        {entries.map(([question, answer]) => (
          <details key={question}>
            <summary className="focus-ring cursor-pointer py-4 text-body font-semibold">{question}</summary>
            <p className="pb-4 pr-4 text-body text-muted-foreground">{answer}</p>
          </details>
        ))}
      </div>
    </LandingSection>
  );
}
