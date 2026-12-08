import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { closeNegotiation, markNegotiationRead, readNegotiation, sendNegotiationMessage, startNegotiation } from "@/server/negotiations/conversations";
import { negotiationEnabled } from "@/server/negotiations/policy";
import { startFoundation } from "../support/foundation";

let app: Awaited<ReturnType<typeof startFoundation>>;
beforeAll(async () => {
  app = await startFoundation(3198, true, true, false, true, true);
  for (const [key, value] of Object.entries(app.env)) if (value) vi.stubEnv(key, value);
  vi.stubEnv("GHUMIOO_NEGOTIATION_ENABLED", "true");
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});

test("the retired bilateral service fails closed with a verified fixture session and the old flag", async () => {
  const { session } = await app.provision();
  session.set("Origin", app.baseURL);
  const conversationId = randomUUID();
  const command = { conversationId, commandId: randomUUID(), body: "Private fixture message" };
  expect(negotiationEnabled()).toBe(false);
  for (const result of [
    startNegotiation(session, command), sendNegotiationMessage(session, command),
    closeNegotiation(session, command), readNegotiation(session, conversationId),
    markNegotiationRead(session, command),
  ]) await expect(result).rejects.toMatchObject({ code: "missing" });
});

test("the runtime role cannot read or change retired transcripts or cursor state", async () => {
  for (const sql of [
    "SELECT id FROM negotiation_conversation",
    "SELECT body FROM negotiation_entry",
    "SELECT sequence FROM negotiation_read_cursor",
    "INSERT INTO negotiation_entry (body) VALUES ('fixture')",
    "UPDATE negotiation_conversation SET last_sequence = 0",
    "UPDATE negotiation_read_cursor SET sequence = 0",
  ]) await expect(app.app.query(sql)).rejects.toMatchObject({ code: "42501" });
});
