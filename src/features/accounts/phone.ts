import {
  getCountries,
  getCountryCallingCode,
  isSupportedCountry,
  parsePhoneNumberFromString,
  type CountryCode,
  type NumberType,
} from "libphonenumber-js/max";

export const DEFAULT_PHONE_COUNTRY: CountryCode = "NP";
export const DEFAULT_PHONE_CALLING_CODE = "+977";

export type NormalizedMobileNumber = {
  e164: string;
  country: CountryCode;
  callingCode: string;
  nationalNumber: string;
  type: "MOBILE" | "FIXED_LINE_OR_MOBILE";
};

export type PhoneValidationErrorCode =
  | "PHONE_REQUIRED"
  | "PHONE_COUNTRY_INVALID"
  | "PHONE_FORMAT_INVALID"
  | "PHONE_COUNTRY_MISMATCH"
  | "PHONE_NOT_MOBILE";

export type PhoneParseResult =
  | { ok: true; value: NormalizedMobileNumber }
  | { ok: false; code: PhoneValidationErrorCode; message: string };

const ALLOWED_MOBILE_TYPES = new Set<NumberType>(["MOBILE", "FIXED_LINE_OR_MOBILE"]);
const PRIORITY_COUNTRIES: readonly CountryCode[] = [
  "NP",
  "IN",
  "US",
  "GB",
  "AU",
  "CA",
  "JP",
  "KR",
  "CN",
  "DE",
  "FR",
  "SG",
  "AE",
  "TH",
  "MY",
];

export type CountryCallingOption = {
  code: CountryCode;
  callingCode: string;
  name: string;
  label: string;
};

let cachedCountries: readonly CountryCallingOption[] | undefined;

export function getCountryCallingOptions(): readonly CountryCallingOption[] {
  if (cachedCountries) return cachedCountries;
  const displayNames =
    typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function"
      ? new Intl.DisplayNames(["en"], { type: "region" })
      : null;

  const all = getCountries();
  const prioritySet = new Set<CountryCode>(PRIORITY_COUNTRIES);

  const toOption = (code: CountryCode): CountryCallingOption => {
    const callingCode = `+${getCountryCallingCode(code)}`;
    const name = displayNames?.of(code) ?? code;
    return { code, callingCode, name, label: `${name} (${callingCode})` };
  };

  const priority = PRIORITY_COUNTRIES.filter((c) => isSupportedCountry(c)).map(toOption);
  const rest = all
    .filter((c) => !prioritySet.has(c))
    .map(toOption)
    .sort((a, b) => a.name.localeCompare(b.name, "en"));

  cachedCountries = [...priority, ...rest];
  return cachedCountries;
}

export function normalizePhoneCountry(raw?: string | null): CountryCode | null {
  if (!raw || !raw.trim()) return DEFAULT_PHONE_COUNTRY;
  const upper = raw.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return null;
  return isSupportedCountry(upper) ? (upper as CountryCode) : null;
}

/**
 * Authoritative standards-based mobile number normalization and validation using
 * `libphonenumber-js/max` (Google libphonenumber ITU/carrier metadata).
 *
 * - Defaults to Nepal (`NP` / `+977`) when no explicit country or international `+` prefix is supplied.
 * - Normalizes all accepted numbers to canonical E.164 (`+[1-9][0-9]{7,14}`).
 * - Rejects fixed-line, toll-free, premium-rate, VoIP, pager, and malformed inputs.
 * - Accepts `MOBILE` and `FIXED_LINE_OR_MOBILE` (required for NANP/+1 and similar regions
 *   where carriers share mobile and fixed-line numbering plans).
 * - Does not hard-code undocumented Nepal prefix assumptions; delegates to libphonenumber metadata.
 */
