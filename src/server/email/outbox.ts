import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { database } from "@/server/database/connection";
import { foundationConfig } from "@/server/database/environment";
import { seal, unseal } from "@/server/auth/protected-data";
import { smtpTransport } from "./transport";
import { productionMailMode, reserveProductionMail } from "./production-mail";
import { deliverCanaryMail, emailCanaryEnabled, type EmailCanaryOutcome } from "./staging-canary";
import type { EmailCanaryPolicy } from "./staging-canary-config";

const copy = {
  verify: ["Verify your Ghumioo email", "Open this link to confirm your email address and choose your password.", "Continue registration"],
  reset: ["Reset your Ghumioo password", "Open this link to choose a new password for your account.", "Reset password"],
  email_change: ["Confirm your new Ghumioo email", "Confirm this address to use it for your Ghumioo account.", "Confirm email change"],
  email_change_requested: ["Ghumioo email change requested", "Someone with your current password requested an email change. If this was you, confirm the link sent to your new address. Otherwise, reset your password and contact support.", "Account security"],
  email_changed: ["Your Ghumioo email changed", "The sign-in email for your Ghumioo account changed. If you did not request this, contact support.", "Account security"],
  phone_change_requested: ["Ghumioo mobile number change requested", "Someone with your current password requested a mobile number change on your Ghumioo account. Your current verified mobile number remains active until the replacement number is confirmed. If this was not you, reset your password and review your account security.", "Account security"],
  phone_changed: ["Your Ghumioo mobile number changed", "The verified mobile number for your Ghumioo account was updated and your other signed-in sessions were signed out. If you did not request this, secure your account immediately.", "Account security"],
  password_changed: ["Your Ghumioo password changed", "Your password was updated and your existing sessions were signed out. If you did not request this, secure your account.", "Account security"],
  operator_authenticator_activity: ["Ghumioo administrator security activity", "An authenticator or recovery code was used to change or recover administrator access. If you did not initiate this activity, contact the platform owner promptly.", "Account security"],
  invitation: ["You’re invited to a Ghumioo organization", "Sign in with this email address and enter the invitation code from this message.", "Open organizations"],
} as const;

type Kind = keyof typeof copy;
const maxAttempts = 6;
const mailData = z.object({ to: z.email(), link: z.url(), code: z.string().optional(), queuedAt: z.number().int().optional(),
  emailChange: z.object({ account: z.string(), previous: z.email(), current: z.email() }).optional() });
type Mail = z.infer<typeof mailData>;

const escape = (text: string) => text.replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character] ?? character);

function smtpFailureStatus(error: unknown) {
  const value = error && typeof error === "object" && "responseCode" in error ? error.responseCode : undefined;
  return typeof value === "number" && Number.isInteger(value) && value >= 400 && value < 600 ? value : undefined;
}

