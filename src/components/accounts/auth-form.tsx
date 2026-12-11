"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type FocusEvent, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { DEFAULT_PHONE_COUNTRY } from "@/features/accounts/phone";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { postAuthentication } from "./auth-requests";
import { PhoneField, validateClientPhone } from "./phone-field";

const copy = {
  login: { action: "Sign in", endpoint: "sign-in/email" },
  register: { action: "Continue", endpoint: "sign-up/email" },
  verify: { action: "Send verification link", endpoint: "send-verification-email" },
  forgot: { action: "Send reset email", endpoint: "request-password-reset" },
  reset: { action: "Save new password", endpoint: "reset-password" },
  confirm: { action: "Verify email and create account", endpoint: "complete-registration" },
  change: { action: "Send confirmation link", endpoint: "request-email-change" },
  confirmChange: { action: "Confirm email change", endpoint: "complete-email-change" },
} as const;

export type AccountFormMode = keyof typeof copy;

const subscribe = () => () => {};
const fragment = () => window.location.hash.slice(1);
function subscribeToFragment(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}
const domains: Record<string, string> = {
  "gmial.com": "gmail.com", "gmal.com": "gmail.com", "gmai.com": "gmail.com", "gmail.con": "gmail.com",
  "hotmial.com": "hotmail.com", "yaho.com": "yahoo.com", "outlok.com": "outlook.com", "icloud.con": "icloud.com",
};

function typo(value: string) {
  const at = value.lastIndexOf("@");
  const domain = domains[value.slice(at + 1).toLowerCase()];
  return at > 0 && domain ? value.slice(0, at + 1) + domain : "";
}

