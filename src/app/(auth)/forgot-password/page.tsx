import type { Metadata } from "next";
import { accountRobots } from "@/components/accounts/account-layout";
import { AccountEntry } from "@/server/auth/account-page";

export const metadata: Metadata = { title: "Forgot password · Ghumioo", robots: accountRobots };

export default function Page({ searchParams }: PageProps<"/forgot-password">) {
  return <AccountEntry mode="forgot" searchParams={searchParams} />;
}
