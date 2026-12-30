import { NextResponse, type NextRequest } from "next/server";
import {
  configured,
  readSession,
  saveSession,
  sessionCookie,
  supabase,
} from "@/lib/supabase";

export async function proxy(request: NextRequest) {
  const session = readSession(request.cookies);
  if (!configured() || !session || session.e > Date.now() / 1000 + 45)
    return NextResponse.next();

  const { data, error } = await supabase().auth.refreshSession({
    refresh_token: session.r,
  });
  if (error && (!error.status || error.status >= 500 || error.status === 429))
    return NextResponse.next();

  const responseCookies = NextResponse.next().cookies;
  const value = saveSession(responseCookies, data.session);
  if (value) request.cookies.set(sessionCookie, value);
  else request.cookies.delete(sessionCookie);
  const response = NextResponse.next({ request: { headers: request.headers } });
  for (const cookie of responseCookies.getAll()) response.cookies.set(cookie);
  return response;
}

export const config = { matcher: ["/((?!_next/|favicon.ico|fonts/).*)"] };
