"use client";

import { AccountPanel } from "@/components/accounts/account-layout";
import { Button } from "@/components/ui/button";

export default function TravelRequestError({ retry }: { retry: () => void }) {
  return (
    <AccountPanel title="Travel request unavailable">
      <p role="alert" className="text-body">We couldn’t load your travel request. Try again in a moment.</p>
      <Button type="button" variant="outline" onClick={() => retry()}>Try again</Button>
    </AccountPanel>
  );
}
