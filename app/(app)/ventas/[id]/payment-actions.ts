"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAccount } from "@/lib/auth";
import { dbMessage, integer, text } from "@/lib/fields";
import type { FormResult } from "../../../ui";

export async function pay(
  sale: string,
  request: string,
  _: FormResult,
  form: FormData,
): Promise<FormResult> {
  const { db } = await requireAccount();
  const amount = integer(form.get("amount"));
  if (!amount) return { error: "Indica un abono mayor a cero." };
  const { data, error } = await db.rpc("record_payment", {
    p_sale: sale,
    p_amount: amount,
    p_paid_on: text(form, "date"),
    p_request: request,
  });
  if (error || !data)
    return {
      error: error
        ? dbMessage(error, "No se pudo registrar el abono.")
        : "No se pudo registrar el abono.",
    };
  for (const path of ["/", "/ruta", "/ventas", "/clientes", "/reportes"])
    revalidatePath(path);
  redirect(`/ventas/${sale}?abono=${data}`);
}

export async function annul(
  sale: string,
  payment: string,
  _: FormResult,
  form: FormData,
): Promise<FormResult> {
  const { db } = await requireAccount(true);
  if (!form.has("confirmed"))
    return { error: "Confirma que quieres anular este abono." };
  const { error } = await db.rpc("void_payment", {
    p_sale: sale,
    p_payment: payment,
    p_reason: text(form, "reason"),
  });
  if (error) return { error: dbMessage(error, "No se pudo anular el abono.") };
  for (const path of ["/", "/ruta", "/ventas", "/clientes", "/reportes"])
    revalidatePath(path);
  redirect(`/ventas/${sale}?anulado=1`);
}
