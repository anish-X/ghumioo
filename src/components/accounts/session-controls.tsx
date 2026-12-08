"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { accountSessionChannel, postAuthentication } from "./auth-requests";

const SessionContext = createContext(false);

export function AccountSessionProvider({ children }: { children: ReactNode }) {
  const [signedIn, setSignedIn] = useState(false);
  const initialCheck = useRef<Promise<boolean | undefined> | null>(null);
  useEffect(() => {
    let current = 0;
    let disposed = false;
    async function readSession() {
      try {
        const response = await fetch("/api/account/session", { cache: "no-store" });
        if (response.ok) return Boolean((await response.json()).signedIn);
      } catch {
        // The public catalogue and anonymous navigation remain available.
      }
    }
    async function refresh(check = readSession()) {
      const request = ++current;
      const active = await check;
      if (!disposed && request === current && active !== undefined) setSignedIn(active);
    }
    initialCheck.current ??= readSession();
    void refresh(initialCheck.current);
    const restored = (event: PageTransitionEvent) => { if (event.persisted) void refresh(); };
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(accountSessionChannel);
    if (channel) channel.onmessage = () => { void refresh(); };
    window.addEventListener("pageshow", restored);
    return () => {
      disposed = true;
      channel?.close();
      window.removeEventListener("pageshow", restored);
    };
  }, []);
  return <SessionContext.Provider value={signedIn}>{children}</SessionContext.Provider>;
}

export function useSignedIn() {
  return useContext(SessionContext);
}

export function useSignOut() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function signOut() {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      if (!(await postAuthentication("sign-out")).ok) throw new Error();
      // A full navigation discards any prefetched private account state.
      window.location.assign(new URL("/", window.location.origin));
    } catch {
      setPending(false);
      setError("Sign-out failed. Try again.");
    }
  }
  return { pending, error, signOut };
}

export function SignOutButton() {
  const { pending, error, signOut } = useSignOut();
  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" disabled={pending} onClick={signOut} className="min-h-touch">
        {pending ? "Signing out…" : "Sign out"}
      </Button>
      {error && <p role="alert" className="text-label text-destructive">{error}</p>}
    </div>
  );
}

export function RevokeOtherSessions() {
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; message: string }>();
  async function revoke() {
    setPending(true);
    setFeedback(undefined);
    try {
      if (!(await postAuthentication("revoke-other-sessions")).ok) throw new Error();
      setFeedback({ error: false, message: "Other sessions were signed out." });
    } catch {
      setFeedback({ error: true, message: "Couldn’t sign out other sessions. Try again." });
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" className="min-h-touch" disabled={pending} onClick={revoke}>
        {pending ? "Signing out other sessions…" : "Sign out other sessions"}
      </Button>
      {feedback && <p role={feedback.error ? "alert" : "status"} className="text-label">{feedback.message}</p>}
    </div>
  );
}
