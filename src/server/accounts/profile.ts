import "server-only";
import { z } from "zod";
import { FoundationError, currentOperator, hasPlatformAccess, withActor } from "@/server/auth/authorization";
import { readContactVerificationState } from "@/server/auth/contact-authorization";
import { operatorEnvironment } from "@/server/auth/operator-environment";
import { quotationStaff } from "@/server/quotations/oversight";

export const displayNameSchema = z.string().trim().min(1).max(100);

export function readProfile(headers: Headers) {
  return withActor(headers, async (client, actor) => {
    const { rows: [profile] } = await client.query<{ display_name: string }>(
      "SELECT display_name FROM customer_profile WHERE user_id = $1",
      [actor.id],
    );
    const operator = await currentOperator(client, actor);
    const platformAdmin = await hasPlatformAccess(client, actor);
    const webauthnMode = operatorEnvironment()?.mode === "webauthn";
    const contact = await readContactVerificationState(client, actor.id, "none");
    return {
      email: actor.email,
      displayName: profile?.display_name ?? actor.name,
      platformAdmin,
      operatorMfaRequired: Boolean(operator?.mode === "webauthn" && !platformAdmin),
      operatorWebAuthn: operator?.mode === "webauthn",
      quotationStaff: (!webauthnMode || platformAdmin) && Boolean(await quotationStaff(client, actor.id)),
      contact,
    };
  });
}

export function updateProfile(headers: Headers, input: unknown) {
  return withActor(headers, async (client, actor) => {
    const fields = z.strictObject({ displayName: displayNameSchema }).safeParse(input);
    if (!fields.success) throw new FoundationError("invalid", "Enter a display name between 1 and 100 characters.");
    await client.query(
      `INSERT INTO customer_profile (user_id, display_name) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name, updated_at = now()`,
      [actor.id, fields.data.displayName],
    );
  });
}
