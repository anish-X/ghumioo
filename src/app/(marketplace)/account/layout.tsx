import type { ReactNode } from "react";
import { AccountNavigation } from "@/components/accounts/account-navigation";
import { Container } from "@/components/layout/layout";

export default function CustomerAccountLayout({ children }: { children: ReactNode }) {
  return (
    <Container data-account-workspace="">
      <div className="grid items-start gap-5 py-5 sm:py-section lg:grid-cols-[208px_minmax(0,1fr)] lg:gap-10">
        <AccountNavigation />
        <div className="min-w-0">{children}</div>
      </div>
    </Container>
  );
}
