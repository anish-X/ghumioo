import "server-only";
import { z } from "zod";
import { foundationConfig } from "@/server/database/environment";
import { seal, unseal } from "./protected-data";
import { normalizedEmail } from "./inputs";

const lifetime = 86_400;
// Never store a full pending phone number in the registration cookie; only the masked preview.
const receipt = z.object({
  email: normalizedEmail,
  name: z.string().optional(),
  id: z.uuid().optional(),
  phoneMasked: z.string().max(32).optional(),
  next: z.string(),
  issued: z.number(),
});

export type RegistrationReceipt = z.infer<typeof receipt>;

export function registrationCookieName() {
  const config = foundationConfig();
  if (config?.demo) return "ghumioo-demo-registration";
  return config?.origin.protocol === "https:" ? "__Host-ghumioo-registration" : "ghumioo-registration";
}

export function readRegistrationReceipt(value?: string) {
  if (!value || value.length > 4096) return;
  try {
    const parsed = receipt.parse(unseal("registration", "pending", value));
    if (Date.now() < parsed.issued + lifetime * 1000) return parsed;
  } catch {
    // Missing and invalid receipts both open the public resend form.
  }
}

export function writeRegistrationReceipt(response: Headers, value?: RegistrationReceipt) {
  const data = value ? seal("registration", "pending", value) : "";
  const secure = foundationConfig()?.origin.protocol === "https:" ? "; Secure" : "";
  response.append("Set-Cookie", `${registrationCookieName()}=${data}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${value ? lifetime : 0}${secure}`);
}
