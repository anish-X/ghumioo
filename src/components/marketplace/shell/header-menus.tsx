"use client";

import { ChevronDown, Globe, UserRound } from "lucide-react";
import Link from "next/link";
import { useSignedIn, useSignOut } from "@/components/accounts/session-controls";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { marketplaceLinks } from "@/config/marketplace-navigation";
import { useResponsiveMenu } from "./use-responsive-menu";

const preferences = {
  currency: {
    label: "Currency",
    summary: "NPR",
    active: "Nepalese rupee (NPR)",
    later: "US dollar (USD)",
  },
  language: {
    label: "Language",
    summary: "English",
    active: "English",
    later: "नेपाली",
  },
} as const;

export function PreferenceMenu({ kind }: { kind: keyof typeof preferences }) {
  const { label, summary, active, later } = preferences[kind];
  const [open, setOpen] = useResponsiveMenu();

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="sm" variant="ghost" aria-label={`${label}: ${summary}`} className="gap-1.5 px-2">
          {kind === "language" && <Globe aria-hidden />}
          {summary}<ChevronDown className="text-muted-foreground" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent aria-label={label} align="end" collisionPadding={12} className="w-64 max-w-[calc(100vw-2rem)]">
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value="active">
          <DropdownMenuRadioItem value="active">{active}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="later" disabled>
            <span lang={kind === "language" ? "ne" : undefined}>{later}</span><span className="text-meta">Coming later</span>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AccountMenu() {
  const [open, setOpen] = useResponsiveMenu();
  const signedIn = useSignedIn();
  const { pending, error, signOut } = useSignOut();
  const entries = signedIn ? [marketplaceLinks.profile] : [marketplaceLinks.signIn, marketplaceLinks.register];

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="sm" data-slot="marketplace-account-trigger">
          <UserRound aria-hidden /> Account <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>My account</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {entries.map(({ href, label }) => (
          <DropdownMenuItem key={href} asChild>
            <Link href={href}>{label}</Link>
          </DropdownMenuItem>
        ))}
        {signedIn && <DropdownMenuItem disabled={pending} onSelect={(event) => { event.preventDefault(); void signOut(); }}>
          {pending ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>}
        {error && <p role="alert" className="p-2 text-label text-destructive">{error}</p>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
