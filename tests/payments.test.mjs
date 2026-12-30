import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, as, admin, collector, ana, luz } from "./database.mjs";

test("etapa 3: vencimientos, reintentos, liquidación, anulación y reportes", async () => {
  const db = await setup();
  try {
    const [{ id }] = await as(
      db,
      admin,
      "select save_perfume(null,'Ámbar','Demo',50,12000,7000,3) id",
    );
    const items = JSON.stringify([{ perfume_id: id, quantity: 1 }]);
    const req = (suffix) => `30000000-0000-4000-8000-00000000000${suffix}`;
    const sell = `select record_sale($1,timezone('America/Costa_Rica',now())::date-10,
      timezone('America/Costa_Rica',now())::date-7,'weekly',4000,2000,$2,$3) id`;
    const [{ id: sale }] = await as(db, admin, sell, [ana, items, req(1)]);
    const [{ id: other }] = await as(db, admin, sell, [luz, items, req(2)]);
    const getStatus = () =>
      as(
        db,
        collector,
        "select status,balance::int,overdue_amount::int,due_amount::int,suggested::int from card_status where id=$1",
        [sale],
      );
    assert.deepEqual(await getStatus(), [
      {
        status: "overdue",
        balance: 10000,
        overdue_amount: 4000,
        due_amount: 8000,
        suggested: 4000,
      },
    ]);
    assert.deepEqual(
      await as(db, collector, "select id from card_status where id=$1", [
        other,
      ]),
      [],
    );
    const pay =
      "select record_payment($1,$2,timezone('America/Costa_Rica',now())::date,$3) id";
    await assert.rejects(
      as(db, collector, pay, [other, 4000, req(3)]),
      /Tarjeta no disponible/,
    );
    await assert.rejects(
      as(db, collector, pay, [sale, 10001, req(3)]),
      /supera el saldo/,
    );
    const [{ id: partial }] = await as(db, collector, pay, [
      sale,
      4500,
      req(3),
    ]);
    assert.deepEqual(await as(db, collector, pay, [sale, 4500, req(3)]), [
      { id: partial },
    ]);
    assert.deepEqual(await getStatus(), [
      {
        status: "current",
        balance: 5500,
        overdue_amount: 0,
        due_amount: 3500,
        suggested: 3500,
      },
    ]);
    const [{ id: final }] = await as(db, collector, pay, [sale, 5500, req(4)]);
    assert.deepEqual(await getStatus(), [
      {
        status: "paid",
        balance: 0,
        overdue_amount: 0,
        due_amount: 0,
        suggested: 0,
      },
    ]);
    const voidPayment = "select void_payment($1,$2,'Pago duplicado de prueba')";
    await assert.rejects(
      as(db, collector, voidPayment, [sale, final]),
      /Solo administración/,
    );
    await as(db, admin, voidPayment, [sale, final]);
    const [{ history }] = await as(
      db,
      admin,
      "select card_history($1) history",
      [sale],
    );
    assert.deepEqual(
      history.map((p) => [p.amount, p.balance_after, p.void_reason]),
      [
        [2000, 10000, null],
        [4500, 5500, null],
        [5500, 5500, "Pago duplicado de prueba"],
      ],
    );
    const [{ summary }] = await as(
      db,
      collector,
      "select collection_summary() summary",
    );
    assert.equal(summary.paid_today, 4500);
    assert.equal(summary.outstanding, 5500);
    assert.equal(summary.preview[0].id, sale);
    const [{ route }] = await as(
      db,
      admin,
      "select collection_route(0,true) route",
    );
    assert.deepEqual(
      route.map((row) => row.id),
      [other],
    );
    const reportSql =
      "select business_report('2026-01-01','2100-01-01') report";
    await assert.rejects(as(db, collector, reportSql), /Solo administración/);
    const [{ report }] = await as(db, admin, reportSql);
    assert.equal(report.sold, 24000);
    assert.equal(report.margin, 10000);
    assert.equal(report.collected, 8500);
    assert.equal(report.late_total, 4000);
    assert.equal(report.perfumes[0].units, 2);
    const [{ dates }] = (
      await db.query(`select array[
      app_private.installment_date('2028-01-31','monthly',1)::text,
      app_private.installment_date('2028-01-31','monthly',2)::text,
      app_private.installment_date('2028-01-31','fortnightly',2)::text,
      app_private.installments_through('2028-01-31','monthly','2028-03-30')::text
    ] as dates`)
    ).rows;
    assert.deepEqual(dates, ["2028-02-29", "2028-03-31", "2028-03-01", "2"]);
  } finally {
    await db.close();
  }
});
