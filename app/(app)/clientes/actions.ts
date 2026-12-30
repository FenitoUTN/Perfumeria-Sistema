"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccount } from "@/lib/auth";
import type { FormResult } from "../../ui";

export async function saveCustomer(
  id: string | null,
  _: FormResult,
  form: FormData,
): Promise<FormResult> {
  const { db } = await requireAccount(true);
  const value = {
    name: String(form.get("name") ?? "").trim(),
    cedula: String(form.get("cedula") ?? "").trim(),
    phone: String(form.get("phone") ?? "").trim(),
    address: String(form.get("address") ?? "").trim(),
    zone_id: String(form.get("zone") ?? ""),
  };
  const query = id
    ? db.from("customers").update(value).eq("id", id)
    : db.from("customers").insert(value);
  const { data, error } = await query.select("id").single();
  if (error || !data)
    return {
      error:
        error?.code === "23505"
          ? "Ya hay un cliente con esa cédula."
          : "No se pudo guardar. Revisa los datos y la zona.",
    };
  revalidatePath("/clientes");
  redirect(`/clientes/${data.id}`);
}

export async function createZone(
  _: FormResult,
  form: FormData,
): Promise<FormResult> {
  const { db } = await requireAccount(true);
  const { error } = await db
    .from("zones")
    .insert({ name: String(form.get("name") ?? "").trim() });
  if (error)
    return {
      error:
        error.code === "23505"
          ? "Esa zona ya existe."
          : "No se pudo guardar la zona.",
    };
  revalidatePath("/clientes", "layout");
  redirect("/clientes?zona=creada");
}
