import { whatsappNumber } from '../public/contact.js';
import { correctedSchedule, saleCorrectionVersion } from '../public/sale-correction.js';

const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Costa_Rica' }).format(new Date());
const defaultCard = { title: 'Tarjeta de cobro', color: '#181818', textColor: '#ffffff', layout: 'band', note: '', logo: '', showPhone: true, showItems: true };
const methods = ['Efectivo', 'SINPE Móvil', 'Transferencia', 'Tarjeta', 'Otro'];
const cssColor = /^#[0-9a-f]{6}$/i;
const formatMoney = new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC' });
export function check(condition, message) {
  if (!condition) throw Object.assign(new Error(message), { status: 400 });
}
function word(value, max, label = '') {
  const result = typeof value === 'string' ? value.trim() : '';
  check(result.length <= max && (!label || result), label ? `Revisá el campo «${label}».` : 'El texto es demasiado largo.');
  return result;
}
function customerContact(body, previous = {}) {
  const details = {
    whatsapp: word(body.whatsapp ?? previous.whatsapp, 35),
    email: word(body.email ?? previous.email, 160),
    zone: word(body.zone ?? previous.zone, 100),
    address: word(body.address ?? previous.address, 240),
    reference: word(body.reference ?? previous.reference, 160)
  };
  check(!details.whatsapp || whatsappNumber(details.whatsapp), 'Ingresá un número válido de WhatsApp. Usá + y el código de país si es internacional.');
  check(!details.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email), 'Ingresá un correo electrónico válido.');
  return JSON.stringify(details);
}
function cents(value, minimum = 1) {
  check(Number.isSafeInteger(value) && value >= minimum && value <= 100_000_000_000, 'Revisá el monto ingresado.');
  return value;
}
function date(value, min = '1900-01-01', max = '9999-12-31') {
  const parsed = new Date(value + 'T12:00:00Z');
  check(/^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(+parsed) &&
    parsed.toISOString().slice(0, 10) === value && value >= min && value <= max, 'Revisá la fecha ingresada.');
  return value;
}
function method(value) {
  check(methods.includes(value), 'Elegí el medio de pago.');
  return value;
}
function card(value = {}) {
  check(value && typeof value === 'object', 'Revisá el diseño de la tarjeta.');
  const logo = word(value.logo, 400_000);
  check(!logo || /^data:image\/(png|jpeg|webp);base64,[\da-z+/]+=*$/i.test(logo), 'Usá un logo PNG, JPG o WebP.');
  return {
    title: word(value.title, 80) || defaultCard.title,
    color: cssColor.test(value.color) ? value.color : defaultCard.color,
    textColor: cssColor.test(value.textColor) ? value.textColor : defaultCard.textColor,
    layout: ['band', 'outline', 'solid'].includes(value.layout) ? value.layout : defaultCard.layout,
    note: word(value.note, 400), logo,
    showPhone: value.showPhone !== false, showItems: value.showItems !== false
  };
}
export function business({ all, get, run }, demo) {
  function dueRows(id) {
    return all(`SELECT d.*, CAST(COALESCE(SUM(CASE WHEN p.reversed_on IS NULL THEN a.amount ELSE 0 END),0) AS BIGINT) AS paid, COUNT(a.due_id) > 0 AS locked
      FROM dues d LEFT JOIN allocations a ON a.due_id=d.id LEFT JOIN payments p ON p.id=a.payment_id
      WHERE d.sale_id=? GROUP BY d.id ORDER BY d.date,d.id`, id);
  }
  async function payment(id, body) {
    const sale = await get('SELECT * FROM sales WHERE id=?', id);
    check(sale, 'La venta no existe.');
    const amount = cents(body.amount);
    const day = date(body.date, sale.date, today());
    const dues = await dueRows(id);
    check(amount <= dues.reduce((acc, due) => acc + due.amount - due.paid, 0), 'El abono supera el saldo pendiente.');
    const result = await get('INSERT INTO payments(sale_id,date,amount,method,note) VALUES(?,?,?,?,?) RETURNING id', id, day, amount,
      method(body.method), word(body.note, 280));
    let remaining = amount;
    for (const due of dues) {
      const applied = Math.min(due.amount - due.paid, remaining);
      if (applied > 0) await run('INSERT INTO allocations VALUES(?,?,?)', result.id, due.id, applied);
      remaining -= applied;
      if (!remaining) break;
    }
    return { id };
  }
  async function createSale(body) {
    const day = date(body.date, '1900-01-01', today());
    check(await get('SELECT id FROM customers WHERE id=?', body.customerId ?? null), 'Elegí un cliente.');
    check(Array.isArray(body.items) && body.items.length > 0 && body.items.length <= 40, 'Agregá al menos un producto.');
    const items = [];
    for (const item of body.items) {
      check(Number.isInteger(item?.qty) && item.qty >= 1 && item.qty <= 1000, 'Revisá la cantidad del producto.');
      const price = cents(item.price);
      const cost = cents(item.cost, 0);
      if (item.inventoryId == null) {
        items.push({ name: word(item.name, 100, 'Perfume'), qty: item.qty, price, cost });
        continue;
      }
      check(Number.isSafeInteger(item.inventoryId) && item.inventoryId > 0, 'Revisá el perfume seleccionado del inventario.');
      const product = await get('SELECT id,name,presentation FROM inventory WHERE id=?', item.inventoryId);
      check(product, 'El perfume seleccionado ya no está en el inventario.');
      const name = [product.name, product.presentation].filter(Boolean).join(' · ');
      items.push({ name, qty: item.qty, price, cost, inventoryId: product.id });
    }
    const total = cents(items.reduce((sum, item) => sum + item.price * item.qty, 0));
    const initial = body.cash ? total : cents(body.initial ?? 0, 0);
    check(initial <= total, 'La prima supera el total.');
    const plan = total === initial ? [] : body.dues;
    check(Array.isArray(plan) && plan.length <= 120, 'Revisá el plan de cuotas.');
    let previous = day;
    const dues = plan.map(row => {
      previous = date(row.date, previous);
      return { amount: cents(row.amount), date: previous };
    });
    check(dues.reduce((sum, row) => sum + row.amount, 0) === total - initial, 'La suma de las cuotas debe coincidir con el saldo después de la prima.');
    for (const item of items) {
      if (!item.inventoryId) continue;
      const result = await run('UPDATE inventory SET stock=stock-? WHERE id=? AND stock>=?', item.qty, item.inventoryId, item.qty);
      check(result.changes, `No hay suficientes unidades de «${item.name}». Revisá la cantidad o el inventario.`);
    }
    const style = card(JSON.parse((await get('SELECT card FROM settings')).card));
    const { id } = await get('INSERT INTO sales(customer_id,date,items,total,card) VALUES(?,?,?,?,?) RETURNING id', body.customerId, day,
      JSON.stringify(items), total, JSON.stringify(style));
    if (initial) {
      await run('INSERT INTO dues(sale_id,date,amount) VALUES(?,?,?)', id, day, initial);
      await payment(id, { amount: initial, date: day, method: body.method, note: body.cash ? 'Venta de contado' : 'Prima' });
    }
    for (const row of dues) await run('INSERT INTO dues(sale_id,date,amount) VALUES(?,?,?)', id, row.date, row.amount);
    return { id };
  }
  async function correctSale(body) {
    const sale = await get('SELECT id,items,total FROM sales WHERE id=?', body.id ?? null);
    check(sale, 'La venta no existe.');
    const previous = JSON.parse(sale.items);
    const dues = await dueRows(sale.id);
    check(body.version === saleCorrectionVersion(previous, dues),
      'La venta o sus abonos cambiaron desde que abriste esta ventana. Recargá la página y volvé a intentar.');
    check(Array.isArray(body.items) && body.items.length === previous.length, 'Revisá los perfumes de la venta.');

    const changes = [];
    const items = previous.map((item, index) => {
      const name = word(body.items[index]?.name, 100, 'Perfume');
      const price = cents(body.items[index]?.price);
      if (name !== item.name || price !== item.price) {
        const names = name === item.name ? `«${name}»` : `«${item.name}» → «${name}»`;
        const prices = price === item.price ? '' : ` · ${formatMoney.format(item.price / 100)} → ${formatMoney.format(price / 100)} por unidad`;
        changes.push(`${names}${prices}`);
      }
      return { ...item, name, price };
    });
    if (!changes.length) return { id: sale.id };

    const total = cents(items.reduce((amount, item) => amount + item.qty * item.price, 0));
    const paid = dues.reduce((amount, due) => amount + due.paid, 0);
    check(total >= paid, 'El total corregido es menor que los abonos registrados. Revisá el precio de la venta.');
    const adjustment = correctedSchedule(dues, total - sale.total, today());
    check(adjustment, 'El total corregido dejaría sin saldo una cuota vinculada a abonos anulados. Revisá la corrección.');

    for (const due of adjustment.updates) {
      if (due.amount) await run('UPDATE dues SET amount=? WHERE id=? AND sale_id=?', due.amount, due.id, sale.id);
      else await run('DELETE FROM dues WHERE id=? AND sale_id=?', due.id, sale.id);
    }
    if (adjustment.addition) {
      const { date, amount } = adjustment.addition;
      await run('INSERT INTO dues(sale_id,date,amount) VALUES(?,?,?)', sale.id, date, amount);
    }
    await run('UPDATE sales SET items=?,total=? WHERE id=?', JSON.stringify(items), total, sale.id);
    const totals = `Total de la venta: ${formatMoney.format(sale.total / 100)} → ${formatMoney.format(total / 100)}.`;
    const remaining = changes.length > 2 ? `\nTambién se corrigieron ${changes.length - 2} perfumes.` : '';
    const note = `Corrección de venta. ${totals}\n${changes.slice(0, 2).join('\n')}${remaining}`;
    await run('INSERT INTO card_notes(sale_id,body,created_at) VALUES(?,?,?)', sale.id, note, new Date().toISOString());
    return { id: sale.id };
  }
  async function reverse(table, body) {
    const row = await get(`SELECT * FROM ${table} WHERE id=?`, body.id ?? null);
    check(row && !row.reversed_on, 'El movimiento ya fue revertido o no existe.');
    if (table === 'payments') {
      const later = await get('SELECT id FROM payments WHERE sale_id=? AND id>? AND reversed_on IS NULL', row.sale_id, row.id);
      check(!later, 'Revertí primero el abono más reciente de esta tarjeta.');
    }
    await run(`UPDATE ${table} SET reversed_on=?,reason=? WHERE id=?`, today(), word(body.reason, 280, 'Motivo'), row.id);
    return { id: row.sale_id ?? row.id };
  }
  const actions = {
    async inventoryItem(body) {
      const name = word(body.name, 75, 'Nombre de la colonia');
      const brand = word(body.brand, 70);
      const presentation = word(body.presentation, 22);
      const price = cents(body.price);
      const stock = body.stock;
      check(Number.isInteger(stock) && stock >= 0 && stock <= 1_000_000, 'Ingresá una cantidad válida de unidades.');
      if (body.id == null) {
        return get('INSERT INTO inventory(name,brand,presentation,price,stock) VALUES(?,?,?,?,?) RETURNING id',
          name, brand, presentation, price, stock);
      }
      const result = await run('UPDATE inventory SET name=?,brand=?,presentation=?,price=?,stock=? WHERE id=? AND stock=?',
        name, brand, presentation, price, stock, body.id, body.expectedStock ?? null);
      check(result.changes, 'El inventario cambió mientras lo editabas. Recargá la página y revisá las unidades disponibles.');
      return { id: body.id };
    },
    async customer(body) {
      const name = word(body.name, 100, 'Nombre');
      const phone = word(body.phone, 35);
      if (body.id) {
        const record = await get('SELECT contact FROM customers WHERE id=?', body.id);
        check(record, 'El cliente no existe.');
        const contact = customerContact(body, JSON.parse(record.contact));
        await run('UPDATE customers SET name=?,phone=?,contact=? WHERE id=?', name, phone, contact, body.id);
        return { id: body.id };
      }
      return get('INSERT INTO customers(name,phone,contact) VALUES(?,?,?) RETURNING id', name, phone, customerContact(body));
    },
    sale: createSale,
    correctSale,
    payment: body => payment(body.saleId ?? null, body),
    reversePayment: body => reverse('payments', body),
    reverseExpense: body => reverse('expenses', body),
    async expense(body) {
      return get('INSERT INTO expenses(date,concept,amount,method) VALUES(?,?,?,?) RETURNING id', date(body.date, '1900-01-01', today()),
        word(body.concept, 120, 'Concepto'), cents(body.amount), method(body.method));
    },
    async style(body) {
      check((await run('UPDATE sales SET card=? WHERE id=?', JSON.stringify(card(body.card)), body.id ?? null)).changes, 'La venta no existe.');
      return { id: body.id };
    },
    async cardFollowup(body) {
      check(await get('SELECT id FROM sales WHERE id=?', body.id ?? null), 'La tarjeta no existe.');
      check(typeof body.unreachable === 'boolean' && typeof body.frequentLate === 'boolean', 'Revisá las alertas de seguimiento.');
      await run(`INSERT INTO card_followup(sale_id,unreachable,frequent_late) VALUES(?,?,?)
        ON CONFLICT(sale_id) DO UPDATE SET unreachable=excluded.unreachable,frequent_late=excluded.frequent_late`,
      body.id, Number(body.unreachable), Number(body.frequentLate));
      return { id: body.id };
    },
    async cardNote(body) {
      check(await get('SELECT id FROM sales WHERE id=?', body.id ?? null), 'La tarjeta no existe.');
      return get('INSERT INTO card_notes(sale_id,body,created_at) VALUES(?,?,?) RETURNING id',
        body.id, word(body.note, 1000, 'Nota interna'), new Date().toISOString());
    },
    async settings(body) {
      await run('UPDATE settings SET name=?,card=? WHERE id=1', word(body.name, 70, 'Nombre del negocio'), JSON.stringify(card(body.card)));
      return {};
    },
    async plan(body) {
      const sale = await get('SELECT * FROM sales WHERE id=?', body.id ?? null);
      check(sale, 'La venta no existe.');
      const current = await dueRows(sale.id);
      const locked = current.filter(row => row.locked);
      const editable = current.filter(row => !row.locked);
      const total = editable.reduce((sum, row) => sum + row.amount, 0);
      check(total > 0 && Array.isArray(body.dues) && body.dues.length > 0 && body.dues.length <= 120, 'No hay cuotas disponibles para reprogramar.');
      let previous = locked.at(-1)?.date ?? sale.date;
      const dues = body.dues.map(row => {
        previous = date(row.date, previous);
        return { date: previous, amount: cents(row.amount) };
      });
      check(dues.reduce((sum, row) => sum + row.amount, 0) === total, 'La suma debe coincidir con el saldo de las cuotas editables.');
      for (const row of editable) await run('DELETE FROM dues WHERE id=?', row.id);
      for (const row of dues) await run('INSERT INTO dues(sale_id,date,amount) VALUES(?,?,?)', sale.id, row.date, row.amount);
      return { id: sale.id };
    }
  };
  async function snapshot() {
    const settings = await get('SELECT name,card FROM settings');
    const inventory = await all('SELECT id,name,brand,presentation,price,stock FROM inventory ORDER BY lower(name),id');
    const customers = await all('SELECT * FROM customers ORDER BY lower(name),id');
    const sales = await all('SELECT * FROM sales ORDER BY date DESC,id DESC');
    const payments = await all('SELECT * FROM payments ORDER BY date DESC,id DESC');
    const expenses = await all('SELECT * FROM expenses ORDER BY date DESC,id DESC');
    const followups = new Map((await all('SELECT sale_id,unreachable,frequent_late FROM card_followup')).map(row => [
      row.sale_id, { unreachable: Boolean(row.unreachable), frequentLate: Boolean(row.frequent_late) }
    ]));
    const notesBySale = Map.groupBy(await all('SELECT * FROM card_notes ORDER BY id DESC'), row => row.sale_id);
    const dues = await all(`SELECT d.*, CAST(COALESCE(SUM(CASE WHEN p.reversed_on IS NULL THEN a.amount ELSE 0 END),0) AS BIGINT) AS paid,
      COUNT(a.due_id) > 0 AS locked FROM dues d LEFT JOIN allocations a ON a.due_id=d.id
      LEFT JOIN payments p ON p.id=a.payment_id GROUP BY d.id ORDER BY d.date,d.id`);
    const bySale = Map.groupBy(dues, row => row.sale_id);
    return {
      today: today(), demo, settings: { name: settings.name, card: card(JSON.parse(settings.card)) },
      customers: customers.map(({ contact, ...customer }) => ({ ...customer, contact: JSON.parse(contact) })),
      payments, expenses, inventory,
      sales: sales.map(row => ({
        ...row, items: JSON.parse(row.items), card: card(JSON.parse(row.card)),
        followup: followups.get(row.id) ?? { unreachable: false, frequentLate: false },
        notes: notesBySale.get(row.id) ?? [],
        dues: (bySale.get(row.id) ?? []).map(due => ({ ...due, locked: Boolean(due.locked) }))
      }))
    };
  }
  async function transact(action, requestId, body) {
    const previous = await get('SELECT action,result FROM requests WHERE id=?', requestId);
    check(!previous || previous.action === action, 'La solicitud ya fue utilizada.');
    if (previous) return JSON.parse(previous.result);
    const value = await actions[action](body);
    await run('INSERT INTO requests VALUES(?,?,?)', requestId, action, JSON.stringify(value));
    return value;
  }
  function offset(days) {
    const value = new Date(today() + 'T12:00:00Z');
    value.setUTCDate(value.getUTCDate() + days);
    return value.toISOString().slice(0, 10);
  }
  async function seed() {
    await actions.inventoryItem({ name: 'Brisa Cítrica', brand: 'Colección de ejemplo', presentation: '100 ml', price: 2600000, stock: 8 });
    await actions.inventoryItem({ name: 'Ámbar Suave', brand: 'Colección de ejemplo', presentation: '50 ml', price: 1850000, stock: 3 });
    await actions.inventoryItem({ name: 'Madera Fresca', presentation: '100 ml', price: 3200000, stock: 0 });
    const data = [
      ['Mariana Solís', 'Yara Eau de Parfum', 45000, 15000, 0, 2],
      ['Daniel Vargas', 'Asad Lattafa', 60000, 20000, -2, -3],
      ['Valeria Mora', 'Club de Nuit Intense', 72000, 24000, -3, 3],
      ['Andrés Jiménez', 'Khamrah EDP', 54000, 54000, -4, 0],
      ['Camila Rojas', 'Mayar Eau de Parfum', 42000, 14000, -5, 5],
      ['Sofía Herrera', 'Fakhar Rose', 39000, 13000, -6, 10],
      ['Pablo Castro', '9 PM Eau de Parfum', 57000, 19000, -8, 12],
      ['Lucía Méndez', 'Haya Lattafa', 48000, 16000, -10, 16]
    ];
    for (const [name, perfume, total, initial, day, due] of data) {
      const contact = name === 'Daniel Vargas' ? {
        phone: '+1 202-555-0147', whatsapp: '+1 202-555-0147',
        email: 'daniel@example.com', zone: 'San José Centro',
        address: 'Entrega en el punto acordado', reference: 'Entrada principal'
      } : {};
      const { id: customerId } = await actions.customer({ name, ...contact });
      await createSale({ customerId, date: offset(Math.min(day, due)), items: [{ name: perfume, price: total * 100, qty: 1, cost: total * 55 }],
        initial: initial * 100, method: 'SINPE Móvil',
        dues: [offset(due), offset(due + 14)].map(date => ({ date, amount: (total - initial) * 50 })) });
    }
    await actions.expense({ date: offset(-2), concept: 'Empaques y bolsas', amount: 850000, method: 'Efectivo' });
  }
  return { snapshot, transact, seed, canRun: action => Object.hasOwn(actions, action) };
}
