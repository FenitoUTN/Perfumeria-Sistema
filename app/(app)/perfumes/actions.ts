"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAccount } from "@/lib/auth";
import { integer, text } from "@/lib/fields";
import type { FormResult } from "../../ui";

export async function savePerfume(
  id: string | null,
  _: FormResult,
  form: FormData,
): Promise<FormResult> {
  const { db } = await requireAccount(true);
  const price = integer(form.get("price"));
  const cost = integer(form.get("cost"));
  const size = integer(form.get("size"));
  const rawStock = text(form, "stock");
  const stock = integer(rawStock);
  if (
    price === null ||
    cost === null ||
    size === null ||
    (rawStock && stock === null)
  ) {
    return { error: "Revisa el tamaño, los montos y las existencias." };
  }
  const { data, error } = await db.rpc("save_perfume", {
    p_id: id,
    p_name: text(form, "name"),
    p_brand: text(form, "brand"),
    p_size: size,
    p_price: price,
    p_cost: cost,
    p_stock: id ? stock : (stock ?? 0),
  });
  if (error)
    return {
      error:
        error.code === "23505"
          ? "Ya existe ese perfume con la misma marca y tamaño."
          : "No se pudo guardar el perfume. Revisa los datos.",
    };
  revalidatePath("/perfumes");
  redirect(`/perfumes/${data}?guardado=1`);
}
