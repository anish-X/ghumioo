"use client";

import { useState, useTransition } from "react";
import { AlertTriangle, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import type { NotificationChannel } from "@/features/notifications/contract";
import { resolveAmbiguousNotificationAction } from "@/server/notifications/actions";

export function OperatorAmbiguousResolver({
  jobId,
  channel,
  fencingToken,
  canResolveAmbiguous,
  canResendAmbiguousEmail,
}: {
  jobId: string;
  channel: NotificationChannel;
  fencingToken: number;
  canResolveAmbiguous: boolean;
  canResendAmbiguousEmail: boolean;
}) {
  const [note, setNote] = useState("");
  const [isPending, startTransition] = useTransition();
  const [result, setResult] = useState<AccountFormState | null>(null);

  if (!canResolveAmbiguous) {
    return (
      <div className="rounded-lg border bg-muted/50 p-3.5 text-sm text-muted-foreground">
        Your operator account has inspection capability only. Resolving quarantined{" "}
        <code className="font-mono text-xs">AMBIGUOUS</code> jobs requires explicit ambiguous-resolution capability
        and recent 5-minute authenticator-app assurance.
      </div>
    );
  }

  const submitDecision = (decision: "mark_failed_terminal" | "authorize_resend") => {
    setResult(null);
    if (note.trim().length < 5) {
      setResult({
        error: true,
        message: "Enter a concise audit note (at least 5 characters) before resolving this job.",
      });
      return;
    }
    startTransition(async () => {
      const outcome = await resolveAmbiguousNotificationAction({
        jobId,
        decision,
        note: note.trim(),
        expectedFencingToken: fencingToken,
      });
      setResult(outcome);
      if (!outcome.error) {
        setNote("");
      }
    });
  };

  return (
    <div className="space-y-4 rounded-xl border border-amber-300 bg-amber-50/60 p-4">
      <div className="flex items-start gap-3">
        <ShieldAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-amber-800" />
        <div className="space-y-1 text-sm">
          <p className="font-semibold text-amber-950">
            Quarantined AMBIGUOUS job — recent 5-minute authenticator-app assurance required
          </p>
          {channel === "sms" ? (
            <p className="text-xs leading-relaxed text-amber-900">
              Automatic and manual SMS resends are permanently prohibited when prior acceptance is uncertain because
              operator authorization is not proof of previous nonacceptance. You may permanently abandon this job with
              an immutable audit record after reviewing attempt history.
            </p>
          ) : (
            <p className="text-xs leading-relaxed text-amber-900">
              This email job is quarantined in Stage 1 simulated mode. You may permanently abandon it, or authorize a
              simulated resend only where the Stage 1 simulated idempotency contract applies (this does not certify
              live Resend behavior).
            </p>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor={`ambiguous-note-${jobId}`} className="block text-label font-semibold text-foreground">
          Operational audit note (required, 5–200 characters)
        </label>
        <textarea
          id={`ambiguous-note-${jobId}`}
          rows={3}
          maxLength={200}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Document the sanitized review reason (do not enter phone numbers, emails, or customer details)."
          className="form-control w-full rounded-md border bg-background px-3 py-2 text-sm"
        />
      </div>

      {result && (
        <div
          role={result.error ? "alert" : "status"}
          className={`space-y-2 rounded-lg border p-3 text-sm ${
            result.error
              ? "border-red-300 bg-red-50 text-red-900"
              : "border-emerald-300 bg-emerald-50 text-emerald-900"
          }`}
        >
          <p className="font-medium">{result.message}</p>
          {result.reverifyHref?.startsWith("/account/security") && (
            <p>
              <a
                href={result.reverifyHref}
                className="focus-ring inline-flex min-h-11 items-center font-semibold text-link underline"
              >
                Verify your authenticator
              </a>
            </p>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <Button
          type="button"
          variant="destructive"
          disabled={isPending}
          className="h-auto min-h-11 whitespace-normal py-2.5 text-center"
          onClick={() => submitDecision("mark_failed_terminal")}
        >
          {isPending ? "Recording decision…" : "Permanently abandon job (audited)"}
        </Button>

        {channel === "sms" ? (
          <div className="flex items-center gap-2 rounded-md border border-amber-300 bg-white px-3 py-2 text-xs font-medium text-amber-950">
            <AlertTriangle aria-hidden className="size-4 shrink-0 text-amber-700" />
            <span>SMS resend prohibited while prior acceptance is uncertain</span>
          </div>
        ) : (
          canResendAmbiguousEmail && (
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              className="h-auto min-h-11 whitespace-normal py-2.5 text-center"
              onClick={() => submitDecision("authorize_resend")}
            >
              {isPending ? "Recording decision…" : "Authorize simulated email resend"}
            </Button>
          )
        )}
      </div>
    </div>
  );
}
