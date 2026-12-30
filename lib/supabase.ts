import { createClient, type Session } from "@supabase/supabase-js";
import type {
  RequestCookies,
  ResponseCookies,
} from "next/dist/compiled/@edge-runtime/cookies";

export const sessionCookie = "perfumeria-session";
const cookieBase = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  secure: process.env.NODE_ENV === "production",
};
type CookieReader = Pick<RequestCookies, "get">;
type CookieWriter = Pick<ResponseCookies, "set">;

export function configured() {
  return Boolean(
    process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY,
  );
}

export function supabase(accessToken?: string) {
  return createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
      ...(accessToken
        ? { global: { headers: { Authorization: `Bearer ${accessToken}` } } }
        : {}),
    },
  );
}

export function readSession(jar: CookieReader) {
  try {
    const session = JSON.parse(jar.get(sessionCookie)?.value ?? "null");
    if (
      typeof session?.a === "string" &&
      typeof session?.r === "string" &&
      typeof session?.e === "number"
    ) {
      return session as { a: string; r: string; e: number };
    }
  } catch {
    return null;
  }
  return null;
}

export function saveSession(jar: CookieWriter, session: Session | null) {
  const value = session
    ? JSON.stringify({
        a: session.access_token,
        r: session.refresh_token,
        e: session.expires_at,
      })
    : "";
  jar.set(sessionCookie, value, {
    ...cookieBase,
    maxAge: session ? 60 * 60 * 24 * 7 : 0,
  });
  return value;
}
