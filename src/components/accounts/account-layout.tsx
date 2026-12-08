import type { ReactNode } from "react";
import { Container } from "@/components/layout/layout";

export const accountRobots = { index: false, follow: true } as const;

export function AccountLayout({ title, intro, children, wide = false, auth = false }: {
  title: string; intro?: string; children: ReactNode; wide?: boolean; auth?: boolean;
}) {
  return (
    <Container>
      <section className={`mx-auto space-y-6 ${wide ? "max-w-3xl" : "max-w-md"} ${auth ? "my-section rounded-2xl border border-[#dce5f6] bg-background p-5 sm:p-7" : "py-section"}`}>
        <header className="space-y-2">
          <h1 className="wrap-anywhere text-title font-bold tracking-tight">{title}</h1>
          {intro && <p className="wrap-anywhere text-body text-muted-foreground">{intro}</p>}
        </header>
        {children}
      </section>
    </Container>
  );
}

export function AccountPanel({ title, intro, children, wide = false }: { title: string; intro?: string; children: ReactNode; wide?: boolean }) {
  return (
    <section className={`min-w-0 space-y-5 ${wide ? "max-w-4xl" : "max-w-3xl"}`}>
      <header className="space-y-2">
        <h1 className="wrap-anywhere text-title font-bold tracking-tight">{title}</h1>
        {intro && <p className="wrap-anywhere text-body text-muted-foreground">{intro}</p>}
      </header>
      {children}
    </section>
  );
}
