export const accountSessionChannel = "ghumioo-account-session";

export type AuthPostResponse = {
  ok: boolean;
  status: number;
  code?: string;
  destination?: string;
  message?: string;
  phoneMasked?: string;
  maskedPhone?: string;
  phoneCountry?: string;
  challengeId?: string;
  purpose?: string;
  expiresAt?: string;
  resendAvailableAt?: string;
  retryAfterSeconds?: number;
  attemptsRemaining?: number;
  maxAttempts?: number;
  verifiedAt?: string;
};

export async function postAuthentication(
  path: string,
  data: Record<string, string | undefined> = {},
): Promise<AuthPostResponse> {
  const response = await fetch(`/api/auth/${path}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const body = response.headers.get("content-type")?.includes("application/json")
    ? (await response.json()) as Omit<AuthPostResponse, "ok" | "status">
    : undefined;
  if (response.ok && (path === "sign-in/email" || path === "sign-out") && typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(accountSessionChannel);
    channel.postMessage("changed");
    channel.close();
  }
  return { ok: response.ok, status: response.status, ...body };
}

export async function postOperatorCommand(payload: Record<string, unknown>) {
  const response = await fetch("/api/auth/operator", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = response.headers.get("content-type")?.includes("application/json")
    ? (await response.json()) as Record<string, unknown>
    : undefined;
  return { ok: response.ok, status: response.status, body };
}
