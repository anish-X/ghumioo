"use client";

import Link from "next/link";
import type { ReactElement } from "react";
import { usePathname } from "next/navigation";
import { ChevronDown, LayoutGrid, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { categoryGroups, type CategoryGroup } from "@/config/categories";
import { marketplaceLinks } from "@/config/marketplace-navigation";
import { Container } from "@/components/layout/layout";
import { cn } from "@/lib/utils";
import { PreferenceMenu } from "./header-menus";
import { useResponsiveMenu } from "./use-responsive-menu";

interface CategoryGroupsProps {
  groups?: readonly CategoryGroup[];
  onNavigate: () => void;
  className?: string;
}

function CategoryLinks({ groups = categoryGroups, onNavigate, className }: CategoryGroupsProps) {
  const pathname = usePathname();

  return (
    <div className={cn("gap-4", className)}>
      {groups.map(({ id, label, categories }) => (
        <div key={id} className="min-w-0 space-y-1">
          <p className="rounded-md bg-muted px-3 py-2 text-label font-semibold">{label}</p>
          <ul>
            {categories.map(({ id: categoryId, name, route }) => (
              <li key={categoryId}>
                <Link href={route} onNavigate={onNavigate} aria-current={pathname === route ? "page" : undefined} className="control-transition focus-ring flex min-h-touch items-center rounded-md px-3 py-2 text-label aria-[current=page]:bg-accent aria-[current=page]:font-semibold hover:bg-accent hover:text-link">
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function CategoryMenu({ group, trigger }: { group?: CategoryGroup; trigger?: ReactElement }) {
  const [open, setOpen] = useResponsiveMenu();
  const label = group?.label ?? "All categories";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {trigger ?? <Button type="button" variant={group ? "ghost" : "secondary"} size="sm" className="gap-2 whitespace-nowrap">
          {!group && <LayoutGrid aria-hidden />}{label}<ChevronDown aria-hidden />
        </Button>}
      </PopoverTrigger>
      <PopoverContent aria-label={label} align="start" sideOffset={8} collisionPadding={16}
        className={cn("max-h-[min(75dvh,var(--radix-popover-content-available-height))] overflow-auto overscroll-contain", group ? "w-64 p-2" : "w-220 max-w-[calc(100vw-2rem)] p-3 sm:p-4")}>
        <CategoryLinks groups={group ? [group] : categoryGroups}
          onNavigate={() => setOpen(false)} className={group ? "grid" : "grid grid-cols-2 lg:grid-cols-4"} />
      </PopoverContent>
    </Popover>
  );
}

export function CategoryNavigation() {
  const pathname = usePathname();

  return (
    <nav aria-label="Marketplace categories" className="hidden border-t lg:block">
      <Container data-slot="marketplace-category-row" className="flex min-h-14 flex-wrap items-center gap-x-1 gap-y-2 py-2 max-xl:[&>*]:px-3 xl:gap-x-2">
        <CategoryMenu />
        {categoryGroups.map((group) => {
          const only = group.categories.length === 1 ? group.categories[0] : undefined;
          return only ? (
            <Button key={group.id} asChild size="sm" variant="ghost">
              <Link href={only.route} aria-current={pathname === only.route ? "page" : undefined}>{group.label}</Link>
            </Button>
          ) : <CategoryMenu key={group.id} group={group} />;
        })}
        <Button asChild size="sm" variant="outline" className="ml-auto">
          <Link href={marketplaceLinks.quotations.href}>{marketplaceLinks.quotations.label}</Link>
        </Button>
      </Container>
    </nav>
  );
}

const mobileEntries = [
  marketplaceLinks.signIn, marketplaceLinks.register, marketplaceLinks.wishlist, marketplaceLinks.bookings,
  marketplaceLinks.quotations, marketplaceLinks.partners,
];

export function MobileNavigation() {
  const [open, setOpen] = useResponsiveMenu();
  const close = () => setOpen(false);

  return (
    <div className="lg:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Open marketplace navigation">
            <Menu aria-hidden />
          </Button>
        </SheetTrigger>
        <SheetContent aria-label="Marketplace navigation" className="overflow-hidden lg:hidden">
          <SheetHeader className="shrink-0">
            <SheetTitle>Marketplace navigation</SheetTitle>
            <SheetDescription>Browse categories or open your traveller tools.</SheetDescription>
          </SheetHeader>
          <nav aria-label="Mobile marketplace" className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6">
            <ul className="grid grid-cols-2 gap-2">
              {mobileEntries.map(({ href, label }) => (
                <li key={href}>
                  <Link href={href} onNavigate={close}
                    className="control-transition focus-ring flex min-h-touch items-center rounded-lg border px-3 py-2 text-label font-semibold hover:bg-accent">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="flex items-center gap-3 border-y py-2">
              <PreferenceMenu kind="currency" />
              <PreferenceMenu kind="language" />
            </div>
            <CategoryLinks onNavigate={close} className="columns-2 gap-3 [&>div]:mb-3 [&>div]:break-inside-avoid" />
          </nav>
        </SheetContent>
      </Sheet>
    </div>
  );
}
