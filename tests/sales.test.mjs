import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, as, admin, collector, ana, luz } from "./database.mjs";

test("etapa 2: venta atómica, reintento único y costos privados", async () => {
  const db = await setup(2);
  try {
    const [{ id }] = await as(
      db,
      admin,
      "select save_perfume(null,'Ámbar','Demo',50,12000,7000,3) id",
    );
    const request = "30000000-0000-4000-8000-000000000001";
    const args = [
      ana,
      JSON.stringify([{ perfume_id: id, quantity: 2 }]),
      request,
    ];
    const sell =
      "select record_sale($1,'2026-01-01','2026-01-08','weekly',4000,2000,$2,$3) id";
    await assert.rejects(
      as(db, collector, sell, [luz, args[1], request]),
      /Sin permiso/,
    );
    assert.deepEqual(
      await as(db, collector, "select * from perfume_costs"),
      [],
    );
    await assert.rejects(
      as(db, collector, "update perfumes set stock = 99"),
      /permission denied/,
    );
    const [{ id: sale }] = await as(db, collector, sell, args);
    assert.deepEqual(await as(db, collector, sell, args), [{ id: sale }]);
    await assert.rejects(
      as(db, collector, sell, [ana, args[1], request.replace(/1$/, "2")]),
      /Existencias insuficientes/,
    );
    assert.deepEqual(await as(db, admin, "select stock from perfumes"), [
      { stock: 1 },
    ]);
    assert.deepEqual(
      await as(db, admin, "select total::int, created_by from sales"),
      [{ total: 24000, created_by: collector }],
    );
    assert.deepEqual(
      await as(db, admin, "select amount::int,kind from payments"),
      [{ amount: 2000, kind: "deposit" }],
    );
    assert.deepEqual(await as(db, admin, "select unit_cost from sale_costs"), [
      { unit_cost: 7000 },
    ]);
    assert.deepEqual(
      await as(
        db,
        admin,
        "select delta from inventory_movements order by delta",
      ),
      [{ delta: -2 }, { delta: 3 }],
    );
    await as(
      db,
      admin,
      "select save_perfume($1,'Ámbar','Demo',50,15000,8000,null)",
      [id],
    );
    assert.deepEqual(await as(db, admin, "select unit_price from sale_items"), [
      { unit_price: 12000 },
    ]);
    assert.deepEqual(await as(db, admin, "select stock from perfumes"), [
      { stock: 1 },
    ]);
    assert.deepEqual(await as(db, collector, "select * from sale_costs"), []);
  } finally {
    await db.close();
  }
});
