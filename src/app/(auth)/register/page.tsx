import type { Metadata } from "next";
import { accountRobots } from "@/components/accounts/account-layout";
import { AccountEntry } from "@/server/auth/account-page";

export const metadata: Metadata = { title: "Create an account · Ghumioo", robots: accountRobots };

export default function Page({ searchParams }: PageProps<"/register">) {
  return <AccountEntry mode="register" searchParams={searchParams} />;
}
