"use client";

import { Building2, ClipboardCheck, Clock3, FileSearch, LayoutDashboard, ListChecks, Network, Send, UsersRound } from "lucide-react";
import { AuthenticatedNavigation } from "@/components/authenticated/navigation";
import { matchingPath } from "@/features/opportunities/contract";
import { reviewPath } from "@/features/supplier-onboarding/application";

const base = "/operations/foundation";
const menu = [
  { href: base, label: "Overview", icon: LayoutDashboard, exact: true },
  { href: `${base}/travel-requests`, label: "Travel requests", icon: ListChecks, group: "Requests and offers" },
  { href: matchingPath, label: "Matching", icon: Network, group: "Requests and offers" },
  { href: `${base}/grants`, label: "Opportunities", icon: Send, group: "Requests and offers" },
  { href: `${base}/quotations`, label: "Fixture offer review", icon: FileSearch, group: "Requests and offers" },
  { href: reviewPath, label: "Supplier applications", icon: ClipboardCheck, group: "Suppliers" },
  { href: `${base}/supplier-organizations`, label: "Supplier organizations", icon: Building2, group: "Suppliers" },
  { href: `${base}/users`, label: "User administration", icon: UsersRound, group: "Platform" },
  { href: `${base}/activity`, label: "Audit and activity", icon: Clock3, group: "Platform" },
];

export function OperationsNavigation({ geographic, quotationMode, platform }: {
  geographic: boolean; quotationMode: "management" | "legacy" | "hidden"; platform: boolean;
}) {
  const quotationPath = `${base}/quotations`;
  const items = menu.filter(item => item.href === quotationPath ? quotationMode !== "hidden" : platform).map(item => {
    if (geographic && item.href === matchingPath) return { ...item, href: `${base}/geographic-matching`, label: "Geographic matching" };
    if (quotationMode === "management" && item.href === quotationPath) return { ...item, label: "Quotation management" };
    return item;
  });
  return <AuthenticatedNavigation label="Operations navigation" workspace fullPage items={items} />;
}
