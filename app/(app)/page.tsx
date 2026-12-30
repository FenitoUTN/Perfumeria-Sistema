import Link from "next/link";
import { requireAccount } from "@/lib/auth";
import { dateLabel, money, today } from "@/lib/format";
import type { Summary } from "@/lib/cards";
import { RouteList } from "./route-list";

export default async function Home() {
  const { db } = await requireAccount();
  const result = await db.rpc("collection_summary");
  const data = result.data as Summary | null;
  const date = today();
  return (
    <>
      <div className="page-heading">
        <h1>Inicio</h1>
        <time dateTime={date}>{dateLabel(date)}</time>
      </div>
      {result.error || !data ? (
        <p className="error" role="alert">
          No se pudo cargar el resumen de cobros.
        </p>
      ) : (
        <>
          <section className="home-route">
            <div className="home-route-head">
              <div>
                <h2>Cobros de hoy</h2>
                <p>
                  {data.today_count}{" "}
                  {data.today_count === 1 ? "tarjeta vence" : "tarjetas vencen"}{" "}
                  hoy
                </p>
              </div>
              <Link className="button green" href="/ruta">
                Abrir ruta <span aria-hidden="true">→</span>
              </Link>
            </div>
            {data.preview.length ? (
              <RouteList stops={data.preview} />
            ) : (
              <p className="empty">No hay cobros pendientes para hoy.</p>
            )}
          </section>
          <section className="home-summary">
            <h2>Resumen de cobros</h2>
            <dl className="totals">
              <div>
                <dt>Total por cobrar</dt>
                <dd>{money(data.outstanding)}</dd>
              </div>
              <div>
                <dt>Cobrado hoy</dt>
                <dd>{money(data.paid_today)}</dd>
              </div>
              <div>
                <dt>Cobrado este mes</dt>
                <dd>{money(data.paid_month)}</dd>
              </div>
              <div>
                <dt>Clientes atrasados</dt>
                <dd>
                  <Link href="/ruta?estado=atrasado">
                    {data.late_customers}
                  </Link>
                </dd>
              </div>
            </dl>
          </section>
        </>
      )}
    </>
  );
}