export async function queueMail(client: PoolClient, kind: Kind, message: Mail, expiresAt: Date, source?: string) {
  const id = randomUUID();
  await client.query(
    `INSERT INTO transactional_email (id, kind, source_id, payload, expires_at, application_origin)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, kind, source ?? null, seal("mail", id, { ...message, queuedAt: Date.now() }), expiresAt, foundationConfig()!.origin.origin],
  );
}

export async function cancelMail(client: PoolClient, source: string) {
  await client.query(
    `UPDATE transactional_email SET state = 'cancelled', payload = NULL, updated_at = now()
      WHERE source_id = $1 AND state = 'queued'`, [source],
  );
}

export async function drainMail(source?: string) {
  const settings = foundationConfig();
  if (settings?.smtp && !settings.emailCanaryRequired) return drain(settings, settings.smtp, undefined, source);
}

export async function drainCanaryMail() {
  const settings = foundationConfig();
  if (!settings?.emailCanary || !await emailCanaryEnabled(settings.emailCanary.policy)) return;
  return drain(settings, settings.emailCanary.smtp, settings.emailCanary.policy);
}

async function drain(
  settings: NonNullable<ReturnType<typeof foundationConfig>>,
  smtp: URL,
  canary?: EmailCanaryPolicy,
  source?: string,
) {
  const production = settings.productionMail;
  if (production && await productionMailMode() === "closed") return { claimed: 0, closed: 0, paused: true };
  const pool = database();
  const closed = canary || source ? 0 : (await pool.query(`WITH expired AS (
    SELECT id FROM transactional_email WHERE state = 'queued'
      AND ($3::int IS NULL OR application_origin = $1)
      AND (expires_at <= now() OR (application_origin = $1 AND attempts >= $2 AND available_at <= now()))
    LIMIT $3 FOR UPDATE SKIP LOCKED
  )
  UPDATE transactional_email m SET state = 'failed', payload = NULL, updated_at = now()
    FROM expired WHERE m.id = expired.id`,
  [settings.origin.origin, maxAttempts, production ? 100 : null])).rowCount ?? 0;
  const kinds = canary ? [
    ...(canary.allowVerify ? ["verify"] : []),
    "reset",
    ...(canary.emailChange ? ["email_change", "email_change_requested", ...(canary.postChange ? ["email_changed"] : [])] : []),
  ] : production ? ["verify", "reset", "password_changed", "operator_authenticator_activity"] : null;
  const { rows } = await pool.query<{ id: string; source_id: string | null; kind: Kind; payload: string; attempts: number }>(
    `WITH ready AS (
       SELECT id FROM transactional_email
        WHERE application_origin = $1 AND state = 'queued' AND available_at <= now() AND expires_at > now() AND attempts < $2
          AND ($3::text[] IS NULL OR kind = ANY($3))
          AND ($5::uuid IS NULL OR source_id = $5)
         ORDER BY ($6::boolean AND kind = 'email_change_requested') DESC, available_at, id
         LIMIT $4 FOR UPDATE SKIP LOCKED
     )
     UPDATE transactional_email m SET attempts = m.attempts + 1, available_at = now() + interval '45 seconds'
       FROM ready WHERE ready.id = m.id RETURNING m.id, m.source_id, m.kind, m.payload, m.attempts`,
    [settings.origin.origin, maxAttempts, kinds, canary || source ? 1 : 4, source ?? null, Boolean(canary)],
  );
  const summary: { claimed: number; closed: number; canary?: {
    id: string; kind: Kind; outcome: EmailCanaryOutcome; queuedAt?: number; providerStartedAt?: number; providerFinishedAt?: number;
  } } = { claimed: rows.length, closed };
  if (!rows.length) return summary;
  const transport = smtpTransport(smtp);
  const outcomes = await Promise.allSettled(rows.map(async ({ id, source_id, kind, payload, attempts }) => {
    try {
      const { to, link, code, queuedAt, emailChange } = mailData.parse(unseal("mail", id, payload));
      if (new URL(link).origin !== settings.origin.origin) throw new Error("Invalid mail origin");
      if (production) {
        // Resend holds the idempotency key for 24 hours. Start every provider retry well inside that window.
        const reservation = queuedAt && Date.now() - queuedAt < 23 * 60 * 60_000
          ? await reserveProductionMail(production, to, id, attempts)
          : { reason: "idempotency_window" } as const;
        if (reservation.reason !== "reserved") {
          if ("retryAt" in reservation) {
            await pool.query(`UPDATE transactional_email SET attempts = attempts - 1,
              available_at = LEAST($3, expires_at), updated_at = now()
              WHERE id = $1 AND attempts = $2 AND state = 'queued'`, [id, attempts, reservation.retryAt]);
          } else {
            await pool.query(`UPDATE transactional_email SET state = 'cancelled', payload = NULL, updated_at = now()
              WHERE id = $1 AND attempts = $2 AND state = 'queued'`, [id, attempts]);
          }
          console.warn("Production email dispatch skipped.", { kind, reason: reservation.reason });
          return;
        }
      }
      const [subject, body, action] = copy[kind];
      const details = code ? `\n\nInvitation code: ${code}` : "";
      const sender = canary?.sender ?? settings.AUTH_FROM_EMAIL;
      let providerStartedAt: number | undefined;
      let providerFinishedAt: number | undefined;
      let smtpStatus: number | undefined;
      const send = async () => {
        if (canary) providerStartedAt = Date.now();
        try {
          const result = await transport.sendMail({
            from: { name: "Ghumioo", address: sender }, replyTo: canary?.replyTo,
            to, subject, textEncoding: "quoted-printable",
            headers: smtp.hostname === "smtp.resend.com" ? { "Resend-Idempotency-Key": id } : undefined,
            messageId: `<${id}@${sender.split("@")[1]}>`,
            text: `Ghumioo\n\n${body}${details}\n\n${link}\n\nIf you didn’t request this email, you can ignore it unless the message asks you to secure your account.`,
            html: `<!doctype html><html lang="en"><body style="font:16px/1.5 system-ui,sans-serif;color:#172744"><main style="max-width:560px;margin:24px auto;padding:24px"><p style="font-weight:bold">Ghumioo</p><h1 style="font-size:24px">${subject}</h1><p>${body}</p>${code ? `<p>Invitation code: <strong>${escape(code)}</strong></p>` : ""}<p><a href="${escape(link)}" style="color:#1b4a93;font-weight:bold">${action}</a></p></main></body></html>`,
          });
          if (result.accepted.length !== 1 || ((canary || production) && result.accepted[0]?.toLowerCase() !== to.toLowerCase())) {
            throw new Error("SMTP recipient acceptance was not confirmed");
          }
        } catch (error) {
          smtpStatus = smtpFailureStatus(error);
          if (canary && smtpStatus !== undefined) {
            return "rejected" as const;
          }
          throw error;
        } finally {
          if (canary) providerFinishedAt = Date.now();
        }
      };
      if (canary) {
        const outcome = await deliverCanaryMail(canary, { id, source: source_id, kind, to, link, queuedAt, emailChange }, send);
        summary.canary = { id, kind, outcome, queuedAt, providerStartedAt, providerFinishedAt };
        if (outcome === "paused" || outcome === "waiting") {
          await pool.query(`UPDATE transactional_email SET attempts = attempts - 1
            WHERE id = $1 AND attempts = $2 AND state = 'queued'`, [id, attempts]);
          return;
        }
        if (outcome !== "accepted") {
          const state = outcome === "uncertain" || outcome === "repeated" || outcome === "rejected" ? "failed" : "cancelled";
          if (outcome === "rejected" || outcome === "uncertain") {
            console.warn("Email canary provider outcome.", { id, kind, outcome, smtpStatus });
          }
          await pool.query(`UPDATE transactional_email SET state = $3, payload = NULL, updated_at = now()
            WHERE id = $1 AND attempts = $2 AND state = 'queued'`, [id, attempts, state]);
          return;
        }
      } else {
        await send();
      }
    } catch (error) {
      const smtpStatus = smtpFailureStatus(error);
      const terminal = Boolean(canary) || attempts >= maxAttempts || (smtpStatus !== undefined && smtpStatus >= 500);
      await pool.query(
        `UPDATE transactional_email SET state = CASE WHEN $3 THEN 'failed' ELSE 'queued' END,
           payload = CASE WHEN $3 THEN NULL ELSE payload END, updated_at = now(),
           available_at = now() + ($4 * interval '1 second')
         WHERE id = $1 AND attempts = $2 AND state = 'queued'`,
        [id, attempts, terminal, Math.min(15 * 2 ** (attempts - 1), 240)],
      );
      console.warn("Transactional email dispatch failed.", { id, kind, attempts, terminal, smtpStatus });
      return;
    }
    await pool.query(
      `UPDATE transactional_email SET state = 'accepted', payload = NULL, updated_at = now()
       WHERE id = $1 AND attempts = $2 AND state = 'queued'`, [id, attempts],
    );
  }));
  transport.close();
  if (outcomes.some((outcome) => outcome.status === "rejected")) {
    throw new Error("Transactional email outcome could not be saved.");
  }
  return summary;
}
