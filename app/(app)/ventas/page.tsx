import Link from "next/link";
import { requireAccount } from "@/lib/auth";
import { cardNumber, dateLabel, money, stateLabel } from "@/lib/format";
import type { CardState } from "@/lib/cards";

type SaleListRow = {
  id: string;
  number: number;
  sold_on: string;
  balance: number;
  status: CardState;
  customer_id: string;
};

export default async function Sales({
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
    .from("card_status")
    .select("id,number,sold_on,balance,status,customer_id")
    .order("number", { ascending: false })
    .range(start, start + 25)
    .returns<SaleListRow[]>();
  const customerIds = Array.from(
    new Set(data?.slice(0, 25).map((row) => row.customer_id)),
  );
  const customers = customerIds.length
    ? await db
        .from("customers")
        .select("id,name")
        .in("id", customerIds)
        .returns<{ id: string; name: string }[]>()
    : null;
  const names = new Map(
    customers?.data?.map((customer) => [customer.id, customer.name]),
  );
  return (
    <>
      <div className="section-heading">
        <h1>Ventas</h1>
        <Link className="button" href="/ventas/nueva">
          Nueva venta
        </Link>
      </div>
      {profile.role === "admin" && (
        <Link className="back" href="/ventas/nueva?importar=1">
          Importar tarjeta de papel
        </Link>
      )}
      {error || customers?.error ? (
        <p className="error" role="alert">
          No se pudieron cargar las ventas.
        </p>
      ) : data?.length ? (
        <ul className="ledger-list">
          {data.slice(0, 25).map((row) => (
            <li key={row.id}>
              <Link className="ledger-row" href={`/ventas/${row.id}`}>
                <span>
                  <strong>
                    {names.get(row.customer_id) ??
                      `Tarjeta N.º ${cardNumber(row.number)}`}
                  </strong>
                  <small>
                    N.º {cardNumber(row.number)} · {dateLabel(row.sold_on)}
                  </small>
                </span>
                <span>
                  <strong>{money(row.balance)}</strong>
                  <small className={`state ${row.status}`}>
                    {stateLabel[row.status]}
                  </small>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">Aún no hay ventas en esta lista.</p>
      )}
      {(page > 1 || (data?.length ?? 0) > 25) && (
        <div className="pager">
          {page > 1 && (
            <Link href={`/ventas?pagina=${page - 1}`}>Anterior</Link>
          )}
          {(data?.length ?? 0) > 25 && (
            <Link href={`/ventas?pagina=${page + 1}`}>Siguiente</Link>
          )}
        </div>
      )}
    </>
  );
}
