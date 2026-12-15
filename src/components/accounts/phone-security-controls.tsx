"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { DEFAULT_PHONE_COUNTRY } from "@/features/accounts/phone";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { postAuthentication } from "./auth-requests";
import { OtpInput } from "./otp-input";
import { PhoneField, validateClientPhone } from "./phone-field";

export type PhoneSecurityState = {
  serverTimeMs: number;
  phoneStatus: "missing" | "unverified" | "verified" | "pending_replacement";
  phoneMasked: string | null;
  phoneCountry: string | null;
  pendingPhoneMasked: string | null;
  isPlatformAdministrator: boolean;
  activeChangeChallenge: {
    challengeId: string;
    maskedPhone: string;
    expiresAt: string;
    resendAvailableAt: string;
    attemptsRemaining: number;
  } | null;
};

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

export function PhoneSecurityControls({ initial }: { initial: PhoneSecurityState }) {
  const submitting = useRef(false);
  const [phoneStatus, setPhoneStatus] = useState(initial.phoneStatus);
  const [phoneMasked, setPhoneMasked] = useState(initial.phoneMasked);
  const [pendingPhoneMasked, setPendingPhoneMasked] = useState(initial.pendingPhoneMasked);
  const [challenge, setChallenge] = useState(initial.activeChangeChallenge);
  const [changing, setChanging] = useState(initial.phoneStatus === "pending_replacement");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [phoneCountry, setPhoneCountry] = useState(initial.phoneCountry ?? DEFAULT_PHONE_COUNTRY);
  const [phoneInput, setPhoneInput] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [otp, setOtp] = useState("");
  const [otpError, setOtpError] = useState("");
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();
  const [nowMs, setNowMs] = useState(initial.serverTimeMs);
  const effectiveCooldownTarget = challenge?.resendAvailableAt ? new Date(challenge.resendAvailableAt).getTime() : 0;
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

  async function startChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    if (!password) {
      setFeedback({ error: true, text: "Enter your current password to continue." });
      return;
    }
    const err = validateClientPhone(phoneInput, phoneCountry);
    if (err) {
      setPhoneError(err);
      return;
    }
    submitting.current = true;
    setPending(true);
    setPhoneError("");
    setOtpError("");
    setFeedback(undefined);
    try {
      const result = await postAuthentication("request-phone-change", {
        password,
        phone: phoneInput.trim(),
        phoneCountry,
      });
      if (result.ok && result.challengeId && result.maskedPhone && result.expiresAt && result.resendAvailableAt) {
        setPhoneStatus("pending_replacement");
        setPendingPhoneMasked(result.maskedPhone);
        setPassword("");
        setPhoneInput("");
        setOtp("");
        setChallenge({
          challengeId: result.challengeId,
          maskedPhone: result.maskedPhone,
          expiresAt: result.expiresAt,
          resendAvailableAt: result.resendAvailableAt,
          attemptsRemaining: result.attemptsRemaining ?? 5,
        });
        setNowMs(Date.now());
        setFeedback({
          error: false,
          text: `Enter the 6-digit verification code for ${result.maskedPhone}. Your existing verified number remains active until confirmation.`,
        });
      } else {
        setFeedback({
          error: true,
          text: result.message ?? "Could not start the mobile number change. Check your password and new mobile number.",
        });
      }
    } catch {
      setFeedback({ error: true, text: "We couldn’t connect. Try again." });
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  async function resendChangeOtp() {
    if (submitting.current || resendRemaining > 0) return;
    submitting.current = true;
    setPending(true);
    setOtpError("");
    setFeedback(undefined);
    try {
      const result = await postAuthentication("request-phone-otp", { purpose: "verify_phone_change" });
      if (result.ok && result.challengeId && result.maskedPhone && result.expiresAt && result.resendAvailableAt) {
        setChallenge({
          challengeId: result.challengeId,
          maskedPhone: result.maskedPhone,
          expiresAt: result.expiresAt,
          resendAvailableAt: result.resendAvailableAt,
          attemptsRemaining: result.attemptsRemaining ?? 5,
        });
        setOtp("");
        setFeedback({ error: false, text: `A new 6-digit verification code has been issued for ${result.maskedPhone}.` });
      } else {
        setFeedback({ error: true, text: result.message ?? "Could not resend the code right now." });
      }
    } catch {
      setFeedback({ error: true, text: "We couldn’t connect. Try again." });
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  async function verifyChangeOtp(event: FormEvent<HTMLFormElement>) {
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
        purpose: "verify_phone_change",
        code: otp,
      });
      if (result.ok) {
        setPhoneStatus("verified");
        if (result.maskedPhone) setPhoneMasked(result.maskedPhone);
        setPendingPhoneMasked(null);
        setChallenge(null);
        setChanging(false);
        setOtp("");
        setFeedback({
          error: false,
          text: "Your verified mobile number has been updated. Other signed-in sessions were signed out and a security notice was sent to your email.",
        });
      } else {
        setOtpError(result.message ?? "The verification code could not be confirmed.");
        if (result.code === "OTP_EXHAUSTED" || result.code === "OTP_EXPIRED" || result.code === "CHALLENGE_UNAVAILABLE") {
          setChallenge(null);
          setOtp("");
        }
      }
    } catch {
      setFeedback({ error: true, text: "We couldn’t connect. Try again." });
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  async function cancelChange() {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setFeedback(undefined);
    setOtpError("");
    try {
      const result = await postAuthentication("cancel-phone-change", {});
      if (result.ok) {
        setPhoneStatus("verified");
        setPendingPhoneMasked(null);
        setChallenge(null);
        setChanging(false);
        setOtp("");
        setFeedback({ error: false, text: "Pending mobile number change cancelled. Your current verified mobile number remains active." });
      } else {
        setFeedback({ error: true, text: "Could not cancel the pending change. Try again." });
      }
    } catch {
      setFeedback({ error: true, text: "We couldn’t connect. Try again." });
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  const statusLabel =
    phoneStatus === "verified"
      ? "Verified"
      : phoneStatus === "pending_replacement"
        ? "Verified (replacement pending)"
        : phoneStatus === "unverified"
          ? "Not verified"
          : "Not added";

  return (
    <section className="max-w-md space-y-4 border-b pb-6" aria-labelledby="security-mobile">
      <div className="space-y-1">
        <h2 id="security-mobile" className="text-section-title font-title">
          Mobile number
        </h2>
        <p className="text-body text-muted-foreground">
          {phoneMasked ? (
            <>
              Current number: <strong className="text-foreground">{phoneMasked}</strong> ·{" "}
              <span className="font-medium text-foreground">{statusLabel}</span>
            </>
          ) : (
            <>
              Status: <span className="font-medium text-foreground">{statusLabel}</span>
            </>
          )}
        </p>
      </div>

      {(phoneStatus === "missing" || phoneStatus === "unverified") && (
        <div className="space-y-3">
          <p className="text-label text-muted-foreground">
            {phoneStatus === "missing"
              ? "Add and verify a mobile number to submit travel requests, supplier applications, quotations, or accept offers."
              : "Verify your mobile number with a 6-digit code to unlock verified marketplace actions."}
          </p>
          <Button asChild className="min-h-touch">
            <Link href="/verify-phone?next=%2Faccount%2Fsecurity">
              {phoneStatus === "missing" ? "Add and verify mobile number" : "Verify mobile number"}
            </Link>
          </Button>
        </div>
      )}

      {(phoneStatus === "verified" || phoneStatus === "pending_replacement") && (
        <>
          {initial.isPlatformAdministrator ? (
            <p className="text-label text-muted-foreground">
              Contact support to change an administrator’s verified mobile number.
            </p>
          ) : !changing ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-touch"
              onClick={() => {
                setChanging(true);
                setFeedback(undefined);
              }}
            >
              Change mobile number
            </Button>
          ) : phoneStatus === "pending_replacement" && pendingPhoneMasked ? (
            <div className="space-y-4 rounded-xl border p-4">
              <div className="space-y-1">
                <p className="text-label font-semibold">Confirm replacement mobile number</p>
                <p className="text-label text-muted-foreground">
                  Replacement number: <strong className="text-foreground">{pendingPhoneMasked}</strong>. Your current number ({phoneMasked}) remains active until you verify this code.
                </p>
              </div>
              {challenge ? (
                <form onSubmit={verifyChangeOtp} noValidate className="space-y-4" aria-busy={pending}>
                  <OtpInput
                    id="replace-phone-otp"
                    value={otp}
                    disabled={pending}
                    error={otpError}
                    onChange={(digits) => {
                      setOtp(digits);
                      if (otpError) setOtpError("");
                    }}
                  />
                  <Button type="submit" disabled={pending || otp.length !== 6} className="min-h-touch w-full">
                    {pending ? "Confirming replacement…" : "Confirm new mobile number"}
                  </Button>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {resendRemaining > 0 ? (
                      <span className="text-label text-muted-foreground tabular-nums">
                        Resend code in {formatCountdown(resendRemaining)}
                      </span>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-touch"
                        disabled={pending}
                        onClick={resendChangeOtp}
                      >
                        Resend code
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-touch"
                      disabled={pending}
                      onClick={cancelChange}
                    >
                      Cancel pending change
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="space-y-3">
                  {otpError && (
                    <p role="alert" className="rounded-lg bg-destructive-surface p-3 text-label text-destructive">
                      {otpError}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" className="min-h-touch" disabled={pending} onClick={resendChangeOtp}>
                      {pending ? "Sending…" : "Send new 6-digit code"}
                    </Button>
                    <Button type="button" variant="ghost" className="min-h-touch" disabled={pending} onClick={cancelChange}>
                      Cancel pending change
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={startChange} noValidate className="space-y-4 rounded-xl border p-4" aria-busy={pending}>
              <p className="text-label text-muted-foreground">
                Confirm your current password and enter your replacement mobile number. Your existing verified number remains active until the replacement code is confirmed.
              </p>
              <div className="space-y-1.5">
                <label className="text-label font-semibold" htmlFor="phone-change-password">
                  Current password <span className="text-destructive" aria-hidden="true">*</span>
                </label>
                <div className="relative">
                  <Input
                    id="phone-change-password"
                    name="password"
                    type={passwordVisible ? "text" : "password"}
                    autoComplete="current-password"
                    className="pr-14"
                    value={password}
                    disabled={pending}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-0 top-0 min-h-full min-w-touch"
                    aria-label={passwordVisible ? "Hide password" : "Show password"}
                    aria-controls="phone-change-password"
                    onClick={() => setPasswordVisible(!passwordVisible)}
                  >
                    {passwordVisible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                  </Button>
                </div>
              </div>
              <PhoneField
                id="replacement-phone"
                countryId="replacement-phone-country"
                label="New mobile number"
                country={phoneCountry}
                value={phoneInput}
                error={phoneError}
                disabled={pending}
                onCountryChange={(nextCountry) => {
                  setPhoneCountry(nextCountry);
                  setPhoneError("");
                }}
                onValueChange={(nextValue) => {
                  setPhoneInput(nextValue);
                  setPhoneError("");
                }}
              />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={pending} className="min-h-touch">
                  {pending ? "Sending verification code…" : "Send verification code"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-touch"
                  disabled={pending}
                  onClick={() => {
                    setChanging(false);
                    setPassword("");
                    setPhoneInput("");
                    setPhoneError("");
                    setFeedback(undefined);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </>
      )}

      {feedback && (
        <p
          role={feedback.error ? "alert" : "status"}
          className={`rounded-lg p-3 text-label ${feedback.error ? "bg-destructive-surface text-destructive" : "bg-muted text-foreground"}`}
        >
          {feedback.text}
        </p>
      )}
    </section>
  );
}
