import Image from "next/image";
import Link from "next/link";

export function MarketplaceLogo() {
  return (
    <Link href="/" aria-label="Ghumioo home" data-slot="marketplace-logo" className="flex min-h-touch shrink-0 items-center rounded-md">
      <Image src="/brand/home-lockup.png" width={413} height={101} alt="" data-slot="homepage-lockup"
        className="h-auto w-[7.5rem] sm:w-32" />
    </Link>
  );
}
