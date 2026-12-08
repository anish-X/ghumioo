import { publicSessionState } from "@/server/auth/public-session";

export async function GET(request: Request) {
  const signedIn = await publicSessionState(request.headers);
  return Response.json({ signedIn }, { headers: { "Cache-Control": "private, no-store" } });
}
