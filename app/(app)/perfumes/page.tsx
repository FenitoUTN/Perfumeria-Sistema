import Link from "next/link";
import { requireAccount } from "@/lib/auth";
import { money } from "@/lib/format";
import { PerfumeForm, type Perfume } from "./perfume-form";

export default async function Perfumes({
  searchParams,
}: {
  searchParams: Promise<{ pagina?: string }>;
}) {
  const { db, profile } = await requireAccount();
  const { pagina } = await searchParams;
  const page = Math.max(
    1,
    Math.min(100000, Number.parseInt(pagina ?? "1", 10) || 1),
  );
  const start = (page - 1) * 25;
  const { data, error } = await db
    .from("perfumes")
    .select("*")
    .order("name")
    .order("id")
    .range(start, start + 25)
    .returns<Perfume[]>();
  return (
    <>
      <h1>Perfumes</h1>
      {profile.role === "admin" && (
        <details className="disclosures">
          <summary>Nuevo perfume</summary>
          <PerfumeForm />
        </details>
      )}
      {error ? (
        <p className="error" role="alert">
          No se pudo cargar el inventario.
        </p>
      ) : data?.length ? (
        <ul className="ledger-list">
          {data.slice(0, 25).map((perfume) => (
            <li key={perfume.id}>
              <Link className="ledger-row" href={`/perfumes/${perfume.id}`}>
                <span>
                  <strong>{perfume.name}</strong>
                  <small>
                    {perfume.brand} · {perfume.size_ml} ml
                  </small>
                </span>
                <span>
                  <strong>{money(perfume.price)}</strong>
                  <small>{perfume.stock} disponibles</small>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">Aún no hay perfumes en esta lista.</p>
      )}
      {(page > 1 || (data?.length ?? 0) > 25) && (
        <div className="pager">
          {page > 1 && (
            <Link href={`/perfumes?pagina=${page - 1}`}>Anterior</Link>
          )}
          {(data?.length ?? 0) > 25 && (
            <Link href={`/perfumes?pagina=${page + 1}`}>Siguiente</Link>
          )}
        </div>
      )}
    </>
  );
}
