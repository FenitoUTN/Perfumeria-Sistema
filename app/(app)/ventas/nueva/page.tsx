import Link from "next/link";
import { randomUUID } from "node:crypto";
import { requireAccount } from "@/lib/auth";
import { today } from "@/lib/format";
import { SaleForm } from "./sale-form";
import { recordSale } from "../actions";
import type { Perfume } from "../../perfumes/perfume-form";

type Person = { id: string; name: string; cedula: string };

export default async function NewSale({
  searchParams,
}: {
  searchParams: Promise<{ cliente?: string; importar?: string; q?: string }>;
}) {
  const params = await searchParams;
  const imported = params.importar === "1";
  const { db } = await requireAccount(imported);
  const selected = typeof params.cliente === "string" ? params.cliente : "";
  const q = typeof params.q === "string" ? params.q.slice(0, 120) : "";
  let perfumes = db
    .from("perfumes")
    .select("*")
    .order("name")
    .order("id")
    .limit(1000);
  if (!imported) perfumes = perfumes.gt("stock", 0);
  const [products, people] = await Promise.all([
    perfumes.returns<Perfume[]>(),
    selected
      ? db
          .from("customers")
          .select("id,name,cedula")
          .eq("id", selected)
          .returns<Person[]>()
      : db.rpc("search_customers", { term: q, page_offset: 0 }),
  ]);
  const customers = (people.data ?? []) as Person[];
  return (
    <>
      <Link className="back" href="/ventas">
        ‹ Ventas
      </Link>
      <h1>{imported ? "Importar tarjeta de papel" : "Nueva venta"}</h1>
      {imported && (
        <p className="intro">
          Usa el total original, la prima y la suma de los abonos a la fecha de
          corte. La importación no descuenta existencias.
        </p>
      )}
      {!selected && (
        <form className="search">
          {imported && <input type="hidden" name="importar" value="1" />}
          <label className="field">
            Buscar cliente
            <input
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Nombre, cédula o teléfono"
            />
          </label>
          <button className="button secondary">Buscar</button>
        </form>
      )}
      {products.error || people.error ? (
        <p className="error" role="alert">
          No se pudo cargar la información de la venta.
        </p>
      ) : !customers.length || !products.data?.length ? (
        <p className="empty">
          {!customers.length
            ? "No encontramos clientes disponibles."
            : "No hay perfumes disponibles para esta operación."}
        </p>
      ) : (
        <SaleForm
          action={recordSale.bind(null, randomUUID(), imported)}
          products={products.data}
          customers={customers}
          customer={selected || undefined}
          today={today()}
          imported={imported}
        />
      )}
    </>
  );
}