export function AuthForm({
  mode,
  next,
  initialName,
  initialEmail,
  correcting = false,
  guidePhoneVerification = false,
}: {
  mode: AccountFormMode;
  next: string;
  initialName?: string;
  initialEmail?: string;
  correcting?: boolean;
  guidePhoneVerification?: boolean;
}) {
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const token = useSyncExternalStore(subscribeToFragment, fragment, () => "");
  const submitting = useRef(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const [suggestion, setSuggestion] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [phoneCountry, setPhoneCountry] = useState<string>(DEFAULT_PHONE_COUNTRY);
  const [phoneValue, setPhoneValue] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();
  const newPassword = mode === "confirm" || mode === "reset";
  const credentials = mode === "login" || mode === "change" || newPassword;
  const tokenRequired = newPassword || mode === "confirmChange";
  const phoneRequired = mode === "register" || (mode === "verify" && !correcting);
  const hasToken = /^[A-Za-z0-9_-]{43}$/.test(token);

  useEffect(() => {
    if (correcting) emailRef.current?.focus();
  }, [correcting]);

  function validateField(event: FocusEvent<HTMLInputElement> | FormEvent<HTMLInputElement>) {
    const { id, value, validity } = event.currentTarget;
    let message = "";
    if (!value.trim() && id === "name") message = mode === "register" ? "Enter your full name." : "Enter your display name.";
    else if (!value && id === "email") message = "Enter your email address.";
    else if (validity.typeMismatch && id === "email") message = "Enter an email address such as name@example.com.";
    else if (!value && id === "password") message = "Enter your password.";
    else if (id === "password" && newPassword && [...value.normalize("NFC")].length < 15) message = "Use at least 15 characters.";
    setFieldErrors((fields) => ({ ...fields, [id]: message }));
    if ((mode === "register" || mode === "verify" || mode === "change") && id === "email" && !message) {
      setSuggestion(typo(value));
    }
  }

  function clearField(event: ChangeEvent<HTMLInputElement>) {
    const { id } = event.currentTarget;
    setFieldErrors((fields) => (fields[id] ? { ...fields, [id]: "" } : fields));
    if (id === "email") setSuggestion("");
  }

  const fieldEvents = { onBlur: validateField, onInvalid: validateField, onChange: clearField };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const values = new FormData(event.currentTarget);
    const errors: Record<string, string> = {};

    const name = values.get("name");
    if (typeof name === "string" && (!name.trim() || /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(name))) {
      errors.name = mode === "register" ? "Enter your full name." : "Enter a valid display name.";
    }
    if (!tokenRequired) {
      const email = String(values.get("email") ?? "").trim();
      if (!email) errors.email = "Enter your email address.";
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter an email address such as name@example.com.";
    }
    if (phoneRequired) {
      const phoneError = validateClientPhone(phoneValue, phoneCountry);
      if (phoneError) errors.phone = phoneError;
    }
    const password = values.get("newPassword");
    if (typeof password === "string" && [...password.normalize("NFC")].length < 15) {
      errors.password = "Use at least 15 characters.";
    }
    const currentPwd = values.get("password");
    if (typeof currentPwd === "string" && !currentPwd) {
      errors.password = "Enter your password.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      const firstId = ["name", "email", "phone", "password"].find((key) => errors[key]);
      if (firstId) event.currentTarget.querySelector<HTMLElement>(`#${firstId}`)?.focus();
      return;
    }

    if (tokenRequired && !hasToken) return;
    const payload: Record<string, string> = Object.fromEntries(
      [...values].map(([key, value]) => [key, String(value)]),
    );
    payload.next = next;
    if (phoneRequired) {
      payload.phone = phoneValue.trim();
      payload.phoneCountry = phoneCountry;
    }
    if (tokenRequired) payload.token = token;

    submitting.current = true;
    setPending(true);
    setFeedback(undefined);
    let navigating = false;
    try {
      const result = await postAuthentication(copy[mode].endpoint, payload);
      if (result.ok) {
        const defaultDestination =
          mode === "login"
            ? guidePhoneVerification
              ? next === "/account"
                ? "/verify-phone"
                : `/verify-phone?${new URLSearchParams({ next })}`
              : next
            : undefined;
        const destination = result.destination ?? defaultDestination;
        if (destination) {
          window.location.replace(destination);
          navigating = true;
          return;
        }
        setFeedback({
          error: false,
          text:
            mode === "change"
              ? "Check your new email for a confirmation link. Keep using your current email until you confirm the change."
              : "If the address is linked to an active account, check your inbox and spam folder for a reset link.",
        });
      } else {
        if (result.code === "INVALID_PHONE" && result.message) {
          setFieldErrors((fields) => ({ ...fields, phone: result.message! }));
          setFeedback({ error: true, text: result.message });
        } else {
          const text =
            result.status === 429
              ? "Too many attempts. Wait a few minutes and try again."
              : result.code === "WEAK_PASSWORD"
                ? "Choose a different password with at least 15 characters. Avoid commonly used or exposed passwords."
                : result.code === "PASSWORD_CHECK_UNAVAILABLE"
                  ? "We couldn’t check this password right now. Try again shortly."
                  : result.code === "LINK_UNAVAILABLE"
                    ? "This link has expired or has already been used. Request a new link or sign in."
                    : result.code === "EMAIL_CHANGE_UNAVAILABLE"
                      ? "Check your current password and the new email address. Contact support if you still need help."
                      : result.status >= 500
                        ? "Account services are temporarily unavailable. Try again shortly."
                        : mode === "login"
                          ? "The email or password is incorrect, or this account is unavailable."
                          : result.message ?? "Check the information you entered and try again.";
          setFeedback({ error: true, text });
        }
      }
    } catch {
      setFeedback({ error: true, text: "We couldn’t connect. Try again." });
    } finally {
      if (!navigating) {
        submitting.current = false;
        setPending(false);
      }
    }
  }

  if (tokenRequired && ready && !hasToken) {
    return (
      <p role="alert" className="text-label text-destructive">
        This link is incomplete. Open the full link from your email or request a new one.
      </p>
    );
  }

  const activeErrorSummary = Object.values(fieldErrors).filter(Boolean);

  return (
    <form
      method="post"
      action={`/api/auth/${copy[mode].endpoint}`}
      onSubmit={submit}
      noValidate={phoneRequired}
      className="space-y-4"
      aria-busy={pending}
    >
      {activeErrorSummary.length > 0 && (
        <div role="alert" className="rounded-lg bg-destructive-surface p-3 text-label text-destructive">
          <p className="font-semibold">Please fix the following before continuing:</p>
          <ul className="mt-1 list-disc pl-5">
            {activeErrorSummary.map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        </div>
      )}
      {(mode === "register" || mode === "confirm") && (
        <div className="space-y-1.5">
          <label className="text-label font-semibold" htmlFor="name">
            {mode === "register" ? "Full name" : "Display name"}
            {mode === "register" && <span className="ml-1 text-destructive" aria-hidden="true">*</span>}
          </label>
          <Input
            id="name"
            name="name"
            autoComplete="name"
            placeholder={mode === "register" ? "Enter your full name" : undefined}
            defaultValue={initialName}
            maxLength={100}
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? "name-error" : undefined}
            {...fieldEvents}
            required
          />
          {fieldErrors.name && (
            <p id="name-error" className="text-label text-destructive">
              {fieldErrors.name}
            </p>
          )}
        </div>
      )}
      {!tokenRequired && (
        <div className="space-y-1.5">
          <label className="text-label font-semibold" htmlFor="email">
            {correcting || mode === "change" ? "New email address" : "Email address"}
            {(mode === "register" || (mode === "verify" && !correcting)) && (
              <span className="ml-1 text-destructive" aria-hidden="true">*</span>
            )}
          </label>
          <Input
            id="email"
            type="email"
            name="email"
            ref={emailRef}
            placeholder={mode === "register" ? "Enter your email address" : undefined}
            defaultValue={initialEmail}
            spellCheck={false}
            autoComplete={mode === "login" ? "username" : "email"}
            maxLength={254}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "email-error" : suggestion ? "email-suggestion" : undefined}
            {...fieldEvents}
            required
          />
          {fieldErrors.email && (
            <p id="email-error" className="text-label text-destructive">
              {fieldErrors.email}
            </p>
          )}
          {suggestion && (
            <p id="email-suggestion" className="break-all text-label">
              Did you mean{" "}
              <button
                type="button"
                className="focus-ring min-h-touch font-semibold text-link underline"
                onClick={() => {
                  if (emailRef.current) emailRef.current.value = suggestion;
                  setSuggestion("");
                  emailRef.current?.focus();
                }}
              >
                {suggestion}
              </button>
              ?
            </p>
          )}
        </div>
      )}
      {phoneRequired && (
        <PhoneField
          country={phoneCountry}
          value={phoneValue}
          error={fieldErrors.phone}
          disabled={pending}
          hint="Required for account security and marketplace bookings. Kept private under Ghumioo’s privacy rules."
          onCountryChange={(nextCountry) => {
            setPhoneCountry(nextCountry);
            setFieldErrors((fields) => (fields.phone ? { ...fields, phone: "" } : fields));
          }}
          onValueChange={(nextValue) => {
            setPhoneValue(nextValue);
            setFieldErrors((fields) => (fields.phone ? { ...fields, phone: "" } : fields));
          }}
          onBlur={() => {
            const phoneError = validateClientPhone(phoneValue, phoneCountry);
            setFieldErrors((fields) => ({ ...fields, phone: phoneError }));
          }}
        />
      )}
      {credentials && (
        <div className="space-y-1.5">
          <label className="text-label font-semibold" htmlFor="password">
            {newPassword ? "New password" : mode === "change" ? "Current password" : "Password"}
          </label>
          <div className="relative">
            <Input
              id="password"
              className="pr-14"
              type={passwordVisible ? "text" : "password"}
              name={newPassword ? "newPassword" : "password"}
              autoComplete={newPassword ? "new-password" : "current-password"}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? "password-error" : newPassword ? "password-hint" : undefined}
              {...fieldEvents}
              maxLength={256}
              required
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-0 top-0 min-h-full min-w-touch"
              aria-label={passwordVisible ? "Hide password" : "Show password"}
              aria-controls="password"
              onClick={() => setPasswordVisible(!passwordVisible)}
            >
              {passwordVisible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            </Button>
          </div>
          {fieldErrors.password && (
            <p id="password-error" className="text-label text-destructive">
              {fieldErrors.password}
            </p>
          )}
          {newPassword && !fieldErrors.password && (
            <p id="password-hint" className="text-label text-muted-foreground">
              Use 15–128 characters. A password manager or a phrase of several unrelated words can help.
            </p>
          )}
        </div>
      )}
      {mode === "register" && (
        <p className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
          You’ll verify your email first and choose a password, then confirm your mobile number with a 6-digit code before submitting requests, applications, quotations, or accepting offers.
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
      <Button type="submit" disabled={!ready || pending} className="min-h-touch w-full">
        {pending ? "Please wait…" : correcting ? "Send to new email" : copy[mode].action}
      </Button>
    </form>
  );
}
