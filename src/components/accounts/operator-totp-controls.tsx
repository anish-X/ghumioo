"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { PrivateLink } from "@/components/authenticated/private-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sanitizeOperatorDestination } from "@/features/accounts/operator-webauthn";
import { postOperatorCommand } from "./auth-requests";

type Setup = { enrollmentId: string; setupKey: string; qr: string; expiresAt: string };
const messages: Record<string, string> = {
  CHALLENGE_UNAVAILABLE: "This setup has expired or was replaced. Start setup again.",
  ENROLLMENT_UNAVAILABLE: "Setup is unavailable. Check your enrollment code or request a new one from the platform owner.",
  RATE_LIMITED: "Too many attempts. Wait before trying again.",
  RECENT_VERIFICATION_REQUIRED: "Verify the required authenticator again before changing your security settings.",
  VERIFICATION_FAILED: "The code could not be verified. Check it or wait for a fresh code and try again.",
};
const disabledMessage = "The request could not be completed. Try again.";

export function OperatorTotpControls({ enrolled, hasPasskey, recent, verified, prompt, next }: {
  enrolled: boolean;
  hasPasskey: boolean;
  recent: boolean;
  verified: boolean;
  prompt?: "required" | "recent";
  next: string | null;
}) {
  const router = useRouter();
  const inputId = useId();
  const busyRef = useRef(false);
  const setupHeading = useRef<HTMLHeadingElement>(null);
  const recoveryHeading = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [recovery, setRecovery] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null);
  const bootstrap = !enrolled && !hasPasskey;

  useEffect(() => {
    if (!setup) return;
    setupHeading.current?.focus();
    const timer = window.setTimeout(() => {
      setSetup(null);
      setFeedback({ message: messages.CHALLENGE_UNAVAILABLE ?? disabledMessage, error: true });
    }, Math.max(0, Date.parse(setup.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [setup]);

  useEffect(() => {
    if (codes.length) recoveryHeading.current?.focus();
  }, [codes]);

  async function run(operation: string, data: Record<string, string> = {}) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const response = await postOperatorCommand({ operation, ...data });
      const body = response.body;
      if (!response.ok || !body) {
        const code = typeof body?.code === "string" ? body.code : "";
        if (code === "CHALLENGE_UNAVAILABLE") setSetup(null);
        setFeedback({ message: messages[code] ?? disabledMessage, error: true });
        return;
      }
      if (operation === "totp-begin") {
        setSetup(body as Setup);
        return;
      }
      if (operation === "totp-verify") {
        const destination = sanitizeOperatorDestination(next);
        if (destination) {
          window.location.assign(destination);
          return;
        }
      }
      setSetup(null);
      if (operation === "totp-cancel") return;
      if (Array.isArray(body.recoveryCodes)) setCodes(body.recoveryCodes);
      setFeedback({ message: operation === "totp-recover"
        ? "Recovery code accepted. Use your authenticator app or a passkey for sensitive actions."
        : operation === "totp-revoke"
          ? "Authenticator app removed. Verify again with your passkey."
          : operation === "totp-verify"
            ? "Authenticator app verified for this session."
            : "Recovery codes are ready. Save them securely before closing this screen.", error: false });
      router.refresh();
    } catch {
      setFeedback({ message: disabledMessage, error: true });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>, operation: string, enrollmentId?: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const code = String(new FormData(form).get("code") ?? "").trim();
    form.reset();
    void run(operation, enrollmentId ? { code, enrollmentId } : { code });
  }

  const expiresAt = setup && new Date(setup.expiresAt).toLocaleTimeString("en-GB", {
    hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC",
  });

  return (
    <section aria-labelledby="totp-heading" className="space-y-4 border-b pb-6">
      <div className="space-y-1">
        <h2 id="totp-heading" className="text-section-title font-title">Administrator authenticator app</h2>
        <p className="text-label text-muted-foreground">
          {enrolled ? "Authenticator app enrolled." : "Set up Google Authenticator, Microsoft Authenticator or another compatible app."}
          {" "}Verification lasts up to 30 minutes. Sensitive actions require verification within five minutes.
        </p>
        {prompt === "recent" && !recent && <p role="status" className="text-label font-medium">Verify again to complete the requested action.</p>}
      </div>
      <div className="space-y-4 rounded-xl border bg-card p-4 sm:p-5" aria-busy={busy}>
        {codes.length > 0 ? (
          <div className="space-y-3">
            <h3 tabIndex={-1} ref={recoveryHeading} className="text-card-title font-title">Save your recovery codes</h3>
            <p className="text-label text-muted-foreground">Store these codes in a password manager or another secure place. Each works once. This is the only time they are displayed.</p>
            {!verified && <p className="text-label text-muted-foreground">Wait for the next code in your app before verifying this session.</p>}
            <ul className="grid gap-2 sm:grid-cols-2" aria-label="One-time recovery codes">
              {codes.map((code) => <li key={code}><code className="wrap-anywhere text-sm">{code}</code></li>)}
            </ul>
            <Button type="button" onClick={() => { setCodes([]); setFeedback(null); }}>I’ve saved my codes</Button>
          </div>
        ) : setup ? (
          <form method="post" className="max-w-lg space-y-3" onSubmit={(event) => submit(event, "totp-confirm", setup.enrollmentId)}>
            <h3 tabIndex={-1} ref={setupHeading} className="text-card-title font-title">Connect your authenticator app</h3>
            <p className="text-label text-muted-foreground">Scan this QR code or enter the setup key in your app. This setup expires at {expiresAt} UTC.</p>
            <Image src={setup.qr} width={240} height={240} unoptimized className="h-auto max-w-full"
              alt="Scan this QR code with your authenticator app. You can also enter the manual setup key." />
            <p className="text-label font-semibold">Manual setup key</p>
            <code className="block wrap-anywhere text-sm">{setup.setupKey}</code>
            <label htmlFor={inputId} className="block text-label font-semibold">Six-digit confirmation code</label>
            <Input id={inputId} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy}>Confirm setup</Button>
              <Button type="button" variant="outline" disabled={busy} onClick={() => void run("totp-cancel", { enrollmentId: setup.enrollmentId })}>Cancel setup</Button>
            </div>
          </form>
        ) : enrolled ? (
          <>
            <form key={String(recovery)} method="post" className="max-w-md space-y-3"
              onSubmit={(event) => submit(event, recovery ? "totp-recover" : "totp-verify")}>
              <label htmlFor={inputId} className="block text-label font-semibold">{recovery ? "Recovery code" : "Six-digit authenticator code"}</label>
              {recovery && <p id={inputId + "-hint"} className="text-label text-muted-foreground">
                Enter a saved code including its hyphens. Verify with your app or passkey for sensitive actions.
              </p>}
              <Input id={inputId} name="code" required maxLength={recovery ? 35 : 6}
                inputMode={recovery ? "text" : "numeric"} autoComplete={recovery ? "off" : "one-time-code"}
                autoCapitalize="none" spellCheck={false} aria-describedby={recovery ? inputId + "-hint" : undefined}
                pattern={recovery ? undefined : "[0-9]{6}"} />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={busy}>{recovery ? "Use recovery code" : "Verify authenticator app"}</Button>
                <Button type="button" variant="outline" disabled={busy} onClick={() => { setRecovery(!recovery); setFeedback(null); }}>
                  {recovery ? "Use authenticator app" : "Use a recovery code"}
                </Button>
                {verified && ((prompt !== "recent" && !next) || (next && (prompt !== "recent" || recent))) && (
                  <Button asChild variant="outline">
                    <PrivateLink href={sanitizeOperatorDestination(next) ?? "/operations/foundation"}>Continue to platform operations</PrivateLink>
                  </Button>
                )}
              </div>
            </form>
            <details className="space-y-3 border-t pt-3">
              <summary className="focus-ring cursor-pointer rounded-md font-semibold">Manage authenticator app</summary>
              <p className="text-label text-muted-foreground">
                Verify again to change your setup. Replacing your app revokes the old setup and signs out other devices.
                Generating recovery codes cancels the old codes.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={busy || !recent} onClick={() => void run("totp-begin")}>Replace app</Button>
                <Button type="button" variant="outline" disabled={busy || !recent} onClick={() => void run("totp-regenerate")}>Regenerate recovery codes</Button>
                {hasPasskey && <Button type="button" variant="outline" disabled={busy || !recent} onClick={() => void run("totp-revoke")}>Remove app using passkey verification</Button>}
              </div>
            </details>
          </>
        ) : bootstrap ? (
          <form method="post" className="max-w-md space-y-3" onSubmit={(event) => submit(event, "totp-begin")}>
            <p className="text-label text-muted-foreground">Ask the platform owner for a one-time authenticator-app enrollment code. It expires in 15 minutes.</p>
            <label htmlFor={inputId} className="block text-label font-semibold">Authenticator-app enrollment code</label>
            <Input id={inputId} name="code" autoComplete="off" spellCheck={false} maxLength={43} minLength={43} required />
            <Button type="submit" disabled={busy}>Start app setup</Button>
          </form>
        ) : (
          <div className="space-y-3">
            <p className="text-label text-muted-foreground">Verify your passkey before adding an app. Passkeys provide stronger protection against phishing.</p>
            <Button type="button" disabled={busy || !recent} onClick={() => void run("totp-begin")}>Start app setup</Button>
          </div>
        )}
        {feedback && <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "text-label text-destructive" : "text-label"}>{feedback.message}</p>}
      </div>
    </section>
  );
}
