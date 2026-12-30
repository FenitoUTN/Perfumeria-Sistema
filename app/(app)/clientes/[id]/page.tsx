import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAccount } from "@/lib/auth";
import { cardNumber, dateLabel, money, stateLabel } from "@/lib/format";
import type { Card, Payment } from "@/lib/cards";
import { CustomerForm, type Customer, type Zone } from "../customer-form";

type Activity = Payment & { number: number; sale_id: string };
const kind = {
  deposit: "Prima",
  opening: "Abonos al corte",
  payment: "Abono",
} as const;

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tarjetas?: string; historial?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const cardPage = Math.max(
    1,
    Math.min(100000, Number.parseInt(query.tarjetas ?? "1", 10) || 1),
  );
  const historyPage = Math.max(
    1,
    Math.min(100000, Number.parseInt(query.historial ?? "1", 10) || 1),
  );
  const start = (cardPage - 1) * 15;
  const { db, profile } = await requireAccount();
  const [customer, zones, cards, history] = await Promise.all([
    db
      .from("customers")
      .select("id,name,cedula,phone,address,zone_id")
      .eq("id", id)
      .maybeSingle<Customer>(),
    db.from("zones").select("id,name").order("name").returns<Zone[]>(),
    db
      .from("card_status")
      .select("*")
      .eq("customer_id", id)
      .order("number", { ascending: false })
      .range(start, start + 15)
      .returns<Card[]>(),
    db.rpc("customer_history", {
      p_customer: id,
      p_offset: (historyPage - 1) * 15,
    }),
  ]);
  if (!customer.data) {
    if (customer.error && customer.error.code !== "22P02")
      throw new Error("No se pudo cargar el cliente.");
    notFound();
  }
  const row = customer.data;
  const activity = (history.data ?? []) as Activity[];
  const url = (c: number, h: number, anchor: string) =>
    `/clientes/${id}?tarjetas=${c}&historial=${h}#${anchor}`;
  return (
    <>
      <Link className="back" href="/clientes">
        ‹ Clientes
      </Link>
      <h1>{row.name}</h1>
      <dl className="facts">
        <div>
          <dt>Cédula</dt>
          <dd>{row.cedula}</dd>
        </div>
        <div>
          <dt>Teléfono</dt>
          <dd>{row.phone}</dd>
        </div>
        <div>
          <dt>Zona</dt>
          <dd>{zones.data?.find((zone) => zone.id === row.zone_id)?.name}</dd>
        </div>
        <div>
          <dt>Dirección</dt>
          <dd>{row.address}</dd>
        </div>
      </dl>
      {profile.role === "admin" && zones.data && (
        <details className="disclosures">
          <summary>Editar cliente</summary>
          <CustomerForm customer={row} zones={zones.data} />
        </details>
      )}
      <section className="detail-section" id="tarjetas">
        <div className="section-heading">
          <h2>Tarjetas</h2>
          <Link className="button" href={`/ventas/nueva?cliente=${row.id}`}>
            Nueva venta
          </Link>
        </div>
        {cards.error ? (
          <p className="error" role="alert">
            No se pudieron cargar las tarjetas.
          </p>
        ) : cards.data?.length ? (
          <ul className="ledger-list">
            {cards.data.slice(0, 15).map((card) => (
              <li key={card.id}>
                <Link className="ledger-row" href={`/ventas/${card.id}`}>
                  <span>
                    <strong>Tarjeta N.º {cardNumber(card.number)}</strong>
                    <small>{dateLabel(card.sold_on)}</small>
                  </span>
                  <span>
                    <strong>{money(card.balance)}</strong>
                    <small className={`state ${card.status}`}>
                      {stateLabel[card.status]}
                    </small>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">Aún no hay tarjetas para este cliente.</p>
        )}
        {(cardPage > 1 || (cards.data?.length ?? 0) > 15) && (
          <div className="pager">
            {cardPage > 1 && (
              <Link href={url(cardPage - 1, historyPage, "tarjetas")}>
                Tarjetas anteriores
              </Link>
            )}
            {(cards.data?.length ?? 0) > 15 && (
              <Link href={url(cardPage + 1, historyPage, "tarjetas")}>
                Más tarjetas
              </Link>
            )}
          </div>
        )}
      </section>
      <section className="detail-section" id="historial">
        <div className="section-heading">
          <h2>Historial de pagos</h2>
        </div>
        {history.error ? (
          <p className="error" role="alert">
            No se pudo cargar el historial.
          </p>
        ) : activity.length ? (
          <ul className="ledger-list">
            {activity.slice(0, 15).map((payment) => (
              <li key={payment.id}>
                <Link
                  className="ledger-row"
                  href={`/ventas/${payment.sale_id}`}
                >
                  <span>
                    <strong>
                      {kind[payment.kind]} · Tarjeta{" "}
                      {cardNumber(payment.number)}
                    </strong>
                    <small>{dateLabel(payment.paid_on)}</small>
                    {payment.voided_at && (
                      <small className="state overdue">
                        Anulado: {payment.void_reason}
                      </small>
                    )}
                  </span>
                  <strong>
                    {payment.voided_at ? (
                      <s>{money(payment.amount)}</s>
                    ) : (
                      money(payment.amount)
                    )}
                  </strong>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">Aún no hay pagos registrados.</p>
        )}
        {(historyPage > 1 || activity.length > 15) && (
          <div className="pager">
            {historyPage > 1 && (
              <Link href={url(cardPage, historyPage - 1, "historial")}>
                Pagos anteriores
              </Link>
            )}
            {activity.length > 15 && (
              <Link href={url(cardPage, historyPage + 1, "historial")}>
                Más pagos
              </Link>
            )}
          </div>
        )}
      </section>
    </>
  );
}
