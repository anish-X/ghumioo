import { z } from "zod";

export const maxNegotiationMessagePoints = 1_000;
export const maxNegotiationMessageBytes = 4_000;

const lengthMessage = "Use at most 1,000 Unicode characters and 4,000 UTF-8 bytes.";
const privateDetailsMessage = "Keep contact details, links, payment instructions and sensitive personal information out of messages.";
const utf8 = new TextEncoder();
const localizedDigits = "०१२३४५६७८९٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹";
// Nepali conjunct forms may use either joiner between a virama and a consonant.
const devanagariJoiners = /(?<=\u094D)[\u200C\u200D](?=[\u0915-\u0939\u0958-\u095F\u0978-\u097F])/gu;

const privateDetails = [
  // Direct and commonly disguised contact details.
  /[\p{L}\p{M}\p{N}_.+%-]+\s*(?:@|\[\s*at\s*\]|\(\s*at\s*\)|\s+at\s+)\s*[\p{L}\p{M}\p{N}-]+(?:\s*(?:\.|\[\s*dot\s*\]|\(\s*dot\s*\)|\s+dot\s+)\s*[\p{L}\p{M}\p{N}-]+)+/u,
  /@(?:[\p{L}_]|\d+[\p{L}_])[\p{L}\p{M}\p{N}_.-]*/u,
  /\b(?:whatsapp|telegram|viber|wechat|discord|instagram|e[\s-]?sewa|khalti)\s+(?:username|handle|id)\s*(?:is\s*)?[:=]?\s*[\p{L}\p{N}_-]/u,
  /(?<!\d)(?:\+|00)[ .()-]*[1-9](?:[ .()-]*\d){6,14}(?!\d)/u,
  /(?<!\d)(?:9[ .()-]*[678](?:[ .()-]*\d){8}|0[ .()-]*[1-9](?:[ .()-]*\d){7})(?!\d)/u,
  /(?<!\d)(?:\(\d{3}\)|\d{3})[ .-]+\d{3}[ .-]+\d{4}(?!\d)/u,
  /(?:\b(?:phone|mobile|tel|whatsapp|viber|telegram|contact number)\b|फोन|मोबाइल|सम्पर्क नम्बर|ह्वाट्सएप)\s*(?:(?:number|no\.?|नम्बर|नं\.?)\s*)?(?:is\s*)?[:=#]?\s*\+?(?:[ .()-]*\d){4}/u,
  // URLs, including bare domains and common defanging.
  /\b(?:[a-z][a-z\d+.-]{1,20}\s*:\s*\/\/|(?:https?|hxxps?|mailto|tel|sms|whatsapp|tg|javascript)\s*:)/u,
  /(?<![\p{L}\p{M}\p{N}-])(?:[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}-]*\.)+[\p{L}\p{M}]{2,}(?![\p{L}\p{M}\p{N}-])/u,
  /(?<!\d)(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?\/[^\s]*/u,
  // Identifiers, addresses and imperative payment instructions.
  /(?:\b(?:passport|citizenship|national id|driver'?s? licen[cs]e|aadhaar|bank account|account number|iban|ifsc|upi id)\b|राहदानी|नागरिकता|खाता नम्बर)\s*(?:(?:id|number|no\.?|नम्बर|नं\.?)\s*)?(?:is\s*)?[:=#]?\s*[\p{L}-]{0,5}\d(?:[ -]?\d){3,}/u,
  /(?:\b(?:date of birth|dob)\b|जन्म\s*मिति)\s*(?:is\s*)?[:=]?\s*\d/u,
  /(?:\b(?:(?:home |street |delivery )?address|(?:full|legal) name)\b|ठेगाना)\s*(?:is\b|[:=])\s*\S/u,
  /(?:^|\b(?:at|to)\s+)\d{1,6}\s+(?:[\p{L}][\p{L}\p{M}'’-]*\s+){1,3}(?:street|road|avenue|lane|boulevard|drive|marg|tole)\b/u,
  /(?<![\d.])-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}(?!\d|\.\d)/u,
  /(?:^|[.!?\n]\s*|(?:\bplease|\byou (?:can|must|should|need to))\s+)(?:pay|send|transfer|wire|deposit)\b[^\n!?]{0,70}\b(?:via|using|to|into)\s+(?:(?:my|our|the|this|that)\s+)?(?:bank|account|wallet|qr|e[\s-]?sewa|khalti|ime\s*pay|upi|paypal|venmo)\b/u,
  /(?:^|[.!?\n]\s*|(?:\bplease|\byou (?:can|must|should|need to))\s+)(?:pay|transfer|wire)\s+(?:(?:npr|rs\.?|रु\.?)\s*\d|\d[\d,.]*\s*(?:npr|rs\.?|रु\.?)(?![\p{L}\p{M}]))/u,
  /\b(?:pay\s+now|(?:wire|transfer)\s+(?:the|your|an?)\s+(?:payment|deposit|advance|amount)|(?:scan|use)\s+(?:(?:the|this|my|our)\s+)?(?:payment\s+)?qr(?:\s+code)?\s+to\s+pay)\b|भुक्तानी\s+गर्नुहोस्?|(?:रकम|पैसा)\s+पठाउनुहोस्?/u,
];

function containsPrivateDetails(body: string) {
  // Use compatibility normalization for detection and preserve the submitted script for display.
  const probe = body.replace(devanagariJoiners, "").normalize("NFKC").toLowerCase()
    .replace(/[०-९٠-٩۰-۹]/gu, (digit) => String(localizedDigits.indexOf(digit) % 10))
    .replace(/\p{Pd}/gu, "-")
    .replace(/\s*(?:\[\s*(?:\.|dot)\s*\]|\(\s*(?:\.|dot)\s*\))\s*|。/gu, ".");
  return privateDetails.some((pattern) => pattern.test(probe));
}

function withinMessageLimit(value: string) {
  return value.length <= maxNegotiationMessagePoints * 2 &&
    [...value].length <= maxNegotiationMessagePoints && utf8.encode(value).length <= maxNegotiationMessageBytes;
}

export const negotiationMessage = z.string().transform((value, context) => {
  if (!withinMessageLimit(value)) {
    context.addIssue({ code: "custom", message: lengthMessage });
    return z.NEVER;
  }

  // Permit ordinary whitespace. Reject orphan surrogates, invisible format codes and bidi controls.
  if (/(?![\t\n\r])[\p{Cc}\p{Cs}\p{Default_Ignorable_Code_Point}\p{Cf}]/u.test(value.replace(devanagariJoiners, ""))) {
    context.addIssue({ code: "custom", message: "Use visible plain text with ordinary spaces and line breaks." });
    return z.NEVER;
  }

  const body = value.normalize("NFC").replace(/\r\n?/g, "\n").trim();
  if (!body || !withinMessageLimit(body)) {
    context.addIssue({ code: "custom", message: body ? lengthMessage : "Enter a message." });
    return z.NEVER;
  }

  if (/<\/?[a-z][^<>]*>|<![a-z-]|&(?:#[\dx][\da-f]*|[a-z][a-z\d]{1,15});|\[[^\]\n]*\]\([^)]+\)/iu.test(body)) {
    context.addIssue({ code: "custom", message: "Use plain text without markup or link formatting." });
    return z.NEVER;
  }

  if (containsPrivateDetails(body)) {
    context.addIssue({ code: "custom", message: privateDetailsMessage });
    return z.NEVER;
  }

  return body;
});
