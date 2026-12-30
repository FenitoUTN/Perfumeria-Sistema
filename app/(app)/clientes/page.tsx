import Link from "next/link";
import { requireAccount } from "@/lib/auth";
import { Field, Form, Submit } from "../../ui";
import { CustomerForm, type Customer, type Zone } from "./customer-form";
import { createZone } from "./actions";

export default async function Customers({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; pagina?: string; zona?: string }>;
}) {
  const { db, profile } = await requireAccount();
  const { q, pagina, zona } = await searchParams;
  const term = typeof q === "string" ? q.slice(0, 120) : "";
  const page = Math.max(
    1,
    Math.min(100000, Number.parseInt(pagina ?? "1", 10) || 1),
  );
  const [result, zonesResult] = await Promise.all([
    db.rpc("search_customers", { term, page_offset: (page - 1) * 25 }),
    db.from("zones").select("id,name").order("name").returns<Zone[]>(),
  ]);
  const zones = zonesResult.data ?? [];
  const rows = (result.data ?? []) as Customer[];
  const url = (p: number) =>
    `/clientes?${new URLSearchParams({ q: term, pagina: String(p) })}`;

  return (
    <>
      <h1>Clientes</h1>
      {zona === "creada" && <p role="status">Zona creada.</p>}
      <form className="search" action="/clientes">
        <label className="field">
          Buscar cliente
          <input
            type="search"
            name="q"
            maxLength={120}
            defaultValue={term}
            placeholder="Nombre, cédula o teléfono"
          />
        </label>
        <button className="button">Buscar</button>
      </form>
      {profile.role === "admin" && (
        <div className="disclosures">
          {zones.length > 0 && (
            <details>
              <summary>Nuevo cliente</summary>
              <CustomerForm zones={zones} />
            </details>
          )}
          <details>
            <summary>Nueva zona</summary>
            <Form action={createZone}>
              <Field label="Nombre de la zona" name="name" maxLength={80} />
              <Submit>Guardar zona</Submit>
            </Form>
          </details>
        </div>
      )}
      {result.error || zonesResult.error ? (
        <p className="error" role="alert">
          No se pudo cargar la lista.
        </p>
      ) : rows.length ? (
        <ul className="ledger-list">
          {rows.slice(0, 25).map((row) => (
            <li key={row.id}>
              <Link href={`/clientes/${row.id}`} className="ledger-row">
                <span>
                  <strong>{row.name}</strong>
                  <small>
                    {row.cedula} · {row.phone}
                  </small>
                </span>
                <span className="muted">
                  {zones.find((zone) => zone.id === row.zone_id)?.name}{" "}
                  <span aria-hidden="true">›</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">
          {term
            ? "No encontramos clientes con esa búsqueda."
            : "Aún no hay clientes en esta lista."}
        </p>
      )}
      {(page > 1 || rows.length > 25) && (
        <div className="pager">
          {page > 1 && <Link href={url(page - 1)}>Anterior</Link>}
          {rows.length > 25 && <Link href={url(page + 1)}>Siguiente</Link>}
        </div>
      )}
    </>
  );
}
