import { z } from "zod";
import type { NotificationChannel, NotificationTemplateKey } from "./contract";

const uuidSchema = z.uuid();

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);

export function buildAuthenticatedOpportunityUrl(
  appOrigin: URL,
  organizationId: string,
  opportunityId: string,
): string {
  if (!["http:", "https:"].includes(appOrigin.protocol)) {
    throw new Error("Invalid application origin protocol for notification link.");
  }
  if (appOrigin.protocol === "http:" && !loopbackHosts.has(appOrigin.hostname)) {
    throw new Error("Non-loopback notification links must use HTTPS.");
  }
  if (appOrigin.username || appOrigin.password || appOrigin.search || appOrigin.hash) {
    throw new Error("Application origin must not include credentials, query, or hash.");
  }
  const safeOrg = uuidSchema.parse(organizationId);
  const safeOpp = uuidSchema.parse(opportunityId);
  const url = new URL(`/supplier/${safeOrg}/requests/customer/${safeOpp}`, appOrigin.origin);
  if (url.origin !== appOrigin.origin) {
    throw new Error("Notification link origin mismatch.");
  }
  return url.href;
}

const templateCopy: Readonly<
  Record<
    NotificationTemplateKey,
    {
      emailSubject: string;
      headline: string;
      body: string;
      smsBody: string;
      actionLabel: string;
    }
  >
> = {
  "supplier-opportunity-v1": {
    emailSubject: "New travel bidding opportunity on Ghumioo",
    headline: "You have a new travel bidding opportunity.",
    body: "Sign in to your supplier portal to review the requirements and submit your quotation.",
    smsBody:
      "Ghumioo: You have a new travel bidding opportunity. Sign in to your supplier portal to review and submit your quotation.",
    actionLabel: "Sign in to supplier portal",
  },
  "supplier-package-opportunity-v1": {
    emailSubject: "New travel package bidding opportunity on Ghumioo",
    headline: "You have a new complete travel package bidding opportunity.",
    body: "Sign in to your supplier portal to review the package requirements and submit your quotation.",
    smsBody:
      "Ghumioo: You have a new travel package bidding opportunity. Sign in to your supplier portal to review and submit your quotation.",
    actionLabel: "Sign in to supplier portal",
  },
};

export type RenderedEmailNotification = {
  channel: "email";
  templateKey: NotificationTemplateKey;
  subject: string;
  text: string;
  html: string;
  portalUrl: string;
};

export type RenderedSmsNotification = {
  channel: "sms";
  templateKey: NotificationTemplateKey;
  text: string;
  portalUrl: string;
};

export type RenderedNotificationContent = RenderedEmailNotification | RenderedSmsNotification;

/**
 * Renders strictly controlled, privacy-preserving supplier notification content.
 * Accepts ONLY validated template key, origin, organization UUID and opportunity UUID —
 * never customer names, phone numbers, emails, addresses, notes, budgets, tokens or other suppliers.
 */
export function renderSupplierNotificationContent(input: {
  channel: NotificationChannel;
  templateKey: NotificationTemplateKey;
  appOrigin: URL;
  organizationId: string;
  opportunityId: string;
}): RenderedNotificationContent {
  const copy = templateCopy[input.templateKey];
  const portalUrl = buildAuthenticatedOpportunityUrl(
    input.appOrigin,
    input.organizationId,
    input.opportunityId,
  );

  if (input.channel === "sms") {
    return {
      channel: "sms",
      templateKey: input.templateKey,
      text: `${copy.smsBody} ${portalUrl}`,
      portalUrl,
    };
  }

  const text = [
    "Ghumioo",
    "",
    copy.headline,
    copy.body,
    "",
    portalUrl,
  ].join("\n");

  const html = [
    "<!doctype html>",
    '<html lang="en">',
    '<body style="font:16px/1.5 system-ui,sans-serif;color:#172744;background:#ffffff">',
    '<main style="max-width:560px;margin:24px auto;padding:24px">',
    '<p style="font-weight:bold;margin:0 0 12px">Ghumioo</p>',
    `<h1 style="font-size:20px;margin:0 0 12px">${escapeHtml(copy.headline)}</h1>`,
    `<p style="margin:0 0 16px">${escapeHtml(copy.body)}</p>`,
    `<p style="margin:0"><a href="${escapeHtml(portalUrl)}" style="color:#1b4a93;font-weight:bold">${escapeHtml(copy.actionLabel)}</a></p>`,
    "</main>",
    "</body>",
    "</html>",
  ].join("");

  return {
    channel: "email",
    templateKey: input.templateKey,
    subject: copy.emailSubject,
    text,
    html,
    portalUrl,
  };
}

const forbiddenTokenPattern =
  /(?:bearer\s+[a-z0-9._-]+|session[_-]?token|auth[_-]?token|password|secret|apikey|api[_-]?key|set-cookie)/i;

/**
 * Defense-in-depth assertion verifying that rendered notification payloads contain
 * no authentication tokens, query parameters, or caller-supplied sensitive strings.
 */
export function assertPrivacySafeNotificationContent(
  content: RenderedNotificationContent,
  forbiddenFragments: readonly string[] = [],
): void {
  const combined =
    content.channel === "email"
      ? `${content.subject}\n${content.text}\n${content.html}`
      : content.text;

  if (forbiddenTokenPattern.test(combined)) {
    throw new Error("Notification content violated privacy/token safety check.");
  }
  const parsedUrl = new URL(content.portalUrl);
  if (parsedUrl.search || parsedUrl.hash) {
    throw new Error("Notification portal link must not carry query parameters or fragments.");
  }
  const lower = combined.toLowerCase();
  for (const fragment of forbiddenFragments) {
    const trimmed = fragment.trim().toLowerCase();
    if (trimmed.length >= 3 && lower.includes(trimmed)) {
      throw new Error("Notification content leaked a protected fragment.");
    }
  }
}
