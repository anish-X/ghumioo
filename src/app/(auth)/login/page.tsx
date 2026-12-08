import type { Metadata } from "next";
import { accountRobots } from "@/components/accounts/account-layout";
import { AccountEntry } from "@/server/auth/account-page";

export const metadata: Metadata = { title: "Sign in · Ghumioo", robots: accountRobots };

export default function Page({ searchParams }: PageProps<"/login">) {
  return <AccountEntry mode="login" searchParams={searchParams} />;
}
