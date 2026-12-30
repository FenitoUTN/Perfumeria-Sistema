import Link from "next/link";
import { requireAccount } from "@/lib/auth";
import { dateLabel, today } from "@/lib/format";
import type { Stop } from "@/lib/cards";
import { RouteList } from "../route-list";

export default async function RoutePage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string; pagina?: string }>;
}) {
  const { db } = await requireAccount();
  const params = await searchParams;
  const late = params.estado === "atrasado";
  const page = Math.max(
    1,
    Math.min(100000, Number.parseInt(params.pagina ?? "1", 10) || 1),
  );
  const result = await db.rpc("collection_route", {
    p_offset: (page - 1) * 25,
    p_overdue: late,
  });
  const data = result.data as Stop[] | null;
  const url = (number: number) =>
    `/ruta?pagina=${number}${late ? "&estado=atrasado" : ""}`;
  const date = today();

  return (
    <>
      <Link className="back" href="/">
        ‹ Inicio
      </Link>
      <div className="page-heading">
        <h1>{late ? "Clientes atrasados" : "Ruta de cobro"}</h1>
        <time dateTime={date}>{dateLabel(date)}</time>
      </div>
      <div className="route-filters">
        <Link href="/ruta" aria-current={late ? undefined : "page"}>
          Ruta completa
        </Link>
        <Link
          href="/ruta?estado=atrasado"
          aria-current={late ? "page" : undefined}
        >
          Solo atrasos
        </Link>
      </div>
      {result.error ? (
        <p className="error" role="alert">
          No se pudo cargar la ruta.
        </p>
      ) : data?.length ? (
        <RouteList stops={data.slice(0, 25)} />
      ) : (
        <p className="empty">No hay tarjetas pendientes en esta lista.</p>
      )}
      {(page > 1 || (data?.length ?? 0) > 25) && (
        <div className="pager">
          {page > 1 && <Link href={url(page - 1)}>Anterior</Link>}
          {(data?.length ?? 0) > 25 && (
            <Link href={url(page + 1)}>Siguiente</Link>
          )}
        </div>
      )}
    </>
  );
}
