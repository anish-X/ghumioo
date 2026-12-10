import type { ReactNode } from "react";
import { headers } from "next/headers";
import { Building2, ChevronsUpDown } from "lucide-react";
import { PrivateLink } from "@/components/authenticated/private-link";
import { WorkspaceColumns, workspaceLink } from "@/components/authenticated/workspace-shell";
import { WorkspaceNav } from "@/components/supplier-onboarding/workspace-nav";
import { geographicMode, geographicVerificationEnabled } from "@/server/geographic-matching/policy";
import { FoundationError } from "@/server/auth/authorization";
import { listSupplierWorkspaces } from "@/server/supplier-onboarding/workspaces";

export default async function SupplierOrganizationLayout({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const organizations = await listSupplierWorkspaces(await headers()).catch((error: unknown) => {
    if (error instanceof FoundationError && error.code === "unauthenticated") return [];
    throw error;
  });
  const current = organizations.find((organization) => organization.id === id);

  // Child routes perform their own live organization authorization.
  if (!current) return children;
  return (
    <WorkspaceColumns context={<>
      <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 border-b bg-background px-3 py-2.5 sm:max-lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:gap-x-3 lg:p-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground"><Building2 aria-hidden className="size-4" /></span>
        <div className="min-w-0">
          <p className="wrap-anywhere text-label font-semibold">{current.display_name}</p>
          <p className="text-xs text-muted-foreground capitalize">{current.role}</p>
        </div>
        <PrivateLink fullPage href="/supplier" className={`${workspaceLink} col-span-2 justify-self-start sm:max-lg:col-span-1 sm:max-lg:justify-self-end`}>
          {organizations.length > 1 ? "Switch organization" : "All workspaces"}
          <ChevronsUpDown aria-hidden className="size-3.5 shrink-0" />
        </PrivateLink>
      </div>
      <WorkspaceNav id={id} canViewOpportunities={current.role !== "member"} geographic={Boolean(geographicMode())} locations={geographicVerificationEnabled()} />
    </>}>
      {children}
    </WorkspaceColumns>
  );
}
