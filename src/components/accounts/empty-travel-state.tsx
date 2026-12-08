"use client";

import { Heart, Ticket } from "lucide-react";
import Link from "next/link";
import { AccountNavigation } from "@/components/accounts/account-navigation";
import { useSignedIn } from "@/components/accounts/session-controls";
import { Container } from "@/components/layout/layout";
import { Button } from "@/components/ui/button";

export function EmptyTravelState({ title, description, saved }: { title: string; description: string; saved: boolean }) {
  const signedIn = useSignedIn();
  const Icon = saved ? Heart : Ticket;
  return <Container className="py-section">
    <div className={`grid items-start gap-5 ${signedIn ? "lg:grid-cols-[208px_minmax(0,1fr)] lg:gap-10" : ""}`}>
      {signedIn && <AccountNavigation />}
      <section className="max-w-3xl space-y-4">
        <h1 className="text-title font-bold tracking-tight">{title}</h1>
        <div className="space-y-3 rounded-xl border bg-muted/50 p-4 sm:p-6">
          <Icon aria-hidden className="size-6 text-link" />
          <p className="text-label text-muted-foreground">{description}</p>
          <Button asChild variant="outline"><Link href="/">Back to marketplace</Link></Button>
        </div>
      </section>
    </div>
  </Container>;
}