export function parseMobileNumber(
  rawPhone: unknown,
  rawCountry?: string | null,
): PhoneParseResult {
  if (typeof rawPhone !== "string") {
    return { ok: false, code: "PHONE_REQUIRED", message: "Enter your mobile number." };
  }
  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return { ok: false, code: "PHONE_REQUIRED", message: "Enter your mobile number." };
  }
  // Reject control characters, bidi overrides, letters, or suspiciously long input.
  if (
    trimmed.length > 32 ||
    /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(trimmed) ||
    /[A-Za-z]/.test(trimmed) ||
    !/^[+\d\s().-]+$/.test(trimmed)
  ) {
    return {
      ok: false,
      code: "PHONE_FORMAT_INVALID",
      message: "Enter a valid mobile number using digits only (and optional + country code).",
    };
  }

  const hasExplicitCountry = typeof rawCountry === "string" && rawCountry.trim().length > 0;
  const country = normalizePhoneCountry(rawCountry);
  if (!country) {
    return {
      ok: false,
      code: "PHONE_COUNTRY_INVALID",
      message: "Select a valid country calling code.",
    };
  }

  // Convert standard international exit prefix `00...` to `+...` when unambiguous.
  const candidate = trimmed.startsWith("00") ? `+${trimmed.slice(2)}` : trimmed;
  const hasExplicitPlus = candidate.startsWith("+");

  // Reject multiple '+' signs or misplaced '+' signs.
  if (hasExplicitPlus && candidate.slice(1).includes("+")) {
    return {
      ok: false,
      code: "PHONE_FORMAT_INVALID",
      message: "Enter a valid mobile number.",
    };
  }
  if (!hasExplicitPlus && candidate.includes("+")) {
    return {
      ok: false,
      code: "PHONE_FORMAT_INVALID",
      message: "Enter a valid mobile number.",
    };
  }

  const parsed = hasExplicitPlus
    ? parsePhoneNumberFromString(candidate)
    : parsePhoneNumberFromString(candidate, country);

  if (!parsed || !parsed.isValid() || !parsed.country) {
    return {
      ok: false,
      code: "PHONE_FORMAT_INVALID",
      message:
        country === "NP"
          ? "Enter a valid Nepal mobile number (for example, 98XXXXXXXX) or choose another country code."
          : "Enter a valid mobile number for the selected country calling code.",
    };
  }

  // If the caller explicitly selected a country calling code AND typed a `+...` international
  // prefix, reject clearly mismatched country-code combinations (allow shared calling codes like +1).
  if (hasExplicitCountry && hasExplicitPlus) {
    const expectedCallingCode = getCountryCallingCode(country);
    if (parsed.countryCallingCode !== expectedCallingCode) {
      return {
        ok: false,
        code: "PHONE_COUNTRY_MISMATCH",
        message: `The number entered does not match the selected country calling code (+${expectedCallingCode}).`,
      };
    }
  }

  const numberType = parsed.getType();
  if (!numberType || !ALLOWED_MOBILE_TYPES.has(numberType)) {
    return {
      ok: false,
      code: "PHONE_NOT_MOBILE",
      message: "Enter a mobile phone number. Landline, toll-free, and non-mobile numbers cannot receive verification codes.",
    };
  }

  const e164 = parsed.number;
  if (!/^\+[1-9][0-9]{7,14}$/.test(e164)) {
    return {
      ok: false,
      code: "PHONE_FORMAT_INVALID",
      message: "Enter a valid mobile number.",
    };
  }

  return {
    ok: true,
    value: {
      e164,
      country: parsed.country,
      callingCode: `+${parsed.countryCallingCode}`,
      nationalNumber: parsed.nationalNumber,
      type: numberType as "MOBILE" | "FIXED_LINE_OR_MOBILE",
    },
  };
}

/**
 * Masks an E.164 mobile number for safe display in account settings, pending
 * registration receipts, verification prompts, and audit logs.
 * Example: "+9779800000042" -> "+977 98******42"
 */
export function maskPhoneE164(phoneE164: string): string {
  const parsed = parsePhoneNumberFromString(phoneE164);
  if (parsed) {
    const national = parsed.nationalNumber;
    const prefix = `+${parsed.countryCallingCode}`;
    if (national.length >= 6) {
      const visibleHead = national.slice(0, 2);
      const visibleTail = national.slice(-2);
      const maskedMiddle = "*".repeat(Math.max(4, national.length - 4));
      return `${prefix} ${visibleHead}${maskedMiddle}${visibleTail}`;
    }
    if (national.length >= 4) {
      return `${prefix} ${"*".repeat(national.length - 2)}${national.slice(-2)}`;
    }
    return `${prefix} ****`;
  }
  const clean = phoneE164.trim();
  if (clean.length <= 6) return "******";
  return `${clean.slice(0, 4)} ${"*".repeat(Math.max(4, clean.length - 6))}${clean.slice(-2)}`;
}

/**
 * Stage 1 explicit fixture destination allowlist for local simulated OTP delivery.
 *
 * IMPORTANT: We do NOT claim that valid-looking Nepal numbers in `+977980000XXXX`
 * are necessarily unassigned on live Nepal telecom networks. This allowlist is
 * strictly for isolated local simulation with ZERO network calls or provider SDKs.
 *
 * Allowed synthetic blocks:
 * - `+9779800000000`–`+9779800009999` (repository local synthetic Nepal fixture block)
 * - `+12025550100`–`+12025550199` (official NANP fictional drama range)
 * - `+61491570000`–`+61491579999` (official Australian ACMA drama mobile range)
 * - Optional explicit E.164 overrides via `GHUMIOO_OTP_SIM_ALLOWLIST` in local test runs
 */
export function isSimulatedOtpFixtureDestination(
  phoneE164: string,
  extraAllowlistRaw?: string,
): boolean {
  const normalized = phoneE164.trim();
  if (
    /^(?:\+977980000\d{4}|\+120255501\d{2}|\+6149157\d{4})$/.test(normalized)
  ) {
    return true;
  }
  if (extraAllowlistRaw) {
    const extra = extraAllowlistRaw
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (extra.includes(normalized)) return true;
  }
  return false;
}
