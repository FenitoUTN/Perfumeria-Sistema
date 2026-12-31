import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { business } from '../lib/business.js';
import { sqlite } from '../lib/local-database.js';
import { saleCorrectionVersion } from '../public/sale-correction.js';

async function inventoryFixture(t) {
  const db = sqlite(true);
  t.after(() => db.close());
  const action = (name, body, requestId = randomUUID()) => db.transaction('business', queries =>
    business(queries, false).transact(name, requestId, body));
  const snapshot = () => db.transaction('read', queries => business(queries, false).snapshot());
  const customer = await action('customer', { name: 'Cliente de prueba' });
  const product = await action('inventoryItem', {
    name: 'Brisa', brand: 'Ejemplo', presentation: '100 ml', price: 10000, stock: 3
  });
  const line = qty => ({ inventoryId: product.id, qty, price: 10000, cost: 0 });
  const draft = { customerId: customer.id, date: (await snapshot()).today, cash: true, method: 'Efectivo' };
  return { action, snapshot, product, line, draft };
}

test('guardar dos veces la misma venta descuenta las existencias una sola vez', async t => {
  const { action, snapshot, line, draft } = await inventoryFixture(t);
  const requestId = randomUUID();
  const body = { ...draft, items: [line(2)] };
  assert.deepEqual(await action('sale', body, requestId), await action('sale', body, requestId));
  const data = await snapshot();
  assert.equal(data.inventory[0].stock, 1);
  assert.equal(data.sales.length, 1);
  assert.equal(data.sales[0].items[0].name, 'Brisa · 100 ml');
  assert.equal(data.sales[0].items[0].inventoryId, data.inventory[0].id);
});

test('si falta stock en una línea o falla el pago inicial no se registra la venta ni se rebajan unidades', async t => {
  const { action, snapshot, line, draft } = await inventoryFixture(t);
  await assert.rejects(action('sale', { ...draft, items: [line(2), line(2)] }), /No hay suficientes unidades/);
  await assert.rejects(action('sale', { ...draft, items: [line(2)], method: '' }), /Elegí el medio de pago/);
  const data = await snapshot();
  assert.equal(data.inventory[0].stock, 3);
  assert.deepEqual(data.sales, []);
  assert.deepEqual(data.payments, []);
});

test('las ventas manuales y las correcciones de precio conservan las existencias', async t => {
  const { action, snapshot, line, draft } = await inventoryFixture(t);
  await action('sale', { ...draft, items: [{ name: 'Manual', qty: 1, price: 6000, cost: 0 }] });
  assert.equal((await snapshot()).inventory[0].stock, 3);
  const { id } = await action('sale', { ...draft, items: [line(1)] });
  const sale = (await snapshot()).sales.find(row => row.id === id);
  await action('correctSale', {
    id, version: saleCorrectionVersion(sale.items, sale.dues), items: [{ name: 'Brisa corregida', price: 11000 }]
  });
  const data = await snapshot();
  assert.equal(data.inventory[0].stock, 2);
  assert.equal(data.sales.find(row => row.id === id).items[0].inventoryId, data.inventory[0].id);
});

test('una edición vieja del inventario no pisa el descuento de una venta', async t => {
  const { action, snapshot, product, line, draft } = await inventoryFixture(t);
  const edit = { id: product.id, expectedStock: 3, name: 'Brisa', price: 10000, stock: 6 };
  await action('sale', { ...draft, items: [line(1)] });
  await assert.rejects(action('inventoryItem', edit), /El inventario cambió/);
  assert.equal((await snapshot()).inventory[0].stock, 2);
  await action('inventoryItem', { ...edit, expectedStock: 2 });
  assert.equal((await snapshot()).inventory[0].stock, 6);
});
