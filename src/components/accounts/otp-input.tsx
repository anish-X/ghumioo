"use client";

import { useRef, useState } from "react";

/**
 * Accessible segmented 6-digit OTP input backed by a single logical input element.
 * Supports full paste, mobile numeric keyboard, `one-time-code` autofill,
 * keyboard editing, and screen-reader announcements without focus-jumping issues.
 */
export function OtpInput({
  id = "otp-code",
  label = "6-digit verification code",
  value,
  disabled,
  error,
  onChange,
}: {
  id?: string;
  label?: string;
  value: string;
  disabled?: boolean;
  error?: string;
  onChange: (digits: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const clean = value.replace(/\D/g, "").slice(0, 6);
  const activeIndex = Math.min(clean.length, 5);
  const errorId = `${id}-error`;

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-label font-semibold">
        {label}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          value={clean}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : `${id}-hint`}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(event) => {
            const digits = event.target.value.replace(/\D/g, "").slice(0, 6);
            onChange(digits);
          }}
          className="peer absolute inset-0 z-10 h-full w-full cursor-text opacity-0 disabled:cursor-not-allowed"
        />
        <div
          aria-hidden="true"
          onClick={() => inputRef.current?.focus()}
          className="grid grid-cols-6 gap-2"
        >
          {Array.from({ length: 6 }, (_, index) => {
            const digit = clean[index] ?? "";
            const isCurrent = focused && index === activeIndex;
            return (
              <div
                key={index}
                className={[
                  "flex h-12 min-h-touch items-center justify-center rounded-lg border bg-background text-lg font-semibold tabular-nums transition-colors",
                  error
                    ? "border-destructive text-destructive"
                    : isCurrent
                      ? "border-primary ring-2 ring-primary/25"
                      : digit
                        ? "border-foreground/40 text-foreground"
                        : "border-input text-muted-foreground",
                  disabled ? "opacity-50" : "",
                ].join(" ")}
              >
                {digit || "·"}
              </div>
            );
          })}
        </div>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-label text-destructive">
          {error}
        </p>
      ) : (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          Enter or paste the 6-digit code sent to your mobile number.
        </p>
      )}
    </div>
  );
}
