import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { business } from '../lib/business.js';
import { sqlite } from '../lib/local-database.js';
import { saleCorrectionVersion } from '../public/sale-correction.js';

async function saleFixture(t, { cash = false, items = [{ name: 'Perfume original', price: 20000, qty: 1, cost: 5000 }] } = {}) {
  const db = sqlite(true);
  t.after(() => db.close());
  const action = (name, body, requestId = randomUUID()) => db.transaction('business', queries =>
    business(queries, false).transact(name, requestId, body));
  const today = (await db.transaction('read', queries => business(queries, false).snapshot())).today;
  const { id: customerId } = await action('customer', { name: 'Cliente de prueba' });
  const { id } = await action('sale', {
    customerId, date: today, cash, initial: 3000, method: 'Efectivo',
    items,
    dues: [{ date: today, amount: 7000 }, { date: '2099-12-31', amount: 10000 }]
  });
  const sale = () => db.transaction('read', async queries => {
    const data = await business(queries, false).snapshot();
    return data.sales.find(row => row.id === id);
  });
  const ledger = () => db.transaction('read', async ({ all }) => ({
    payments: await all('SELECT * FROM payments ORDER BY id'),
    allocations: await all('SELECT * FROM allocations ORDER BY payment_id,due_id')
  }));
  const correction = async (name, price) => {
    const current = await sale();
    return { id, version: saleCorrectionVersion(current.items, current.dues), items: [{ name, price }] };
  };
  const pay = amount => action('payment', { saleId: id, date: today, amount, method: 'Efectivo', note: 'Recibo original' });
  return { action, correction, ledger, pay, sale };
}

test('renombrar un perfume conserva las cuotas y registra una sola corrección al reintentar', async t => {
  const fixture = await saleFixture(t);
  const before = await fixture.sale();
  const ledger = await fixture.ledger();
  const body = await fixture.correction('Perfume correcto', 20000);
  const requestId = randomUUID();
  await fixture.action('correctSale', body, requestId);
  await fixture.action('correctSale', body, requestId);
  const after = await fixture.sale();
  assert.deepEqual(after.items, [{ ...before.items[0], name: 'Perfume correcto' }]);
  assert.deepEqual(after.dues, before.dues);
  assert.deepEqual(await fixture.ledger(), ledger);
  assert.equal(after.notes.length, 1);
  assert.match(after.notes[0].body, /Perfume original.+Perfume correcto/);
});

test('la rebaja se aplica a las últimas cuotas pendientes y preserva incluso un abono parcial', async t => {
  const fixture = await saleFixture(t);
  await fixture.pay(4000);
  const before = await fixture.sale();
  const ledger = await fixture.ledger();
  await fixture.action('correctSale', await fixture.correction('Perfume corregido', 8000));
  const after = await fixture.sale();
  assert.equal(after.total, 8000);
  assert.deepEqual(after.dues, [before.dues[0], { ...before.dues[1], amount: 5000 }]);
  assert.deepEqual(await fixture.ledger(), ledger);
  assert.equal(after.notes.length, 1);

  const invalid = await fixture.correction('No se guarda', 6999);
  await assert.rejects(fixture.action('correctSale', invalid), /menor que los abonos registrados/);
  assert.deepEqual(await fixture.sale(), after);
  assert.deepEqual(await fixture.ledger(), ledger);

  await fixture.action('correctSale', await fixture.correction('Perfume corregido', 7000));
  assert.deepEqual((await fixture.sale()).dues.map(due => due.amount - due.paid), [0, 0]);
  assert.deepEqual(await fixture.ledger(), ledger);
});

test('el total usa las cantidades guardadas aunque se corrijan varios perfumes', async t => {
  const fixture = await saleFixture(t, { items: [
    { name: 'Perfume A', price: 5000, qty: 2, cost: 2200 },
    { name: 'Perfume B', price: 10000, qty: 1, cost: 3300 }
  ] });
  const before = await fixture.sale();
  await fixture.action('correctSale', {
    id: before.id, version: saleCorrectionVersion(before.items, before.dues),
    items: [{ name: 'Perfume A corregido', price: 4500, qty: 9 }, { name: 'Perfume B', price: 11000, cost: 0 }]
  });
  const after = await fixture.sale();
  assert.equal(after.total, 20000);
  assert.deepEqual(after.dues, before.dues);
  assert.deepEqual(after.items, [
    { name: 'Perfume A corregido', price: 4500, qty: 2, cost: 2200 },
    { name: 'Perfume B', price: 11000, qty: 1, cost: 3300 }
  ]);
});

test('subir el precio de una venta pagada agrega una cuota sin tocar su pago original', async t => {
  const fixture = await saleFixture(t, { cash: true });
  const before = await fixture.sale();
  const ledger = await fixture.ledger();
  await fixture.action('correctSale', await fixture.correction('Perfume original', 23500));
  const after = await fixture.sale();
  assert.equal(after.total, 23500);
  assert.deepEqual(after.dues[0], before.dues[0]);
  assert.equal(after.dues[1].date, before.date);
  assert.equal(after.dues[1].amount, 3500);
  assert.equal(after.dues[1].paid, 0);
  assert.deepEqual(await fixture.ledger(), ledger);
  await fixture.pay(3500);
  assert((await fixture.sale()).dues.every(due => due.amount === due.paid));
});

test('los abonos anulados conservan su historial y se rechazan correcciones incompatibles', async t => {
  const fixture = await saleFixture(t);
  await fixture.pay(2000);
  const payment = (await fixture.ledger()).payments.at(-1);
  await fixture.action('reversePayment', { id: payment.id, reason: 'Movimiento de prueba anulado' });
  const ledger = await fixture.ledger();
  const before = await fixture.sale();
  const incompatible = await fixture.correction('Perfume original', 3000);
  await assert.rejects(fixture.action('correctSale', incompatible), /abonos anulados/);
  assert.deepEqual(await fixture.sale(), before);

  await fixture.action('correctSale', await fixture.correction('Perfume original', 5500));
  const after = await fixture.sale();
  assert.deepEqual(after.dues, [before.dues[0], { ...before.dues[1], amount: 2500 }]);
  assert.deepEqual(await fixture.ledger(), ledger);
});

test('un abono recibido mientras el formulario estaba abierto invalida la corrección vieja', async t => {
  const fixture = await saleFixture(t);
  const outdated = await fixture.correction('Perfume actualizado', 25000);
  await fixture.pay(1000);
  const before = await fixture.sale();
  await assert.rejects(fixture.action('correctSale', outdated), /la venta o sus abonos cambiaron/i);
  assert.deepEqual(await fixture.sale(), before);

  await fixture.action('correctSale', await fixture.correction('Perfume actualizado', 25000));
  const after = await fixture.sale();
  assert.deepEqual(after.dues.slice(0, -1), before.dues.slice(0, -1));
  assert.deepEqual(after.dues.at(-1), { ...before.dues.at(-1), amount: 15000 });
});
