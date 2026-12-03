import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

export function MarketplaceLogo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" aria-label="Ghumioo home" data-slot="marketplace-logo" className="flex min-h-touch shrink-0 items-center gap-2 rounded-md font-bold">
      <Image src="/brand/logo.png" width={36} height={36} alt="" className="rounded-md" />
      <span className={cn("text-xl leading-none tracking-tight whitespace-nowrap", compact && "hidden min-[375px]:inline")}>Ghumioo</span>
    </Link>
  );
}
