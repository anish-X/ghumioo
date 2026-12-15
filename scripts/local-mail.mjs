import "./register-ts-alias.mjs";
import { createServer } from "node:http";
import { SMTPServer } from "smtp-server";

const { localDemo } = await import("../src/server/database/environment-config.ts");
if (process.env.NODE_ENV === "production") throw new Error("The local mailbox is development-only.");
const mode = process.argv[2];
const demo = mode === "--demo";
const walkthrough = mode === "--walkthrough";
const inboxUrl = new URL(demo ? localDemo.inbox : walkthrough ? "http://127.0.0.1:8027/" : "http://127.0.0.1:8025/");
const smtpPort = demo ? Number(new URL(localDemo.smtp).port) : walkthrough ? 1027 : 1025;
const title = demo ? "Ghumioo demo mailbox" : walkthrough ? "Ghumioo walkthrough mailbox" : "Ghumioo local mailbox";

const messages = [];
const escape = (text) => text.replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);

const smtp = new SMTPServer({
  disabledCommands: ["AUTH", "STARTTLS"],
  size: 64 * 1024,
  onData(stream, session, callback) {
    stream.setEncoding("utf8");
    let content = "";
    stream.on("data", (chunk) => {
      if (content.length < 64 * 1024) content += chunk;
    });
    stream.on("end", () => {
      if (!stream.sizeExceeded) {
        const [headers] = content.split(/\r?\n\r?\n/, 1);
        const boundary = /boundary="([^"]+)"/i.exec(headers)?.[1];
        const plain = boundary
          ? content.split(`--${boundary}`).find((part) => /^\s*Content-Type: text\/plain\b/i.test(part))
          : content;
        const [plainHeaders, ...parts] = (plain ?? "").split(/\r?\n\r?\n/);
        const raw = parts.join("\n\n");
        const body = /^Content-Transfer-Encoding: quoted-printable\s*$/im.test(plainHeaders)
          ? Buffer.from(raw.replace(/=\r?\n/g, "").replace(/=([\dA-F]{2})/gi, (_, hex) =>
            String.fromCharCode(parseInt(hex, 16))), "latin1").toString("utf8")
          : /^Content-Transfer-Encoding: base64\s*$/im.test(plainHeaders) ? Buffer.from(raw, "base64").toString("utf8") : raw;
        const id = /^Message-ID:\s*(.+)$/im.exec(headers)?.[1]?.trim();
        if (!id || !messages.some((message) => message.id === id)) {
          const subject = /^Subject:\s*(.+)$/im.exec(headers)?.[1]?.trim() || "Ghumioo email";
          messages.unshift({ id, subject, to: session.envelope.rcptTo.map(({ address }) => address).join(", "), body });
        }
        messages.length = Math.min(messages.length, 50);
      }
      callback(stream.sizeExceeded ? new Error("Message exceeds the local mailbox limit.") : undefined);
    });
    stream.on("error", callback);
  },
});

createServer((request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  if (request.method !== "GET" || request.url !== "/" || request.headers.host !== inboxUrl.host) {
    response.writeHead(404).end();
    return;
  }
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  const inbox = messages.map(({ subject, to, body }) => {
    const entry = body.split(/(https?:\/\/[^\s]+)/).map((part) => {
      if (!part.startsWith("http://") && !part.startsWith("https://")) return escape(part);
      const url = URL.canParse(part) ? new URL(part) : null;
      return url && (demo ? url.origin === localDemo.origin : ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
        ? `<a href="${escape(part)}">${escape(part)}</a>` : escape(part);
    }).join("");
    return `<article><h2>${escape(subject)}</h2><p>To ${escape(to)}</p><pre>${entry}</pre></article>`;
  }).join("");
  response.end(`<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title><h1>${title}</h1><p>Refresh for new mail. Messages are held in memory.</p>${inbox || "<p>No messages yet.</p>"}</html>`);
}).listen(Number(inboxUrl.port), "127.0.0.1");

smtp.listen(smtpPort, "127.0.0.1", () => console.log(`Local SMTP ready. Open ${inboxUrl.href}`));
