import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { configured, readSession, supabase } from "./supabase";

export type Profile = { id: string; name: string; role: "admin" | "collector" };

export async function account() {
  if (!configured()) return null;
  const session = readSession(await cookies());
  if (!session) return null;
  const db = supabase(session.a);
  const {
    data: { user },
  } = await db.auth.getUser(session.a);
  if (!user) return null;
  const { data: profile } = await db
    .from("profiles")
    .select("id,name,role")
    .eq("id", user.id)
    .maybeSingle<Profile>();
  return profile ? { db, profile } : null;
}

export async function requireAccount(admin = false) {
  const current = await account();
  if (!current) redirect("/ingreso");
  if (admin && current.profile.role !== "admin") redirect("/");
  return current;
}
