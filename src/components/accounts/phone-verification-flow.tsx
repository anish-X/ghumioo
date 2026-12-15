"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2 } from "lucide-react";
import { DEFAULT_PHONE_COUNTRY } from "@/features/accounts/phone";
import { Button } from "@/components/ui/button";
import { postAuthentication } from "./auth-requests";
import { OtpInput } from "./otp-input";
import { PhoneField, validateClientPhone } from "./phone-field";

export type SerializedPhoneVerificationState = {
  serverTimeMs: number;
  phoneStatus: "missing" | "unverified" | "verified" | "pending_replacement";
  phoneMasked: string | null;
  phoneCountry: string | null;
  pendingPhoneMasked: string | null;
  activeChallenge: {
    challengeId: string;
    purpose: "verify_account_phone" | "verify_phone_change";
    maskedPhone: string;
    expiresAt: string;
    resendAvailableAt: string;
    attemptsRemaining: number;
    maxAttempts: number;
  } | null;
  otpSimulationAvailable: boolean;
};

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function PhoneVerificationFlow({
  initial,
  next,
}: {
  initial: SerializedPhoneVerificationState;
  next: string;
}) {
  const submitting = useRef(false);
  const [status, setStatus] = useState(initial.phoneStatus);
  const [maskedPhone, setMaskedPhone] = useState(
    initial.activeChallenge?.maskedPhone ?? initial.phoneMasked,
  );
  const [challenge, setChallenge] = useState(initial.activeChallenge);
  const [editingNumber, setEditingNumber] = useState(initial.phoneStatus === "missing");
  const [phoneCountry, setPhoneCountry] = useState(initial.phoneCountry ?? DEFAULT_PHONE_COUNTRY);
  const [phoneInput, setPhoneInput] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [otp, setOtp] = useState("");
  const [otpError, setOtpError] = useState("");
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();
  const [nowMs, setNowMs] = useState(initial.serverTimeMs);
  const [overrideCooldownUntil, setOverrideCooldownUntil] = useState<number | null>(null);

  const effectiveCooldownTarget =
    challenge?.resendAvailableAt
      ? Math.max(new Date(challenge.resendAvailableAt).getTime(), overrideCooldownUntil ?? 0)
      : (overrideCooldownUntil ?? 0);
  const resendRemaining =
    effectiveCooldownTarget > nowMs ? Math.max(0, Math.ceil((effectiveCooldownTarget - nowMs) / 1000)) : 0;

  useEffect(() => {
    if (!effectiveCooldownTarget) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (now >= effectiveCooldownTarget) clearInterval(timer);
    }, 500);
    return () => clearInterval(timer);
  }, [effectiveCooldownTarget]);

  async function requestCode(overridePhone?: { phone: string; phoneCountry: string }) {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setFeedback(undefined);
    setOtpError("");
    setPhoneError("");
    try {
      const payload: Record<string, string | undefined> = {
        purpose: "verify_account_phone",
        ...(overridePhone ?? {}),
      };
      const result = await postAuthentication("request-phone-otp", payload);
      if (result.ok && result.challengeId && result.maskedPhone && result.expiresAt && result.resendAvailableAt) {
        setStatus("unverified");
        setMaskedPhone(result.maskedPhone);
        setEditingNumber(false);
        setPhoneInput("");
        setOtp("");
        setChallenge({
          challengeId: result.challengeId,
          purpose: "verify_account_phone",
          maskedPhone: result.maskedPhone,
          expiresAt: result.expiresAt,
          resendAvailableAt: result.resendAvailableAt,
          attemptsRemaining: result.attemptsRemaining ?? 5,
          maxAttempts: result.maxAttempts ?? 5,
        });
        setNowMs(Date.now());
        setOverrideCooldownUntil(null);
        setFeedback({
          error: false,
          text: `A 6-digit verification code has been issued for ${result.maskedPhone}.`,
        });
      } else if (result.code === "COOLDOWN_ACTIVE" && result.retryAfterSeconds) {
        setNowMs(Date.now());
        setOverrideCooldownUntil(Date.now() + result.retryAfterSeconds * 1000);
        setFeedback({ error: true, text: result.message ?? "Wait before requesting another code." });
      } else if (result.code === "INVALID_PHONE") {
        setPhoneError(result.message ?? "Enter a valid mobile number.");
      } else {
        setFeedback({
          error: true,
          text: result.message ?? "Could not send a verification code right now. Please try again.",
        });
      }
    } catch {
      setFeedback({ error: true, text: "We couldn’t connect. Check your connection and try again." });
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  async function submitPhoneNumber(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const err = validateClientPhone(phoneInput, phoneCountry);
    if (err) {
      setPhoneError(err);
      return;
    }
    await requestCode({ phone: phoneInput.trim(), phoneCountry });
  }

  async function submitOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    if (!/^\d{6}$/.test(otp)) {
      setOtpError("Enter all 6 digits of your verification code.");
      return;
    }
    submitting.current = true;
    setPending(true);
    setOtpError("");
    setFeedback(undefined);
    try {
      const result = await postAuthentication("verify-phone-otp", {
        purpose: "verify_account_phone",
        code: otp,
      });
      if (result.ok) {
        setStatus("verified");
        if (result.maskedPhone) setMaskedPhone(result.maskedPhone);
        setChallenge(null);
        setOtp("");
        setFeedback({
          error: false,
          text: "Your mobile number is verified. Your account is now eligible for verified marketplace actions.",
        });
      } else {
        const message = result.message ?? "The verification code could not be confirmed.";
        setOtpError(message);
        if (result.code === "OTP_EXHAUSTED" || result.code === "OTP_EXPIRED" || result.code === "CHALLENGE_UNAVAILABLE") {
          setChallenge(null);
          setOtp("");
        } else if (result.attemptsRemaining !== undefined && challenge) {
          setChallenge({ ...challenge, attemptsRemaining: result.attemptsRemaining });
        }
      }
    } catch {
      setFeedback({ error: true, text: "We couldn’t connect. Try again." });
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  if (status === "verified" || status === "pending_replacement") {
    return (
      <div className="space-y-5">
        <div role="status" className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
          <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-emerald-700" />
          <div className="space-y-1">
            <p className="text-label font-semibold text-foreground">Mobile number verified</p>
            <p className="text-label text-muted-foreground">
              {maskedPhone ? `${maskedPhone} is verified on your Ghumioo account.` : "Your mobile number is verified on your Ghumioo account."}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button asChild className="min-h-touch flex-1">
            <Link href={next}>Continue</Link>
          </Button>
          <Button asChild variant="outline" className="min-h-touch">
            <Link href="/account/security">Account security</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (editingNumber || status === "missing") {
    return (
      <div className="space-y-5">
        <p className="text-body text-muted-foreground">
          {status === "missing"
            ? "Add your mobile number to verify ownership before submitting travel requests, supplier applications, quotations, or accepting offers."
            : "Enter the mobile number you want to verify. Any previous unverified code will be invalidated."}
        </p>
        <form onSubmit={submitPhoneNumber} noValidate className="space-y-4" aria-busy={pending}>
          <PhoneField
            id="verify-phone-number"
            countryId="verify-phone-country"
            label="Mobile number"
            country={phoneCountry}
            value={phoneInput}
            error={phoneError}
            disabled={pending}
            hint="Default calling code is Nepal (+977). International mobile numbers are supported."
            onCountryChange={(nextCountry) => {
              setPhoneCountry(nextCountry);
              setPhoneError("");
            }}
            onValueChange={(nextValue) => {
              setPhoneInput(nextValue);
              setPhoneError("");
            }}
          />
          {feedback && (
            <p
              role={feedback.error ? "alert" : "status"}
              className={`rounded-lg p-3 text-label ${feedback.error ? "bg-destructive-surface text-destructive" : "bg-muted text-foreground"}`}
            >
              {feedback.text}
            </p>
          )}
          <div className="grid gap-2">
            <Button type="submit" disabled={pending} className="min-h-touch h-auto w-full whitespace-normal py-2.5 text-center">
              {pending ? "Sending verification code…" : "Send 6-digit verification code"}
            </Button>
            {status === "unverified" && (
              <Button
                type="button"
                variant="ghost"
                className="min-h-touch w-full"
                disabled={pending}
                onClick={() => {
                  setEditingNumber(false);
                  setPhoneError("");
                }}
              >
                Cancel
              </Button>
            )}
          </div>
        </form>
        <div className="space-y-2 border-t pt-4">
          <Link href={next} className="focus-ring inline-flex min-h-touch items-center text-label font-semibold text-link">
            Verify later
          </Link>
          <p className="text-xs text-muted-foreground">
            You can browse all 14 categories and save private drafts without mobile verification. Verified email and mobile are required before submitting requests, supplier applications, quotations, or accepting offers.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <p className="text-body text-muted-foreground">
          {challenge
            ? "Enter the 6-digit verification code for"
            : "Confirm ownership of your mobile number"}
        </p>
        <p className="text-card-title font-title tracking-wide">{maskedPhone}</p>
      </div>

      {challenge ? (
        <form onSubmit={submitOtp} noValidate className="space-y-4" aria-busy={pending}>
          <OtpInput value={otp} disabled={pending} error={otpError} onChange={(digits) => {
            setOtp(digits);
            if (otpError) setOtpError("");
          }} />
          {feedback && (
            <p
              role={feedback.error ? "alert" : "status"}
              className={`rounded-lg p-3 text-label ${feedback.error ? "bg-destructive-surface text-destructive" : "bg-muted text-foreground"}`}
            >
              {feedback.text}
            </p>
          )}
          <Button type="submit" disabled={pending || otp.length !== 6} className="min-h-touch w-full">
            {pending ? "Verifying…" : "Verify mobile number"}
          </Button>
          <div className="flex flex-col items-center gap-1 pt-1">
            {resendRemaining > 0 ? (
              <p className="text-label text-muted-foreground tabular-nums">
                Resend code in {formatCountdown(resendRemaining)}
              </p>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="min-h-touch w-full"
                disabled={pending}
                onClick={() => requestCode()}
              >
                Resend verification code
              </Button>
            )}
          </div>
        </form>
      ) : (
        <div className="space-y-3">
          {otpError && (
            <p role="alert" className="rounded-lg bg-destructive-surface p-3 text-label text-destructive">
              {otpError}
            </p>
          )}
          {feedback && (
            <p
              role={feedback.error ? "alert" : "status"}
              className={`rounded-lg p-3 text-label ${feedback.error ? "bg-destructive-surface text-destructive" : "bg-muted text-foreground"}`}
            >
              {feedback.text}
            </p>
          )}
          <Button
            type="button"
            disabled={pending}
            className="min-h-touch h-auto w-full whitespace-normal py-2.5 text-center"
            onClick={() => requestCode()}
          >
            {pending ? "Sending code…" : "Send 6-digit verification code"}
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <Button
          type="button"
          variant="ghost"
          className="min-h-touch px-2 text-label font-semibold text-link"
          disabled={pending}
          onClick={() => {
            setEditingNumber(true);
            setOtp("");
            setOtpError("");
            setFeedback(undefined);
          }}
        >
          Change mobile number
        </Button>
        <Link href={next} className="focus-ring inline-flex min-h-touch items-center text-label font-semibold text-link">
          Verify later
        </Link>
      </div>
      <p className="text-xs text-muted-foreground">
        Browsing all 14 categories, saving drafts, account recovery, and cancelling existing requests remain available before mobile verification.
      </p>
    </div>
  );
}
