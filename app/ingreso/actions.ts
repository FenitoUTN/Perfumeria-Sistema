"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { configured, readSession, saveSession, supabase } from "@/lib/supabase";
import type { FormResult } from "../ui";

export async function signIn(
  _: FormResult,
  data: FormData,
): Promise<FormResult> {
  if (!configured())
    return { error: "Falta configurar la conexión con Supabase." };
  const db = supabase();
  const {
    data: { session, user },
    error,
  } = await db.auth.signInWithPassword({
    email: String(data.get("email") ?? "").trim(),
    password: String(data.get("password") ?? ""),
  });
  if (error || !session || !user) {
    return {
      error:
        error?.status === 429
          ? "Demasiados intentos. Intenta en unos minutos."
          : "No se pudo ingresar. Revisa el correo y la contraseña.",
    };
  }
  const { data: profile } = await supabase(session.access_token)
    .from("profiles")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile) return { error: "Esta cuenta aún no tiene un rol asignado." };
  saveSession(await cookies(), session);
  redirect("/");
}

export async function signOut() {
  const jar = await cookies();
  const session = readSession(jar);
  if (session && configured())
    await supabase(session.a).auth.admin.signOut(session.a, "local");
  saveSession(jar, null);
  redirect("/ingreso");
}
