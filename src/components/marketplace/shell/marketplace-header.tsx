import Link from "next/link";
import { CircleHelp, Heart, Search, Ticket } from "lucide-react";
import { Container } from "@/components/layout/layout";
import { Button } from "@/components/ui/button";
import { marketplaceHelp, marketplaceLinks } from "@/config/marketplace-navigation";
import { marketplaceSearchListings } from "@/server/marketplace/search-index";
import { CategoryNavigation, MobileNavigation } from "./category-navigation";
import { MarketplaceHeaderSearch } from "./global-search";
import { AccountMenu, PreferenceMenu } from "./header-menus";
import { MarketplaceLogo } from "./marketplace-logo";

export function MarketplaceHeader() {
  return (
    <header className="relative border-b bg-background" data-slot="marketplace-header">
      <Container data-slot="marketplace-utility" className="flex min-h-14 items-center gap-2 sm:min-h-16 lg:gap-6">
        <MarketplaceLogo />
        <MarketplaceHeaderSearch listings={marketplaceSearchListings} />
        <div className="ml-auto flex shrink-0 items-center gap-1 lg:gap-2">
          <div className="hidden items-center gap-1 lg:flex">
            <PreferenceMenu kind="currency" />
            <PreferenceMenu kind="language" />
          </div>
          <Button asChild variant="ghost" size="icon-sm" className="hidden lg:inline-flex xl:w-auto xl:px-2">
            <Link href={marketplaceHelp.href} aria-label={marketplaceHelp.label}>
              <CircleHelp aria-hidden /><span className="hidden xl:inline">{marketplaceHelp.label}</span>
            </Link>
          </Button>
          <Button asChild variant="ghost" size="icon-sm" className="hidden lg:inline-flex">
            <Link href={marketplaceLinks.wishlist.href} aria-label={marketplaceLinks.wishlist.label} title={marketplaceLinks.wishlist.label}>
              <Heart aria-hidden />
            </Link>
          </Button>
          <Button asChild variant="ghost" size="icon-sm" className="hidden size-touch" data-slot="discovery-global-search">
            <Link href="/search" aria-label="Search Ghumioo"><Search aria-hidden /></Link>
          </Button>
          <Button asChild variant="ghost" size="icon-sm" className="xl:w-auto xl:px-2">
            <Link href={marketplaceLinks.bookings.href} aria-label={marketplaceLinks.bookings.label} className="max-lg:size-touch">
              <Ticket aria-hidden /><span className="hidden xl:inline">{marketplaceLinks.bookings.label}</span>
            </Link>
          </Button>
          <div className="hidden lg:block"><AccountMenu /></div>
          <MobileNavigation />
        </div>
      </Container>
      <CategoryNavigation />
    </header>
  );
}
