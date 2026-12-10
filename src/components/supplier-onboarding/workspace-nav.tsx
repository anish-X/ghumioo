"use client";

import { Bell, Building2, MapPin, FileText, Inbox, LayoutGrid, UserRoundCog, UsersRound } from "lucide-react";
import { AuthenticatedNavigation } from "@/components/authenticated/navigation";
import { opportunitiesPath } from "@/features/opportunities/contract";
import { supplierQuotationsPath } from "@/features/quotations/contract";
import { supplierPath } from "@/features/supplier-onboarding/application";

export function WorkspaceNav({ id, canViewOpportunities, geographic, locations }: {
  id: string;
  canViewOpportunities: boolean;
  geographic?: boolean;
  locations?: boolean;
}) {
  const path = supplierPath(id);
  return <AuthenticatedNavigation label="Supplier workspace" workspace fullPage items={[
    { label: "Overview", href: path, icon: LayoutGrid, exact: true },
    ...(canViewOpportunities ? [
      { label: "Opportunities", href: opportunitiesPath(id), icon: Inbox, group: "Sales" },
      { label: "Quotations", href: supplierQuotationsPath(id), icon: FileText, group: "Sales" },
    ] : []),
    ...(canViewOpportunities && geographic ? [
      { label: "Notifications", href: `${path}/notifications`, icon: Bell, group: "Sales" },
    ] : []),
    ...(canViewOpportunities && (geographic || locations) ? [
      { label: "Operating locations", href: `${path}/operating-locations`, icon: MapPin, group: "Business" },
    ] : []),
    { label: "Business profile and coverage", href: `${path}/business`, icon: Building2, group: "Business" },
    { label: "Team and permissions", href: `${path}/team`, icon: UsersRound, group: "Business" },
    { label: "Account security", href: "/account/security", icon: UserRoundCog, group: "Business" },
  ]} />;
}
