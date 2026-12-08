"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { AuthForm } from "./auth-form";
import { postAuthentication } from "./auth-requests";

export function PendingVerification({ email, name, next, issued }: {
  email: string; name?: string; next: string; issued: number;
}) {
  const retryAt = useRef(issued + 60_000);
  const sending = useRef(false);
  const changeButton = useRef<HTMLButtonElement>(null);
  const [remaining, setRemaining] = useState(60);
  const [pending, setPending] = useState(false);
  const [editing, setEditing] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();

  useEffect(() => {
    const refresh = () => setRemaining(Math.max(0, Math.ceil((retryAt.current - Date.now()) / 1000)));
    const timer = setInterval(refresh, 500);
    return () => clearInterval(timer);
  }, []);

  async function resend() {
    if (sending.current || remaining > 0) return;
    sending.current = true;
    setPending(true);
    setFeedback(undefined);
    try {
      const result = await postAuthentication("send-verification-email", { email, next, ...(name ? { name } : {}) });
      if (result.ok) {
        retryAt.current = Date.now() + 60_000;
        setRemaining(60);
        setFeedback({ error: false, text: "If a verification link is needed, check your inbox for the latest message." });
      } else {
        setFeedback({ error: true, text: result.status === 429 ? "Too many requests. Wait a few minutes and try again." : "The request couldn’t be saved. Retry shortly." });
      }
    } catch {
      setFeedback({ error: true, text: "We couldn’t connect. Try again." });
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  if (editing) return (
    <div className="space-y-3">
      <AuthForm mode="verify" next={next} initialEmail={email} correcting />
      <Button type="button" variant="ghost" onClick={() => {
        setEditing(false);
        requestAnimationFrame(() => changeButton.current?.focus());
      }}>Cancel</Button>
    </div>
  );

  return (
    <div className="space-y-4">
      <p className="break-words text-body">We’ll use <strong>{email}</strong> for your Ghumioo account.</p>
      <p className="text-body text-muted-foreground">Check your inbox and spam folder for the verification link. Open the latest message to set your password.</p>
      <div className="grid gap-2">
        <Button type="button" variant="outline" className="min-h-touch" onClick={resend} disabled={pending || remaining > 0}>
          {pending ? "Requesting link…" : "Resend verification"}
        </Button>
        {remaining > 0 && <p className="text-center text-label text-muted-foreground">Resend available in {remaining}s</p>}
        <Button ref={changeButton} type="button" variant="ghost" className="min-h-touch" onClick={() => setEditing(true)}>Change email address</Button>
      </div>
      {feedback && <p role={feedback.error ? "alert" : "status"} className="text-label">{feedback.text}</p>}
    </div>
  );
}
