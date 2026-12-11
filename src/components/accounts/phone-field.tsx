"use client";

import { useMemo } from "react";
import {
  DEFAULT_PHONE_COUNTRY,
  getCountryCallingOptions,
  parseMobileNumber,
} from "@/features/accounts/phone";
import { Input } from "@/components/ui/input";

export function PhoneField({
  id = "phone",
  countryId = "phoneCountry",
  label = "Mobile number",
  required = true,
  country,
  value,
  error,
  hint,
  disabled,
  onCountryChange,
  onValueChange,
  onBlur,
}: {
  id?: string;
  countryId?: string;
  label?: string;
  required?: boolean;
  country: string;
  value: string;
  error?: string;
  hint?: string;
  disabled?: boolean;
  onCountryChange: (nextCountry: string) => void;
  onValueChange: (nextValue: string) => void;
  onBlur?: () => void;
}) {
  const options = useMemo(() => getCountryCallingOptions(), []);
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = error ? errorId : hint ? hintId : undefined;

  return (
    <div className="space-y-1.5">
      <label className="block text-label font-semibold" htmlFor={id}>
        {label}
        {required && (
          <span className="ml-1 text-destructive" aria-hidden="true">
            *
          </span>
        )}
      </label>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,11.5rem)_minmax(0,1fr)]">
        <select
          id={countryId}
          name="phoneCountry"
          aria-label="Country calling code"
          value={country || DEFAULT_PHONE_COUNTRY}
          disabled={disabled}
          onChange={(event) => onCountryChange(event.target.value)}
          className="focus-ring h-11 min-h-touch w-full min-w-0 rounded-md border border-input bg-background px-3 text-label text-foreground disabled:cursor-not-allowed disabled:opacity-50"
        >
          {options.map((option) => (
            <option key={option.code} value={option.code}>
              {option.name} ({option.callingCode})
            </option>
          ))}
        </select>
        <Input
          id={id}
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder={country === "NP" ? "98XXXXXXXX" : "Enter your mobile number"}
          maxLength={32}
          value={value}
          disabled={disabled}
          required={required}
          aria-required={required}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          onChange={(event) => onValueChange(event.target.value)}
          onBlur={onBlur}
          className="min-h-touch min-w-0"
        />
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-label text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function validateClientPhone(value: string, country: string): string {
  const result = parseMobileNumber(value, country);
  return result.ok ? "" : result.message;
}
