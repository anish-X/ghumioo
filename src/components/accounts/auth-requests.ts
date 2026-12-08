export const accountSessionChannel = "ghumioo-account-session";

export async function postAuthentication(path: string, data: Record<string, string> = {}) {
  const response = await fetch(`/api/auth/${path}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const body = response.headers.get("content-type")?.includes("application/json")
    ? await response.json() as { code?: string; destination?: string } : undefined;
  if (response.ok && (path === "sign-in/email" || path === "sign-out") && typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(accountSessionChannel);
    channel.postMessage("changed");
    channel.close();
  }
  return { ok: response.ok, status: response.status, code: body?.code, destination: body?.destination };
}
