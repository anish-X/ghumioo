"use client";

import type { LucideIcon } from "lucide-react";
import { ChevronDown } from "lucide-react";
import { usePathname } from "next/navigation";
import { PrivateLink } from "./private-link";

type NavItem = { href: string; label: string; icon: LucideIcon; exact?: boolean; group?: string };

export function AuthenticatedNavigation({ label, items, fullPage = false, workspace = false }: {
  label: string; items: readonly NavItem[]; fullPage?: boolean; workspace?: boolean;
}) {
  const pathname = usePathname();
  const active = items.find(({ href, exact }) => pathname === href || (!exact && pathname.startsWith(href + "/")));
  function links() {
    return <ul className="space-y-1">
      {items.map(({ href, label, icon: Icon, group }, index) => <li key={href}>
        {group && group !== items[index - 1]?.group && <p className="px-3 pb-1 pt-2 text-xs font-semibold text-muted-foreground">{group}</p>}
        <PrivateLink href={href} fullPage={fullPage} aria-label={label} aria-current={active?.href === href ? "page" : undefined}
          className={`focus-ring relative flex min-h-11 items-center gap-2.5 rounded-md px-3 text-label ${active?.href === href ? "bg-accent font-semibold text-link" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
          <Icon aria-hidden className="size-4 shrink-0" /><span className="wrap-anywhere">{label}</span>
        </PrivateLink>
      </li>)}
    </ul>;
  }
  return <nav aria-label={label} className={workspace ? "min-w-0 bg-card p-2" : "min-w-0 rounded-xl border bg-background p-2"}>
    <div className="hidden lg:block">{links()}</div>
    {/* The browser can toggle this native disclosure before React hydrates. */}
    <details className="group lg:hidden" key={pathname} suppressHydrationWarning>
      <summary className="focus-ring flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg bg-muted px-3 text-label font-semibold [&::-webkit-details-marker]:hidden">
        <span>{workspace && <span className="text-muted-foreground">Menu / </span>}{active?.label ?? label}</span><ChevronDown aria-hidden className="size-4 group-open:rotate-180" />
      </summary>
      <div className="pt-2">{links()}</div>
    </details>
  </nav>;
}
