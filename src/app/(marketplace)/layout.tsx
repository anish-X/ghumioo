import type { ReactNode } from "react";
import { AccountSessionProvider } from "@/components/accounts/session-controls";
import { MarketplaceHeader } from "@/components/marketplace/shell/marketplace-header";
import { MarketplaceFooter } from "@/components/marketplace/shell/marketplace-footer";

export default function MarketplaceLayout({ children }: { children: ReactNode }) {
  return (
    <AccountSessionProvider>
      <a href="#marketplace-content"
        className="sr-only z-(--layer-popover) rounded-lg bg-background px-4 py-3 text-link focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to main content
      </a>
      <MarketplaceHeader />
      <main id="marketplace-content" tabIndex={-1} className="min-h-24 flex-1">
        {children}
      </main>
      <MarketplaceFooter />
    </AccountSessionProvider>
  );
}
