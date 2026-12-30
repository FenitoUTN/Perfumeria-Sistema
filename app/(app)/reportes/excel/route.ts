import { account } from "@/lib/auth";
import { cardNumber, dateLabel } from "@/lib/format";
import { reportPeriod, type Report } from "@/lib/reports";
import { workbook } from "@/lib/workbook";

export async function GET(request: Request) {
  const current = await account();
  if (current?.profile.role !== "admin")
    return new Response("Acceso restringido", { status: 403 });
  const query = new URL(request.url).searchParams;
  const period = reportPeriod(query.get("desde"), query.get("hasta"));
  if (!period) return new Response("Rango de fechas inválido", { status: 400 });
  const result = await current.db.rpc("business_report", {
    p_from: period.start,
    p_through: period.end,
  });
  if (result.error)
    return new Response("No se pudo generar el reporte", { status: 502 });
  const report = result.data as Report;
  const file = workbook([
    {
      name: "Resumen",
      rows: [
        ["Desde", dateLabel(period.start)],
        ["Hasta", dateLabel(period.end)],
        ["Ventas (CRC)", report.sold],
        ["Cobros vigentes (CRC)", report.collected],
        ["Ganancia bruta (CRC)", report.margin],
        ["Atrasos actuales (CRC)", report.late_total],
      ],
    },
    {
      name: "Ventas",
      rows: [
        ["Tarjeta", "Fecha", "Cliente", "Monto (CRC)", "Ganancia (CRC)"],
        ...report.sales.map((r) => [
          cardNumber(r.number),
          dateLabel(r.sold_on),
          r.customer,
          r.total,
          r.margin,
        ]),
      ],
    },
    {
      name: "Cobros",
      rows: [
        [
          "Tarjeta",
          "Fecha",
          "Cliente",
          "Tipo",
          "Monto (CRC)",
          "Estado",
          "Motivo",
        ],
        ...report.payments.map((r) => [
          cardNumber(r.number),
          dateLabel(r.paid_on),
          r.customer,
          r.kind === "deposit" ? "Prima" : "Abono",
          r.amount,
          r.voided_at ? "Anulado" : "Vigente",
          r.void_reason ?? "",
        ]),
      ],
    },
    {
      name: "Atrasos actuales",
      rows: [
        [
          "Tarjeta",
          "Cliente",
          "Zona",
          "Vencimiento",
          "Saldo (CRC)",
          "Vencido (CRC)",
        ],
        ...report.overdue.map((r) => [
          cardNumber(r.number),
          r.customer,
          r.zone,
          dateLabel(r.next_due),
          r.balance,
          r.overdue_amount,
        ]),
      ],
    },
    {
      name: "Perfumes vendidos",
      rows: [
        ["Perfume", "Unidades", "Ventas (CRC)"],
        ...report.perfumes.map((r) => [r.perfume, r.units, r.gross]),
      ],
    },
  ]);
  return new Response(Uint8Array.from(file).buffer, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="perfumeria-${period.start}-${period.end}.xlsx"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
