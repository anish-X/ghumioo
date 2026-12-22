"use client";

import { Bell, Building2, ClipboardCheck, Clock3, FileSearch, LayoutDashboard, ListChecks, Network, PanelsTopLeft, ReceiptText, Send, UsersRound } from "lucide-react";
import { AuthenticatedNavigation } from "@/components/authenticated/navigation";
import { matchingPath } from "@/features/opportunities/contract";
import { reviewPath } from "@/features/supplier-onboarding/application";
import { checkoutOperationsPath } from "@/features/checkout/contract";
import { websiteContentPath } from "@/features/editorial/contract";

const base = "/operations/foundation";
const notificationsPath = `${base}/notifications`;
const menu = [
  { href: base, label: "Overview", icon: LayoutDashboard, exact: true },
  { href: `${base}/travel-requests`, label: "Travel requests", icon: ListChecks, group: "Requests and offers" },
  { href: matchingPath, label: "Matching", icon: Network, group: "Requests and offers" },
  { href: `${base}/grants`, label: "Opportunities", icon: Send, group: "Requests and offers" },
  { href: `${base}/quotations`, label: "Fixture offer review", icon: FileSearch, group: "Requests and offers" },
  { href: checkoutOperationsPath, label: "Payment orders", icon: ReceiptText, group: "Requests and offers" },
  { href: reviewPath, label: "Supplier applications", icon: ClipboardCheck, group: "Suppliers" },
  { href: `${base}/supplier-organizations`, label: "Supplier organizations", icon: Building2, group: "Suppliers" },
  { href: notificationsPath, label: "Notifications", icon: Bell, group: "Platform" },
  { href: `${base}/users`, label: "User administration", icon: UsersRound, group: "Platform" },
  { href: `${base}/activity`, label: "Audit and activity", icon: Clock3, group: "Platform" },
  { href: websiteContentPath, label: "Website content", icon: PanelsTopLeft, group: "Platform" },
];

export function OperationsNavigation({ checkout, geographic, locationVerification, notifications, packageExceptions, quotationMode, platform, websiteContent }: {
  checkout: boolean;
  geographic: boolean;
  locationVerification?: boolean;
  notifications?: boolean;
  packageExceptions?: boolean;
  quotationMode: "management" | "legacy" | "hidden";
  platform: boolean;
  websiteContent?: boolean;
}) {
  const quotationPath = `${base}/quotations`;
  const items = menu.filter(item => {
    if (item.href === checkoutOperationsPath) return checkout;
    if (item.href === quotationPath) return Boolean(packageExceptions) || quotationMode !== "hidden";
    if (item.href === notificationsPath) return Boolean(notifications);
    if (item.href === websiteContentPath) return platform && Boolean(websiteContent);
    return platform;
  }).map(item => {
    if ((geographic || locationVerification) && item.href === matchingPath) {
      return { ...item, href: `${base}/geographic-matching`, label: geographic ? "Geographic matching" : "Location verification" };
    }
    if (packageExceptions && item.href === quotationPath) return { ...item, href: `${quotationPath}/packages`, label: "Package quotation exceptions" };
    if (quotationMode === "management" && item.href === quotationPath) return { ...item, label: "Quotation management" };
    return item;
  });
  return <AuthenticatedNavigation label="Operations navigation" workspace fullPage items={items} />;
}
