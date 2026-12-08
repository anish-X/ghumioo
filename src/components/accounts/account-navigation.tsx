"use client";

import { ArrowLeft, BriefcaseBusiness, Building2, Compass, Heart, LayoutGrid, ShieldCheck, Ticket, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AuthenticatedNavigation } from "@/components/authenticated/navigation";
import { requestsPath } from "@/features/travel-requests/planning";

const items = [
  { href: "/account", label: "Overview", icon: LayoutGrid, exact: true },
  { href: "/account#personal-information", label: "Personal information", icon: UserRound, exact: true },
  { href: requestsPath, label: "My travel requests", icon: Compass },
  { href: "/trips", label: "My Trips", icon: Ticket },
  { href: "/account/saved", label: "Saved experiences", icon: Heart },
  { href: "/account/organizations", label: "My organizations", icon: Building2 },
  { href: "/account/security", label: "Account security", icon: ShieldCheck },
  { href: "/partners/apply", label: "Supplier applications", icon: BriefcaseBusiness },
];

export function AccountNavigation() {
  const pathname = usePathname();
  if (pathname.startsWith(requestsPath + "/") && pathname.endsWith("/edit")) {
    return <Link href={requestsPath} className="focus-ring inline-flex min-h-11 items-center gap-2 text-label font-semibold text-link">
      <ArrowLeft aria-hidden className="size-4" /> My travel requests
    </Link>;
  }
  return <AuthenticatedNavigation label="My account" items={items} />;
}
