"use client";

import { useId, useState, useSyncExternalStore, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { postOperatorCommand } from "./auth-requests";
import { PrivateLink } from "@/components/authenticated/private-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  operatorServerErrorMessage,
  sanitizeOperatorDestination,
  serializeAuthenticationCredential,
  serializeRegistrationCredential,
  toCreationOptions,
  toRequestOptions,
  webAuthnErrorMessage,
  type OperatorSecuritySnapshot,
  type WebAuthnAuthenticationOptionsJSON,
  type WebAuthnRegistrationOptionsJSON,
} from "@/features/accounts/operator-webauthn";

const subscribe = () => () => {};
const utcFormatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

function formatUtc(iso: string) {
  return `${utcFormatter.format(new Date(iso))} UTC`;
}

export function OperatorSecurityControls({
  security,
  prompt,
  next,
  totpEnrolled = false,
  totpEnabled = false,
}: {
  security: OperatorSecuritySnapshot;
  prompt?: "required" | "recent";
  next: string | null;
  totpEnrolled?: boolean;
  totpEnabled?: boolean;
}) {
  const router = useRouter();
  const codeInputId = useId();
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const [busy, setBusy] = useState<string | null>(null);
  const [bootstrapCode, setBootstrapCode] = useState("");
  const [feedback, setFeedback] = useState<{ error: boolean; message: string } | null>(null);

  const safeNext = sanitizeOperatorDestination(next);
  const needsEnrollment = security.credentials.length === 0;
  const needsBackup = security.credentials.length > 0 && security.credentials.length < security.recommendedMinimum;
  const canAddMore = security.credentials.length > 0 && security.credentials.length < security.maximum;

  function ensureWebAuthnSupported() {
    if (typeof window === "undefined" || typeof PublicKeyCredential === "undefined" || !navigator.credentials) {
      setFeedback({
        error: true,
        message: "This browser does not support WebAuthn passkeys or hardware security keys.",
      });
      return false;
    }
    return true;
  }

  async function verifyAuthenticator() {
    if (busy || !ensureWebAuthnSupported()) return;
    setBusy("verify");
    setFeedback(null);
    try {
      const start = await postOperatorCommand({ operation: "begin-authentication" });
      if (!start.ok || !start.body || typeof start.body.ceremonyId !== "string" || !start.body.options) {
        setFeedback({
          error: true,
          message: operatorServerErrorMessage(start.body?.code as string | undefined, "verify"),
        });
        return;
      }

      let created: Credential | null;
      try {
        created = await navigator.credentials.get({
          publicKey: toRequestOptions(start.body.options as WebAuthnAuthenticationOptionsJSON),
        });
      } catch (error) {
        setFeedback({ error: true, message: webAuthnErrorMessage(error, "verify") });
        return;
      }
      if (!(created instanceof PublicKeyCredential)) {
        setFeedback({ error: true, message: webAuthnErrorMessage(null, "verify") });
        return;
      }

      const credential = serializeAuthenticationCredential(created);
      const finish = await postOperatorCommand({
        operation: "finish-authentication",
        ceremonyId: start.body.ceremonyId,
        credential,
      });
      if (!finish.ok) {
        setFeedback({
          error: true,
          message: operatorServerErrorMessage(finish.body?.code as string | undefined, "verify"),
        });
        return;
      }

      if (safeNext) {
        window.location.assign(new URL(safeNext, window.location.origin));
        return;
      }
      setFeedback({
        error: false,
        message: "Authenticator verified for this session. Platform operations access is active for up to 30 minutes.",
      });
      router.refresh();
    } catch {
      setFeedback({ error: true, message: operatorServerErrorMessage(undefined, "verify") });
    } finally {
      setBusy(null);
    }
  }

  async function enrollAuthenticator(code?: string) {
    if (busy || !ensureWebAuthnSupported()) return;
    const trimmed = code?.trim();
    if (needsEnrollment && !totpEnrolled && (!trimmed || trimmed.length !== 43 || !/^[A-Za-z0-9_-]+$/.test(trimmed))) {
      setFeedback({
        error: true,
        message: "Enter the 43-character one-time enrollment code from the local maintenance command.",
      });
      return;
    }

    setBusy("enroll");
    setFeedback(null);
    try {
      const start = await postOperatorCommand({
        operation: "begin-registration",
        ...(trimmed ? { code: trimmed } : {}),
      });
      if (!start.ok || !start.body || typeof start.body.ceremonyId !== "string" || !start.body.options) {
        setFeedback({
          error: true,
          message: operatorServerErrorMessage(start.body?.code as string | undefined, "enroll"),
        });
        return;
      }

      let created: Credential | null;
      try {
        created = await navigator.credentials.create({
          publicKey: toCreationOptions(start.body.options as WebAuthnRegistrationOptionsJSON),
        });
      } catch (error) {
        setFeedback({ error: true, message: webAuthnErrorMessage(error, "enroll") });
        return;
      }
      if (!(created instanceof PublicKeyCredential)) {
        setFeedback({ error: true, message: webAuthnErrorMessage(null, "enroll") });
        return;
      }

      const credential = serializeRegistrationCredential(created);
      const finish = await postOperatorCommand({
        operation: "finish-registration",
        ceremonyId: start.body.ceremonyId,
        credential,
      });
      if (!finish.ok) {
        setFeedback({
          error: true,
          message: operatorServerErrorMessage(finish.body?.code as string | undefined, "enroll"),
        });
        return;
      }

      setBootstrapCode("");
      setFeedback({
        error: false,
        message: needsEnrollment
          ? "Authenticator enrolled. Verify it below to unlock platform operations for this session."
          : "Backup authenticator enrolled.",
      });
      router.refresh();
    } catch {
      setFeedback({ error: true, message: operatorServerErrorMessage(undefined, "enroll") });
    } finally {
      setBusy(null);
    }
  }

  async function revokeAuthenticator(id: string) {
    if (busy) return;
    setBusy(`revoke:${id}`);
    setFeedback(null);
    try {
      const result = await postOperatorCommand({ operation: "revoke-credential", id });
      if (!result.ok) {
        setFeedback({
          error: true,
          message: operatorServerErrorMessage(result.body?.code as string | undefined, "revoke"),
        });
        return;
      }
      setFeedback({
        error: false,
        message: "Authenticator removed and existing operator session assurance was cleared. Verify a remaining authenticator to continue.",
      });
      router.refresh();
    } catch {
      setFeedback({ error: true, message: operatorServerErrorMessage(undefined, "revoke") });
    } finally {
      setBusy(null);
    }
  }

  function handleBootstrapSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void enrollAuthenticator(bootstrapCode);
  }

  const statusLabel = needsEnrollment
    ? "Enrollment required"
    : !security.verified
      ? "Verification required"
      : prompt === "recent" && !security.recent
        ? "Recent verification required"
        : "Verified for this session";

  return (
    <section aria-labelledby="security-operator" className="space-y-4 border-b pb-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <h2 id="security-operator" className="flex items-center gap-2 text-section-title font-title">
            {security.verified ? (
              <ShieldCheck aria-hidden className="size-5 shrink-0 text-success" />
            ) : (
              <ShieldAlert aria-hidden className="size-5 shrink-0 text-link" />
            )}
            Platform operator authentication
          </h2>
          <p className="text-body text-muted-foreground">
            {totpEnabled
              ? "Verify with a passkey or hardware security key for phishing-resistant access."
              : "Platform operations require a phishing-resistant passkey or hardware security key bound to your active session."}
          </p>
        </div>
        <span
          className={`inline-flex rounded-md px-2.5 py-1 text-xs font-semibold ${
            security.verified && !(prompt === "recent" && !security.recent)
              ? "bg-success/10 text-success"
              : "bg-secondary text-secondary-foreground"
          }`}
        >
          {statusLabel}
        </span>
      </div>

      {prompt === "required" && !security.verified && (
        <div role="status" className="rounded-xl border border-link/30 bg-muted/40 p-3.5 text-label">
          {needsEnrollment
            ? "Enroll your first platform authenticator below, then verify it to open platform operations."
            : "Verify an enrolled authenticator to continue to platform operations."}
        </div>
      )}

      {prompt === "recent" && !security.recent && !needsEnrollment && (
        <div role="status" className="rounded-xl border border-link/30 bg-muted/40 p-3.5 text-label">
          Recent authenticator verification (within 5 minutes) is required before performing this sensitive administrative action.
        </div>
      )}

      <div className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
        {needsEnrollment && totpEnrolled ? (
          <div className="space-y-3">
            <p className="text-label text-muted-foreground">Verify your authenticator app to add a passkey for phishing-resistant access.</p>
            <Button type="button" variant="outline" disabled={!hydrated || busy !== null || !security.recent}
              onClick={() => void enrollAuthenticator()}>Add passkey</Button>
          </div>
        ) : needsEnrollment ? (
          <form method="post" onSubmit={handleBootstrapSubmit} className="max-w-lg space-y-3" aria-busy={busy === "enroll"}>
            <div className="space-y-1">
              <h3 className="text-card-title font-title">Register your first authenticator</h3>
              <p className="text-label text-muted-foreground">
                Initial enrollment requires a single-use 15-minute bootstrap code issued by the trusted local maintenance command (
                <code className="rounded bg-muted px-1 py-0.5 text-xs">pnpm db:operator-security --local enroll &lt;email&gt;</code>
                ).
              </p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor={codeInputId} className="text-label font-semibold">
                One-time enrollment code
              </label>
              <Input
                id={codeInputId}
                name="code"
                value={bootstrapCode}
                onChange={(event) => setBootstrapCode(event.target.value)}
                autoComplete="off"
                spellCheck={false}
                maxLength={43}
                placeholder="43-character bootstrap code"
                required
              />
            </div>
            <Button type="submit" className="min-h-touch" disabled={!hydrated || busy !== null}>
              <KeyRound aria-hidden />
              {busy === "enroll" ? "Registering authenticator…" : "Register first authenticator"}
            </Button>
          </form>
        ) : (
          <div className="space-y-3">
            {security.verified && security.assuranceExpiresAt ? (
              <p className="text-label text-muted-foreground">
                Strong authentication is active for this session until{" "}
                <strong className="font-semibold text-foreground">{formatUtc(security.assuranceExpiresAt)}</strong>{" "}
                (bounded to 30 minutes; ordinary page activity does not extend it).
                {security.recent ? " Recent 5-minute step-up verification is active." : " High-risk actions require fresh verification within 5 minutes."}
              </p>
            ) : (
              <p className="text-label text-muted-foreground">
                Your password session does not unlock platform operations until you verify an enrolled authenticator.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                className="min-h-touch"
                disabled={!hydrated || busy !== null}
                onClick={() => void verifyAuthenticator()}
              >
                <KeyRound aria-hidden />
                {busy === "verify"
                  ? "Verifying authenticator…"
                  : security.verified
                    ? "Verify authenticator again"
                    : "Verify authenticator"}
              </Button>
              {security.verified && (
                <Button asChild variant="outline" className="min-h-touch">
                  <PrivateLink fullPage href={safeNext ?? "/operations/foundation"}>
                    Open platform operations
                  </PrivateLink>
                </Button>
              )}
            </div>
          </div>
        )}

        {feedback && (
          <p
            role={feedback.error ? "alert" : "status"}
            className={`text-label ${feedback.error ? "text-destructive" : "font-medium text-foreground"}`}
          >
            {feedback.message}
          </p>
        )}
      </div>

      {!needsEnrollment && (
        <div className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-card-title font-title">Enrolled authenticators</h3>
            <span className="text-xs font-medium text-muted-foreground">
              {security.credentials.length} of {security.maximum} active
            </span>
          </div>

          {needsBackup && (
            <p className="text-label text-muted-foreground">
              Enroll at least {security.recommendedMinimum} authenticators so you retain backup access if one device or key is lost.
            </p>
          )}

          <ul className="divide-y">
            {security.credentials.map((credential, index) => (
              <li key={credential.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-label font-semibold">
                    Authenticator {index + 1} ·{" "}
                    {credential.deviceType === "multiDevice" ? "Synchronized passkey" : "Single-device security key"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    ID {credential.id.slice(0, 8)} · Enrolled {formatUtc(credential.createdAt)}
                    {credential.backedUp ? " · Backed up" : ""}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-touch"
                  disabled={!hydrated || busy !== null}
                  aria-label={`Remove authenticator ${index + 1}`}
                  onClick={() => void revokeAuthenticator(credential.id)}
                >
                  <Trash2 aria-hidden className="size-4" />
                  {busy === `revoke:${credential.id}` ? "Removing…" : "Remove"}
                </Button>
              </li>
            ))}
          </ul>

          {canAddMore && (
            <div className="space-y-1.5 pt-1">
              <Button
                type="button"
                variant="outline"
                className="min-h-touch"
                disabled={!hydrated || busy !== null}
                onClick={() => void enrollAuthenticator()}
              >
                <KeyRound aria-hidden />
                {busy === "enroll" ? "Registering backup authenticator…" : "Add backup authenticator"}
              </Button>
              {!security.recent && (
                <p className="text-xs text-muted-foreground">
                  Adding or removing an authenticator requires authenticator verification within the last 5 minutes.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <div className="space-y-1.5 rounded-xl border bg-muted/40 p-3.5 text-label text-muted-foreground">
        <p className="font-semibold text-foreground">Operator recovery guidance</p>
        <p>
          Password resets keep operator passkey verification in place. Keep at least {security.recommendedMinimum}{" "}
          authenticators enrolled so a backup key can verify your session and remove a lost authenticator.
        </p>
        <p>
          If all authenticators are lost in local development, an authorized database maintainer must run the audited offline recovery command (
          <code className="rounded bg-muted px-1 py-0.5 text-xs">
            pnpm db:operator-security --local recover &lt;email&gt; --confirm-recover=&lt;email&gt;
          </code>
          ), which revokes prior authenticators and sessions before issuing a new 15-minute enrollment code. Hosted recovery remains disabled.
        </p>
      </div>
    </section>
  );
}
