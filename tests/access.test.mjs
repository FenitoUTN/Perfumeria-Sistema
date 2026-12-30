import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, as, admin, collector, central, ana, luz } from "./database.mjs";

test("etapa 1: RLS protege los clientes y la búsqueda respeta la zona", async () => {
  const db = await setup(1);
  try {
    await assert.rejects(
      as(db, null, "select * from customers"),
      /permission denied/,
    );
    const all = await as(
      db,
      admin,
      "select id from search_customers('Ejemplo') order by id",
    );
    assert.deepEqual(
      all.map((row) => row.id),
      [ana, luz],
    );
    assert.deepEqual(
      await as(db, collector, "select id from search_customers('demo-01')"),
      [{ id: ana }],
    );
    assert.deepEqual(
      await as(db, collector, "select id from search_customers('0000-0001')"),
      [{ id: ana }],
    );
    assert.deepEqual(
      await as(db, collector, "select id from search_customers('demo-02')"),
      [],
    );
    assert.deepEqual(await as(db, collector, "select id from zones"), [
      { id: central },
    ]);
    await assert.rejects(
      as(db, collector, "insert into zones(name) values ('Otra')"),
      /row-level security/,
    );
    await assert.rejects(
      as(db, collector, "update profiles set role = 'admin'"),
      /permission denied/,
    );
    assert.deepEqual(
      await as(
        db,
        collector,
        "update customers set name='Cambio' returning id",
      ),
      [],
    );
    await assert.rejects(
      as(
        db,
        admin,
        "insert into customers (name,cedula,phone,address,zone_id) values ('Otra','demo01','00000003','x',$1)",
        [central],
      ),
      /duplicate key/,
    );
  } finally {
    await db.close();
  }
});
