"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAccount } from "@/lib/auth";
import { dbMessage, integer, text } from "@/lib/fields";
import type { FormResult } from "../../ui";

export async function recordSale(
  request: string,
  imported: boolean,
  _: FormResult,
  form: FormData,
): Promise<FormResult> {
  const { db } = await requireAccount(imported);
  const quantities = form.getAll("quantity");
  const prices = form.getAll("unit_price");
  const items = form.getAll("perfume").map((perfume, index) => ({
    perfume_id: perfume,
    quantity: integer(quantities[index]),
    unit_price: imported ? integer(prices[index]) : null,
  }));
  if (
    !items.length ||
    items.some(
      (item) =>
        !item.perfume_id || !item.quantity || (imported && !item.unit_price),
    )
  ) {
    return { error: "Selecciona los perfumes e indica sus cantidades." };
  }
  const deposit = integer(form.get("deposit"));
  const installment = integer(form.get("installment"));
  const opening = imported ? integer(form.get("opening")) : 0;
  if (deposit === null || !installment || opening === null)
    return {
      error: "Revisa la prima, el monto de la cuota y los abonos anteriores.",
    };
  const { data, error } = await db.rpc("record_sale", {
    p_customer: text(form, "customer"),
    p_sold_on: text(form, "sold_on"),
    p_first_due: text(form, "first_due"),
    p_cadence: text(form, "cadence"),
    p_installment: installment,
    p_deposit: deposit,
    p_items: items,
    p_request: request,
    p_imported: imported,
    p_opening: opening,
    p_cutoff: imported ? text(form, "cutoff") : null,
  });
  if (error || !data)
    return {
      error: error
        ? dbMessage(error, "No se pudo emitir la tarjeta. Revisa los datos.")
        : "No se pudo emitir la tarjeta.",
    };
  for (const path of ["/", "/clientes", "/perfumes", "/ventas"])
    revalidatePath(path);
  redirect(`/ventas/${data}?creada=1`);
}
