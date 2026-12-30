import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAccount } from "@/lib/auth";
import {
  cardNumber,
  dateLabel,
  frequency,
  money,
  stateLabel,
} from "@/lib/format";
import {
  receipt,
  weekdays,
  whatsapp,
  type Card,
  type Payment,
} from "@/lib/cards";
import { Form, PaymentPanel, PrintButton, Submit } from "../../../ui";
import { annul, pay } from "./payment-actions";
import type { Customer } from "../../clientes/customer-form";

type Item = {
  perfume_id: string;
  quantity: number;
  unit_price: number;
  description: string;
};

export default async function CardPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ abono?: string; creada?: string; anulado?: string }>;
}) {
  const { id } = await params;
  const status = await searchParams;
  const { db, profile } = await requireAccount();
  const { data: card, error } = await db
    .from("card_status")
    .select("*")
    .eq("id", id)
    .maybeSingle<Card>();
  if (error && error.code !== "22P02")
    throw new Error("No se pudo cargar la tarjeta.");
  if (!card) notFound();

  const [customer, items, history] = await Promise.all([
    db
      .from("customers")
      .select("id,name,cedula,phone,address,zone_id")
      .eq("id", card.customer_id)
      .maybeSingle<Customer>(),
    db
      .from("sale_items")
      .select("perfume_id,quantity,unit_price,description")
      .eq("sale_id", id)
      .order("description")
      .returns<Item[]>(),
    db.rpc("card_history", { p_sale: id }),
  ]);
  if (customer.error || items.error || history.error)
    throw new Error("No se pudo cargar el detalle de la tarjeta.");
  if (!customer.data) notFound();
  const row = customer.data;
  const payments = (history.data ?? []) as Payment[];
  const confirmed = payments.find(
    (payment) => payment.id === status.abono && !payment.voided_at,
  );
  const latest = payments.findLast(
    (payment) => payment.kind !== "opening" && !payment.voided_at,
  );
  const reminder = whatsapp(
    row.phone,
    `Hola, ${row.name}. Te recordamos el pago de tu tarjeta N.º ${cardNumber(card.number)}. ${card.next_due ? `Vencimiento: ${dateLabel(card.next_due)}. ` : ""}Monto a abonar: ${money(card.due_amount || card.suggested)}. Saldo pendiente: ${money(card.balance)}.`,
  );
  const voidable =
    profile.role === "admin"
      ? payments.filter(
          (payment) => payment.kind === "payment" && !payment.voided_at,
        )
      : [];

  return (
    <div className="card-layout">
      <Link className="back no-print" href={`/clientes/${row.id}`}>
        ‹ {row.name}
      </Link>
      {(confirmed || status.creada === "1" || status.anulado === "1") && (
        <div className="notice no-print" role="status">
          {confirmed
            ? `Abono de ${money(confirmed.amount)} registrado.`
            : status.anulado === "1"
              ? "Abono anulado. El historial conserva el movimiento."
              : "Tarjeta emitida."}
          {confirmed && (
            <>
              {" "}
              <a
                href={whatsapp(row.phone, receipt(card, confirmed))}
                target="_blank"
                rel="noopener noreferrer"
              >
                Enviar comprobante
              </a>
            </>
          )}
        </div>
      )}
      <article className="paper-card" aria-label="Tarjeta virtual de cobro">
        <div className="card-heading">
          <span className="brand-mark" aria-hidden="true">
            ✦
          </span>
          <span>Perfumería</span>
          <time dateTime={card.sold_on}>{dateLabel(card.sold_on)}</time>
        </div>
        <h1>Tarjeta N.º {cardNumber(card.number)}</h1>
        <div className="card-owner">
          <h2>{row.name}</h2>
          <span className={`state ${card.status}`}>
            {stateLabel[card.status]}
          </span>
        </div>
        {card.imported && <p className="muted">Tarjeta de papel importada</p>}
        <ul className="product-lines">
          {items.data?.map((item) => (
            <li key={item.perfume_id}>
              <span>
                {item.quantity} × {item.description}
              </span>
              <strong>{money(item.quantity * item.unit_price)}</strong>
            </li>
          ))}
        </ul>
        <dl className="card-amounts">
          <div>
            <dt>Precio total</dt>
            <dd>{money(card.total)}</dd>
          </div>
          <div>
            <dt>Prima</dt>
            <dd>{money(card.deposit)}</dd>
          </div>
          <div className="balance">
            <dt>Saldo pendiente</dt>
            <dd>{money(card.balance)}</dd>
          </div>
        </dl>
        <div className="plan">
          <strong>
            {frequency[card.cadence]} · {money(card.installment)} por cuota
          </strong>
          <span>
            {card.next_due
              ? `Próximo cobro: ${weekdays(card.next_due)} ${dateLabel(card.next_due)}`
              : `Primer vencimiento: ${dateLabel(card.first_due)}`}
          </span>
          {card.overdue_amount > 0 && (
            <span className="state overdue">
              Vencido {money(card.overdue_amount)}
            </span>
          )}
        </div>
        {card.status === "paid" && (
          <div className="stamp" aria-label="Tarjeta cancelada">
            Cancelado
          </div>
        )}
        <table className="ledger">
          <caption>Historial de pagos</caption>
          <thead>
            <tr>
              <th scope="col">Fecha</th>
              <th scope="col">Abono</th>
              <th scope="col">Saldo</th>
            </tr>
          </thead>
          <tbody>
            {payments.length ? (
              payments.map((payment) => (
                <tr
                  key={payment.id}
                  className={payment.voided_at ? "voided" : undefined}
                >
                  <td>
                    <time dateTime={payment.paid_on}>
                      {dateLabel(payment.paid_on)}
                    </time>
                    {payment.kind !== "payment" && (
                      <small>
                        {payment.kind === "deposit"
                          ? "Prima"
                          : "Abonos al corte"}
                      </small>
                    )}
                    {payment.voided_at && (
                      <small className="annul-note">
                        Anulado: {payment.void_reason}
                      </small>
                    )}
                  </td>
                  <td>
                    {payment.voided_at ? (
                      <s>{money(payment.amount)}</s>
                    ) : (
                      money(payment.amount)
                    )}
                  </td>
                  <td>{money(payment.balance_after)}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={3}>Sin pagos registrados.</td>
              </tr>
            )}
          </tbody>
        </table>
        <section className="contact" aria-label="Datos del cliente">
          <dl className="facts">
            <div>
              <dt>Cédula</dt>
              <dd>{row.cedula}</dd>
            </div>
            <div>
              <dt>Teléfono</dt>
              <dd>{row.phone}</dd>
            </div>
            <div className="wide">
              <dt>Dirección</dt>
              <dd>{row.address}</dd>
            </div>
          </dl>
        </section>
      </article>
      <div className="card-tools no-print">
        {card.balance > 0 && (
          <a
            className="button secondary"
            href={reminder}
            target="_blank"
            rel="noopener noreferrer"
          >
            Enviar recordatorio
          </a>
        )}
        {latest && (
          <a
            className="button secondary"
            href={whatsapp(row.phone, receipt(card, latest))}
            target="_blank"
            rel="noopener noreferrer"
          >
            Enviar comprobante
          </a>
        )}
        <PrintButton />
      </div>
      {voidable.length > 0 && (
        <details className="disclosures no-print">
          <summary>Anular un abono</summary>
          <div className="void-list">
            {[...voidable].reverse().map((payment) => (
              <details key={payment.id}>
                <summary>
                  {dateLabel(payment.paid_on)} · {money(payment.amount)}
                </summary>
                <Form action={annul.bind(null, card.id, payment.id)}>
                  <label className="field">
                    Motivo de la anulación
                    <textarea
                      name="reason"
                      minLength={3}
                      maxLength={400}
                      required
                    />
                  </label>
                  <label className="check">
                    <input type="checkbox" name="confirmed" required /> Confirmo
                    que deseo anular este abono.
                  </label>
                  <Submit danger>Confirmar anulación</Submit>
                </Form>
              </details>
            ))}
          </div>
        </details>
      )}
      {card.balance > 0 && (
        <PaymentPanel
          key={status.abono ?? status.anulado ?? "new"}
          action={pay.bind(null, card.id, randomUUID())}
          balance={card.balance}
          suggested={card.suggested}
          today={card.business_day}
          earliest={card.sold_on}
        />
      )}
    </div>
  );
}
