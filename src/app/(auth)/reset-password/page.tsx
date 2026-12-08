import type { Metadata } from "next";
import { accountRobots } from "@/components/accounts/account-layout";
import { AccountEntry } from "@/server/auth/account-page";

export const metadata: Metadata = { title: "Reset password · Ghumioo", robots: accountRobots };

export default function Page({ searchParams }: PageProps<"/reset-password">) {
  return <AccountEntry mode="reset" searchParams={searchParams} />;
}
