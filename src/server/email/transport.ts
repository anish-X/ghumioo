import nodemailer from "nodemailer";

export function smtpTransport(smtp: URL) {
  return nodemailer.createTransport({
    host: smtp.hostname.replace(/^\[|\]$/g, ""),
    port: Number(smtp.port || (smtp.protocol === "smtps:" ? 465 : 25)),
    secure: smtp.protocol === "smtps:",
    ignoreTLS: smtp.protocol === "smtp:",
    auth: smtp.username ? {
      user: decodeURIComponent(smtp.username),
      pass: decodeURIComponent(smtp.password),
    } : undefined,
    connectionTimeout: 3_000,
    greetingTimeout: 3_000,
    socketTimeout: 5_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}
