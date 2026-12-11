"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { DEFAULT_PHONE_COUNTRY } from "@/features/accounts/phone";
import { Button } from "@/components/ui/button";
import { AuthForm } from "./auth-form";
import { postAuthentication } from "./auth-requests";
import { PhoneField, validateClientPhone } from "./phone-field";

export function PendingVerification({
  email,
  name,
  phoneMasked: initialPhoneMasked,
  next,
  issued,
}: {
  email: string;
  name?: string;
  phoneMasked?: string;
  next: string;
  issued: number;
}) {
  const retryAt = useRef(issued + 60_000);
  const sending = useRef(false);
  const changeButton = useRef<HTMLButtonElement>(null);
  const changePhoneButton = useRef<HTMLButtonElement>(null);
  const [remaining, setRemaining] = useState(60);
  const [pending, setPending] = useState(false);
  const [editing, setEditing] = useState<"none" | "email" | "phone">("none");
  const [phoneMasked, setPhoneMasked] = useState(initialPhoneMasked);
  const [phoneCountry, setPhoneCountry] = useState<string>(DEFAULT_PHONE_COUNTRY);
  const [phoneValue, setPhoneValue] = useState("");
  const [phoneError, setPhoneError] = useState("");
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
        setFeedback({
          error: true,
          text:
            result.status === 429
              ? "Too many requests. Wait a few minutes and try again."
              : "The request couldn’t be saved. Retry shortly.",
        });
      }
    } catch {
      setFeedback({ error: true, text: "We couldn’t connect. Try again." });
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  async function savePendingPhone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    const err = validateClientPhone(phoneValue, phoneCountry);
    if (err) {
      setPhoneError(err);
      return;
    }
    sending.current = true;
    setPending(true);
    setPhoneError("");
    setFeedback(undefined);
    try {
      const result = await postAuthentication("update-pending-phone", {
        phone: phoneValue.trim(),
        phoneCountry,
      });
      if (result.ok) {
        if (result.phoneMasked) setPhoneMasked(result.phoneMasked);
        setPhoneValue("");
        setEditing("none");
        setFeedback({
          error: false,
          text: "Mobile number updated for your pending registration. Your email verification link remains valid.",
        });
        requestAnimationFrame(() => changePhoneButton.current?.focus());
      } else {
        setPhoneError(result.message ?? "Could not update your mobile number. Check the number and try again.");
      }
    } catch {
      setPhoneError("We couldn’t connect. Try again.");
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  if (editing === "email") {
    return (
      <div className="space-y-3">
        <AuthForm mode="verify" next={next} initialEmail={email} correcting />
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setEditing("none");
            requestAnimationFrame(() => changeButton.current?.focus());
          }}
        >
          Cancel
        </Button>
      </div>
    );
  }

  if (editing === "phone") {
    return (
      <form onSubmit={savePendingPhone} noValidate className="space-y-3">
        <PhoneField
          id="pending-phone"
          countryId="pending-phone-country"
          label="New mobile number"
          country={phoneCountry}
          value={phoneValue}
          error={phoneError}
          disabled={pending}
          hint="Updating your mobile number keeps your existing email verification link active."
          onCountryChange={(nextCountry) => {
            setPhoneCountry(nextCountry);
            setPhoneError("");
          }}
          onValueChange={(nextValue) => {
            setPhoneValue(nextValue);
            setPhoneError("");
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className="min-h-touch" disabled={pending}>
            {pending ? "Saving…" : "Update mobile number"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="min-h-touch"
            disabled={pending}
            onClick={() => {
              setEditing("none");
              setPhoneError("");
              requestAnimationFrame(() => changePhoneButton.current?.focus());
            }}
          >
            Cancel
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-4">
      <p className="break-words text-body">
        We’ll use <strong>{email}</strong>
        {phoneMasked ? (
          <>
            {" "}
            and <strong>{phoneMasked}</strong>
          </>
        ) : null}{" "}
        for your Ghumioo account.
      </p>
      <p className="text-body text-muted-foreground">
        Check your inbox and spam folder for the verification link. Open the latest message to set your password, then verify your mobile number.
      </p>
      <div className="grid gap-2">
        <Button type="button" variant="outline" className="min-h-touch" onClick={resend} disabled={pending || remaining > 0}>
          {pending ? "Requesting link…" : "Resend verification"}
        </Button>
        {remaining > 0 && <p className="text-center text-label text-muted-foreground">Resend available in {remaining}s</p>}
        <Button ref={changeButton} type="button" variant="ghost" className="min-h-touch" onClick={() => setEditing("email")}>
          Change email address
        </Button>
        <Button ref={changePhoneButton} type="button" variant="ghost" className="min-h-touch" onClick={() => setEditing("phone")}>
          Change mobile number
        </Button>
      </div>
      {feedback && (
        <p
          role={feedback.error ? "alert" : "status"}
          className={`rounded-lg p-3 text-label ${feedback.error ? "bg-destructive-surface text-destructive" : "bg-muted text-foreground"}`}
        >
          {feedback.text}
        </p>
      )}
    </div>
  );
}
