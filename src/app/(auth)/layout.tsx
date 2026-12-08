import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link href="/" className="focus-ring rounded-sm">
            <Image src="/brand/home-lockup.png" width={413} height={101} sizes="128px" className="h-auto w-32" alt="Ghumioo home" preload />
          </Link>
          <Link href="/help" className="focus-ring rounded-sm text-label font-semibold text-link">Get help</Link>
        </div>
      </header>
      <main className="flex-1 bg-[#f4f7fd]">{children}</main>
    </>
  );
}
