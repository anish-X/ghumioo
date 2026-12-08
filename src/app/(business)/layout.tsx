import Link from "next/link";
import type { ReactNode } from "react";
import { PrivateLink } from "@/components/authenticated/private-link";
import { WorkspaceHeader, workspaceLink } from "@/components/authenticated/workspace-shell";

export default function BusinessLayout({ children }: { children: ReactNode }) {
  return (
    <div data-workspace-shell="supplier" className="flex flex-1 flex-col bg-(--workspace-canvas)">
      <WorkspaceHeader name="Supplier" home="/supplier" main="business-content">
        <PrivateLink fullPage href="/account" aria-label="Personal account" className={workspaceLink}>
          <span className="sm:hidden">Account</span><span className="hidden sm:inline">Personal account</span>
        </PrivateLink>
        <Link href="/help" className={workspaceLink}>Help</Link>
      </WorkspaceHeader>
      <main id="business-content" tabIndex={-1} className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
