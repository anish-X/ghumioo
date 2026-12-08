import type { Metadata } from "next";
import { accountRobots } from "@/components/accounts/account-layout";
import { AccountEntry } from "@/server/auth/account-page";

export const metadata: Metadata = { title: "Verify your email · Ghumioo", robots: accountRobots };

export default function Page({ searchParams }: PageProps<"/verify-email">) {
  return <AccountEntry mode="verify" searchParams={searchParams} />;
}
