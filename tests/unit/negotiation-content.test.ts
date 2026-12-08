import { describe, expect, it } from "vitest";
import { maxNegotiationMessageBytes, maxNegotiationMessagePoints, negotiationMessage } from "@/features/negotiations/content";

describe("negotiation message validation", () => {
  it("canonicalizes display text without changing language or internal spacing", () => {
    expect(negotiationMessage.parse("  Cafe\u0301  availability?\r\nकोठा उपलब्ध छ?\rधन्यवाद।  "))
      .toBe("Café  availability?\nकोठा उपलब्ध छ?\nधन्यवाद।");
  });

  it.each([
    "Can we stay from 2026-12-12 to 2026-12-14? Please confirm check-in at 14:30.",
    "Would NPR 98,000.00 for 2 rooms cover breakfast and taxes?",
    "Is there a deposit policy? Can I pay via eSewa at check-in?",
    "Do I need my passport for check-in? We are staying near Lakeside Road.",
    "८ डिसेम्बरदेखि १२ डिसेम्बरसम्म दुई कोठा उपलब्ध छन्? मूल्य रु ४५,००० हो?",
    "०१-०१-२०८३ मा भेटौँ। समय ०८:३० ठीक छ।",
    "The group has 3 adults & 2 children, with 4 < 6 pieces of luggage.",
    "कोठामा र्\u200Dयाक उपलब्ध छ?",
    "कोठामा र्\u200Cयाक उपलब्ध छ?",
    "Can we pay NPR 500 at check-in?",
  ])("preserves ordinary negotiation text %#", (message) => {
    expect(negotiationMessage.parse(message)).toBe(message);
  });

  it("counts Unicode code points and encoded bytes instead of UTF-16 code units", () => {
    const ascii = "a".repeat(maxNegotiationMessagePoints);
    const astral = "😀".repeat(maxNegotiationMessagePoints);
    expect(new TextEncoder().encode(astral).length).toBe(maxNegotiationMessageBytes);
    expect(negotiationMessage.parse(ascii)).toBe(ascii);
    expect(negotiationMessage.parse(astral)).toBe(astral);
    expect(negotiationMessage.safeParse(astral + "a").success).toBe(false);
    expect(negotiationMessage.safeParse(ascii + "a").success).toBe(false);
  });

  it("bounds input before trimming, newline normalization and Unicode composition", () => {
    expect(negotiationMessage.safeParse(" ".repeat(maxNegotiationMessagePoints) + "a").success).toBe(false);
    expect(negotiationMessage.safeParse("e\u0301".repeat(501)).success).toBe(false);
    expect(negotiationMessage.safeParse("a" + "\r\n".repeat(500)).success).toBe(false);
    expect(negotiationMessage.safeParse("\r\n\t  ").success).toBe(false);
  });

  it.each([
    "guest\u0000name",
    "guest\u001Bname",
    "guest\u200Bname",
    "guest\u200Dname",
    "guest\u200Cname",
    "र्\u200Da",
    "a\u200Cय",
    "guest\u034Fname",
    "guest\u202Ename",
    "guest\u2066name",
    "guest\uD800name",
    "guest\uDC00name",
    "<b>Room availability</b>",
    "[Contact](supplier)",
    "guest&#64;example.test",
  ])("rejects unsafe plain-text input %#", (message) => {
    expect(negotiationMessage.safeParse(message).success).toBe(false);
  });

  it.each([
    "Please email booking@example.test.",
    "Reach me at booking (at) example [dot] test.",
    "Message @mockguest for details.",
    "Reach me at ｇｕｅｓｔ＠ｅｘａｍｐｌｅ．ｔｅｓｔ.",
    "Call +977 980 000 0000.",
    "Call (202) 555-0100.",
    "मेरो मोबाइल ९८० ००० ०००० हो।",
    "०१-५०००००० मा कुरा गरौँ।",
    "Here is ९८००००००००.",
    "Use https://example.test/rates.",
    "Visit example[.]test/rooms.",
    "Visit example [dot] test/rooms.",
    "My Telegram username is mockguest.",
    "Link: 192.0.2.7/rooms",
    "Use WhatsApp: +९७७ ९८००००००००",
    "Please pay via eSewa.",
    "Please transfer NPR 500 to me.",
    "Pay NPR 500 now.",
    "सम्\u200Dपर्क नम्बर: १२३४५।",
    "You must send the advance to my wallet.",
    "Scan this QR code to pay.",
    "कृपया भुक्तानी गर्नुहोस्।",
    "My passport number is AB1234567.",
    "नागरिकता नम्बर: १२३४५६।",
    "Date of birth: 2000-01-01",
    "Home address: 14 Example Road.",
    "Meet at 14 Example Road.",
    "Use the pickup point 27.7172, 85.3240.",
  ])("rejects apparent private details or off-platform instructions %#", (message) => {
    const result = negotiationMessage.safeParse(message);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).not.toContain(message);
  });
});
