import Image from "next/image";
import type { ReactNode } from "react";
import { PrivateLink } from "./private-link";

export const workspaceLink = "focus-ring inline-flex min-h-11 min-w-0 items-center gap-2 rounded-md text-label font-semibold text-link";

export function WorkspaceHeader({ name, home, main, children }: {
  name: string; home: string; main: string; children: ReactNode;
}) {
  return <>
    <a href={`#${main}`} className="sr-only z-(--layer-popover) rounded-lg bg-background px-4 py-3 text-link focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
      Skip to main content
    </a>
    <header className="border-b bg-background">
      <div className="workspace-width flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1.5">
        <PrivateLink href={home} aria-label={name === "Supplier" ? "Ghumioo supplier workspaces" : "Ghumioo operations"}
          className="focus-ring flex min-h-11 items-center gap-2.5 rounded-md">
          <Image src="/brand/home-lockup.png" width={413} height={101} sizes="112px" className="h-auto w-25 sm:w-28" alt="" />
          <span className={`border-l pl-2.5 text-label font-semibold ${name === "Operations" ? "hidden min-[430px]:inline" : ""}`}>{name}</span>
        </PrivateLink>
        <nav aria-label={`${name} account options`} className="flex min-w-0 flex-wrap items-center gap-x-4">
          {children}
        </nav>
      </div>
    </header>
  </>;
}

export function WorkspaceColumns({ context, children, main }: {
  context: ReactNode; children: ReactNode; main?: string;
}) {
  return <div className="workspace-width grid min-w-0 items-start gap-4 py-4 sm:py-6 lg:grid-cols-[var(--workspace-rail)_minmax(0,1fr)] lg:gap-7">
    <aside className="min-w-0 overflow-hidden rounded-xl border bg-card lg:sticky lg:top-4">
      {context}
    </aside>
    {main ? <main id={main} tabIndex={-1} className="min-w-0">{children}</main> : <div className="min-w-0">{children}</div>}
  </div>;
}
