import type { Metadata } from "next";
import { accountRobots } from "@/components/accounts/account-layout";
import { AccountEntry } from "@/server/auth/account-page";

export const metadata: Metadata = { title: "Finish creating your account · Ghumioo", robots: accountRobots };

export default function Page({ searchParams }: PageProps<"/verify-email/confirm">) {
  return <AccountEntry mode="confirm" searchParams={searchParams} />;
}
