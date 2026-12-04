import Link from "next/link";
import { Container } from "@/components/layout/layout";
import { categoryGroups } from "@/config/categories";
import { marketplaceDestinations, marketplaceHelp, marketplaceLinks } from "@/config/marketplace-navigation";
import { MarketplaceLogo } from "./marketplace-logo";

interface FooterLink {
  href: string;
  label: string;
}

const featuredCategories = categoryGroups.flatMap(({ categories }) => {
  const first = categories[0];
  return first ? [{ href: first.route, label: first.name }] : [];
});

const footerGroups: { label: string; links: readonly FooterLink[] }[] = [
  { label: "Explore", links: [marketplaceDestinations, ...featuredCategories] },
  { label: "Traveller tools", links: [marketplaceLinks.quotations, marketplaceLinks.wishlist, marketplaceLinks.bookings, marketplaceHelp] },
  { label: "Ghumioo", links: [marketplaceLinks.partners, marketplaceLinks.signIn, marketplaceLinks.register] },
];

export function MarketplaceFooter() {
  return (
    <footer data-slot="marketplace-footer" className="border-t bg-muted">
      <Container className="space-y-5 py-6 sm:space-y-6 sm:py-8">
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4 sm:gap-6">
          <div className="col-span-2 space-y-2 sm:col-span-1">
            <MarketplaceLogo />
            <p className="max-w-52 text-label text-muted-foreground">A travel marketplace for Nepal.</p>
          </div>
          {footerGroups.map(({ label, links }) => (
            <div key={label} className="min-w-0">
              <h2 className="text-label font-semibold">{label}</h2>
              <ul className="mt-1">
                {links.map(({ href, label: linkLabel }) => (
                  <li key={href}>
                    <Link href={href} className="inline-flex min-h-touch items-center rounded-sm py-2.5 text-label text-muted-foreground hover:text-link hover:underline lg:min-h-8 lg:py-1">
                      {linkLabel}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <p className="border-t pt-4 text-meta text-muted-foreground">© Ghumioo</p>
      </Container>
    </footer>
  );
}
