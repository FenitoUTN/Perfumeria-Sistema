import { requireAccount } from "@/lib/auth";
import { cardNumber, dateLabel, money, today } from "@/lib/format";
import { reportPeriod, type Report } from "@/lib/reports";

type Cell = string | number;
function ReportTable({
  title,
  headers,
  rows,
  open = false,
}: {
  title: string;
  headers: string[];
  rows: Cell[][];
  open?: boolean;
}) {
  return (
    <details className="report-section" open={open || undefined}>
      <summary>
        <span>{title}</span>
        <span className="muted">{rows.length}</span>
      </summary>
      {rows.length ? (
        <div
          className="table-scroll"
          tabIndex={0}
          role="region"
          aria-label={title}
        >
          <table className="ledger report-table" aria-label={title}>
            <thead>
              <tr>
                {headers.map((header) => (
                  <th key={header} scope="col">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index}>
                  {row.map((cell, column) => (
                    <td key={column}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">Sin movimientos en esta vista.</p>
      )}
    </details>
  );
}

export default async function Reports({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; hasta?: string }>;
}) {
  const { db } = await requireAccount(true);
  const query = await searchParams;
  const period = reportPeriod(query.desde, query.hasta);
  const fallback = reportPeriod()!;
  const result = period
    ? await db.rpc("business_report", {
        p_from: period.start,
        p_through: period.end,
      })
    : null;
  const report = result?.data as Report | null;
  const download =
    period &&
    `/reportes/excel?${new URLSearchParams({ desde: period.start, hasta: period.end })}`;

  return (
    <>
      <h1>Reportes</h1>
      <form className="report-filter">
        <div className="field-pair">
          <label className="field">
            Desde
            <input
              type="date"
              name="desde"
              required
              max={today()}
              defaultValue={period?.start ?? fallback.start}
            />
          </label>
          <label className="field">
            Hasta
            <input
              type="date"
              name="hasta"
              required
              max={today()}
              defaultValue={period?.end ?? fallback.end}
            />
          </label>
        </div>
        <button className="button">Consultar</button>
        {report && download && (
          <a href={download} className="button secondary" download>
            Descargar Excel
          </a>
        )}
      </form>
      {!period && (
        <p className="error" role="alert">
          Revisa el rango de fechas.
        </p>
      )}
      {result?.error && (
        <p className="error" role="alert">
          No se pudo generar el reporte.
        </p>
      )}
      {report && (
        <>
          <dl className="totals report-totals">
            <div>
              <dt>Ventas</dt>
              <dd>{money(report.sold)}</dd>
            </div>
            <div>
              <dt>Cobros vigentes</dt>
              <dd>{money(report.collected)}</dd>
            </div>
            <div>
              <dt>Ganancia bruta</dt>
              <dd>{money(report.margin)}</dd>
            </div>
            <div>
              <dt>Atraso actual</dt>
              <dd>{money(report.late_total)}</dd>
            </div>
          </dl>
          <ReportTable
            title="Ventas y ganancia"
            open
            headers={["Tarjeta", "Fecha", "Cliente", "Venta", "Ganancia"]}
            rows={report.sales.map((row) => [
              cardNumber(row.number),
              dateLabel(row.sold_on),
              row.customer,
              money(row.total),
              money(row.margin),
            ])}
          />
          <ReportTable
            title="Cobros"
            headers={["Tarjeta", "Fecha", "Cliente", "Tipo", "Monto", "Estado"]}
            rows={report.payments.map((row) => [
              cardNumber(row.number),
              dateLabel(row.paid_on),
              row.customer,
              row.kind === "deposit" ? "Prima" : "Abono",
              money(row.amount),
              row.voided_at ? `Anulado · ${row.void_reason}` : "Vigente",
            ])}
          />
          <ReportTable
            title="Atrasos actuales"
            headers={[
              "Tarjeta",
              "Cliente",
              "Zona",
              "Vencimiento",
              "Saldo",
              "Vencido",
            ]}
            rows={report.overdue.map((row) => [
              cardNumber(row.number),
              row.customer,
              row.zone,
              dateLabel(row.next_due),
              money(row.balance),
              money(row.overdue_amount),
            ])}
          />
          <ReportTable
            title="Perfumes más vendidos"
            headers={["Perfume", "Unidades", "Ventas"]}
            rows={report.perfumes.map((row) => [
              row.perfume,
              row.units,
              money(row.gross),
            ])}
          />
        </>
      )}
    </>
  );
}
