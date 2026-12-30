import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const demo = process.argv.includes('--demo');
const port = Number(process.env.PORT || (demo ? 4173 : 4174));
const directory = new URL('./data/', import.meta.url);
if (!demo) mkdirSync(directory, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(demo ? ':memory:' : new URL('perfumeria.sqlite', directory));
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sales(id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers,
    date TEXT NOT NULL, items TEXT NOT NULL, total INTEGER NOT NULL CHECK(total > 0), card TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS dues(id INTEGER PRIMARY KEY, sale_id INTEGER NOT NULL REFERENCES sales,
    date TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0));
  CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY, sale_id INTEGER NOT NULL REFERENCES sales,
    date TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0), method TEXT NOT NULL, note TEXT NOT NULL,
    reversed_on TEXT, reason TEXT);
  CREATE TABLE IF NOT EXISTS allocations(payment_id INTEGER NOT NULL REFERENCES payments,
    due_id INTEGER NOT NULL REFERENCES dues, amount INTEGER NOT NULL CHECK(amount > 0), PRIMARY KEY(payment_id,due_id));
  CREATE TABLE IF NOT EXISTS expenses(id INTEGER PRIMARY KEY, date TEXT NOT NULL, concept TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK(amount > 0), method TEXT NOT NULL, reversed_on TEXT, reason TEXT);
  CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY CHECK(id=1), name TEXT NOT NULL, card TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY, action TEXT NOT NULL, result TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS admin(id INTEGER PRIMARY KEY CHECK(id=1), username TEXT NOT NULL,
    salt TEXT NOT NULL, password_hash TEXT NOT NULL);
  INSERT OR IGNORE INTO settings VALUES(1,'Perfumería','{}');
`);

const all = (sql, ...args) => db.prepare(sql).all(...args);
const get = (sql, ...args) => db.prepare(sql).get(...args);
const run = (sql, ...args) => db.prepare(sql).run(...args);
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Costa_Rica' }).format(new Date());
const defaultCard = { title: 'Tarjeta de cobro', color: '#254db8', textColor: '#ffffff', layout: 'band', note: '', logo: '', showPhone: true, showItems: true };
const methods = ['Efectivo', 'SINPE Móvil', 'Transferencia', 'Tarjeta', 'Otro'];
const cssColor = /^#[0-9a-f]{6}$/i;
function check(condition, message) {
  if (!condition) throw Object.assign(new Error(message), { status: 400 });
}
function word(value, max, label = '') {
  const result = typeof value === 'string' ? value.trim() : '';
  check(result.length <= max && (!label || result), label ? `Revisá el campo «${label}».` : 'El texto es demasiado largo.');
  return result;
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
function dueRows(id) {
  return all(`SELECT d.*, COALESCE(SUM(CASE WHEN p.reversed_on IS NULL THEN a.amount ELSE 0 END),0) AS paid
    FROM dues d LEFT JOIN allocations a ON a.due_id=d.id LEFT JOIN payments p ON p.id=a.payment_id
    WHERE d.sale_id=? GROUP BY d.id ORDER BY d.date,d.id`, id);
}
function payment(id, body) {
  const sale = get('SELECT * FROM sales WHERE id=?', id);
  check(sale, 'La venta no existe.');
  const amount = cents(body.amount);
  const day = date(body.date, sale.date, today());
  const dues = dueRows(id);
  check(amount <= dues.reduce((acc, due) => acc + due.amount - due.paid, 0), 'El abono supera el saldo pendiente.');
  const result = run('INSERT INTO payments(sale_id,date,amount,method,note) VALUES(?,?,?,?,?)', id, day, amount,
    method(body.method), word(body.note, 280));
  let remaining = amount;
  for (const due of dues) {
    const applied = Math.min(due.amount - due.paid, remaining);
    if (applied > 0) run('INSERT INTO allocations VALUES(?,?,?)', result.lastInsertRowid, due.id, applied);
    remaining -= applied;
    if (!remaining) break;
  }
  return { id };
}
function createSale(body) {
  const day = date(body.date, '1900-01-01', today());
  check(get('SELECT id FROM customers WHERE id=?', body.customerId ?? null), 'Elegí un cliente.');
  check(Array.isArray(body.items) && body.items.length > 0 && body.items.length <= 40, 'Agregá al menos un producto.');
  const items = body.items.map(item => {
    check(Number.isInteger(item.qty) && item.qty >= 1 && item.qty <= 1000, 'Revisá la cantidad del producto.');
    return { name: word(item.name, 100, 'Perfume'), qty: item.qty, price: cents(item.price), cost: cents(item.cost, 0) };
  });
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
  const style = card(JSON.parse(get('SELECT card FROM settings').card));
  const id = run('INSERT INTO sales(customer_id,date,items,total,card) VALUES(?,?,?,?,?)', body.customerId, day,
    JSON.stringify(items), total, JSON.stringify(style)).lastInsertRowid;
  if (initial) {
    run('INSERT INTO dues(sale_id,date,amount) VALUES(?,?,?)', id, day, initial);
    payment(id, { amount: initial, date: day, method: body.method, note: body.cash ? 'Venta de contado' : 'Prima' });
  }
  for (const row of dues) run('INSERT INTO dues(sale_id,date,amount) VALUES(?,?,?)', id, row.date, row.amount);
  return { id };
}
function reverse(table, body) {
  const row = get(`SELECT * FROM ${table} WHERE id=?`, body.id ?? null);
  check(row && !row.reversed_on, 'El movimiento ya fue revertido o no existe.');
  if (table === 'payments') {
    const later = get('SELECT id FROM payments WHERE sale_id=? AND id>? AND reversed_on IS NULL', row.sale_id, row.id);
    check(!later, 'Revertí primero el abono más reciente de esta tarjeta.');
  }
  run(`UPDATE ${table} SET reversed_on=?,reason=? WHERE id=?`, today(), word(body.reason, 280, 'Motivo'), row.id);
  return { id: row.sale_id ?? row.id };
}
const actions = {
  customer(body) {
    const name = word(body.name, 100, 'Nombre');
    const phone = word(body.phone, 35);
    if (body.id) {
      check(run('UPDATE customers SET name=?,phone=? WHERE id=?', name, phone, body.id).changes, 'El cliente no existe.');
      return { id: body.id };
    }
    return { id: run('INSERT INTO customers(name,phone) VALUES(?,?)', name, phone).lastInsertRowid };
  },
  sale: createSale,
  payment: body => payment(body.saleId ?? null, body),
  reversePayment: body => reverse('payments', body),
  reverseExpense: body => reverse('expenses', body),
  expense(body) {
    return { id: run('INSERT INTO expenses(date,concept,amount,method) VALUES(?,?,?,?)', date(body.date, '1900-01-01', today()),
      word(body.concept, 120, 'Concepto'), cents(body.amount), method(body.method)).lastInsertRowid };
  },
  style(body) {
    check(run('UPDATE sales SET card=? WHERE id=?', JSON.stringify(card(body.card)), body.id ?? null).changes, 'La venta no existe.');
    return { id: body.id };
  },
  settings(body) {
    run('UPDATE settings SET name=?,card=? WHERE id=1', word(body.name, 70, 'Nombre del negocio'), JSON.stringify(card(body.card)));
    return {};
  },
  plan(body) {
    const sale = get('SELECT * FROM sales WHERE id=?', body.id ?? null);
    check(sale, 'La venta no existe.');
    const current = dueRows(sale.id);
    const locked = current.filter(row => get('SELECT 1 FROM allocations WHERE due_id=?', row.id));
    const editable = current.filter(row => !locked.some(fixed => fixed.id === row.id));
    const total = editable.reduce((sum, row) => sum + row.amount, 0);
    check(total > 0 && Array.isArray(body.dues) && body.dues.length > 0 && body.dues.length <= 120, 'No hay cuotas disponibles para reprogramar.');
    let previous = locked.at(-1)?.date ?? sale.date;
    const dues = body.dues.map(row => {
      previous = date(row.date, previous);
      return { date: previous, amount: cents(row.amount) };
    });
    check(dues.reduce((sum, row) => sum + row.amount, 0) === total, 'La suma debe coincidir con el saldo de las cuotas editables.');
    for (const row of editable) run('DELETE FROM dues WHERE id=?', row.id);
    for (const row of dues) run('INSERT INTO dues(sale_id,date,amount) VALUES(?,?,?)', sale.id, row.date, row.amount);
    return { id: sale.id };
  }
};
function snapshot() {
  const settings = get('SELECT name,card FROM settings');
  const payments = all('SELECT * FROM payments ORDER BY date DESC,id DESC');
  return {
    today: today(), demo, settings: { name: settings.name, card: card(JSON.parse(settings.card)) },
    customers: all('SELECT * FROM customers ORDER BY name COLLATE NOCASE'),
    sales: all('SELECT * FROM sales ORDER BY date DESC,id DESC').map(row => {
      const dues = dueRows(row.id).map(due => ({ ...due, locked: Boolean(get('SELECT 1 FROM allocations WHERE due_id=?', due.id)) }));
      return { ...row, items: JSON.parse(row.items), card: card(JSON.parse(row.card)), dues };
    }),
    payments, expenses: all('SELECT * FROM expenses ORDER BY date DESC,id DESC')
  };
}
function transact(action, requestId, body) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const previous = get('SELECT action,result FROM requests WHERE id=?', requestId);
    check(!previous || previous.action === action, 'La solicitud ya fue utilizada.');
    const value = previous ? JSON.parse(previous.result) : actions[action](body);
    if (!previous) run('INSERT INTO requests VALUES(?,?,?)', requestId, action, JSON.stringify(value));
    db.exec('COMMIT');
    return value;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
function offset(days) {
  const value = new Date(today() + 'T12:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
if (demo) {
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
    const customerId = actions.customer({ name, phone: '' }).id;
    createSale({ customerId, date: offset(Math.min(day, due)), items: [{ name: perfume, price: total * 100, qty: 1, cost: total * 55 }],
      initial: initial * 100, method: 'SINPE Móvil',
      dues: [offset(due), offset(due + 14)].map(date => ({ date, amount: (total - initial) * 50 })) });
  }
  actions.expense({ date: offset(-2), concept: 'Empaques y bolsas', amount: 850000, method: 'Efectivo' });
}

const assets = new Map([
  ['/', ['index.html', 'text/html']], ['/app.js', ['app.js', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']], ['/icons.js', ['icons.js', 'text/javascript']]
]);
const token = randomUUID();
const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
const derivePassword = promisify(scrypt);
const sessions = new Map();
const sessionSeconds = 8 * 60 * 60;
let loginAttempts = 0;
let loginWindow = 0;

function sessionId(request) {
  return /(?:^|;\s*)perfumeria_session=([0-9a-f]{64})(?:;|$)/.exec(request.headers.cookie || '')?.[1];
}
function sessionCookie(value, seconds) {
  return `perfumeria_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}`;
}
async function readBody(request, limit) {
  let payload = '';
  for await (const chunk of request.setEncoding('utf8')) {
    payload += chunk;
    check(payload.length <= limit, 'La solicitud es demasiado grande.');
  }
  let body;
  try { body = JSON.parse(payload); } catch { check(false, 'Datos inválidos.'); }
  check(body && typeof body === 'object' && !Array.isArray(body), 'Solicitud inválida.');
  return body;
}
async function authenticate(request, response, path, host) {
  const id = sessionId(request);
  const authenticated = (sessions.get(id) ?? 0) > Date.now();
  const admin = get('SELECT username, salt, password_hash FROM admin WHERE id=1');
  if (request.method === 'GET' && path === '/api/auth') {
    return json(response, 200, { authenticated, setup: !demo && !admin, demo });
  }
  if (request.method !== 'POST' || request.headers.origin !== `http://${host}` ||
      request.headers['content-type'] !== 'application/json') {
    return json(response, 403, { error: 'Recargá la página e intentá de nuevo.' });
  }
  if (path === '/api/auth/logout') {
    sessions.delete(id);
    response.setHeader('Set-Cookie', sessionCookie('', 0));
    return json(response, 200, {});
  }
  if (!['/api/auth/login', '/api/auth/setup', '/api/auth/demo'].includes(path)) {
    return json(response, 404, { error: 'No se encontró la página.' });
  }
  const now = Date.now();
  if (now >= loginWindow) {
    loginWindow = now + 60_000;
    loginAttempts = 0;
  }
  if (++loginAttempts > 8) return json(response, 429, { error: 'Demasiados intentos. Esperá un minuto.' });
  const body = await readBody(request, 4096);
  if (path === '/api/auth/demo') {
    if (!demo) return json(response, 404, { error: 'Demostración no disponible.' });
  } else {
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    check(username.length >= 2 && username.length <= 70 && password.length <= 256, 'Revisá el usuario y la contraseña.');
    if (path === '/api/auth/setup') {
      if (demo || admin) return json(response, 409, { error: 'La cuenta ya está configurada. Recargá la página.' });
      check(password.length >= 12, 'Usá al menos 12 caracteres para la contraseña.');
      const salt = randomBytes(16).toString('hex');
      const hash = await derivePassword(password, salt, 64);
      if (!run('INSERT OR IGNORE INTO admin VALUES(1,?,?,?)', username, salt, hash.toString('hex')).changes) {
        return json(response, 409, { error: 'La cuenta ya está configurada. Recargá la página.' });
      }
    } else {
      const hash = await derivePassword(password, admin?.salt ?? 'unconfigured', 64);
      if (!admin || !timingSafeEqual(hash, Buffer.from(admin.password_hash, 'hex')) || username !== admin.username) {
        return json(response, 401, { error: 'Usuario o contraseña incorrectos.' });
      }
    }
  }
  sessions.delete(id);
  for (const [key, expires] of sessions) if (expires <= now) sessions.delete(key);
  const session = randomBytes(32).toString('hex');
  sessions.set(session, now + sessionSeconds * 1000);
  response.setHeader('Set-Cookie', sessionCookie(session, sessionSeconds));
  return json(response, 200, {});
}
function json(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}
createServer(async (request, response) => {
  try {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const host = request.headers.host;
    if (!allowedHosts.has(host)) return json(response, 403, { error: 'Acceso local únicamente.' });
    const path = new URL(request.url, `http://${host}`).pathname;
    if (request.method === 'GET' && assets.has(path)) {
      const [file, mime] = assets.get(path);
      response.writeHead(200, { 'Content-Type': mime + '; charset=utf-8', 'Cache-Control': 'no-cache' });
      return response.end(readFileSync(new URL('./public/' + file, import.meta.url)));
    }
    if (path === '/api/auth' || path.startsWith('/api/auth/')) return await authenticate(request, response, path, host);
    if (path.startsWith('/api/') && (sessions.get(sessionId(request)) ?? 0) <= Date.now()) {
      return json(response, 401, { error: 'Iniciá sesión para continuar.' });
    }
    if (request.method === 'GET' && path === '/api/state') return json(response, 200, { ...snapshot(), token });
    const action = path.slice('/api/'.length);
    if (request.method !== 'POST' || !path.startsWith('/api/') || !Object.hasOwn(actions, action)) {
      return json(response, 404, { error: 'No se encontró la página.' });
    }
    if (request.headers['x-app-token'] !== token || request.headers.origin !== `http://${host}`) {
      return json(response, 403, { error: 'Recargá la página e intentá de nuevo.' });
    }
    const body = await readBody(request, 500_000);
    check(/^[\da-f-]{36}$/i.test(body.requestId), 'Solicitud inválida.');
    return json(response, 200, transact(action, body.requestId, body));
  } catch (error) {
    if (!error.status) console.error(error);
    if (!response.headersSent) json(response, error.status || 500, { error: error.status ? error.message : 'Ocurrió un error al guardar los datos.' });
  }
}).listen(port, '127.0.0.1', () => console.log(`Perfumería${demo ? ' (demostración)' : ''} · http://127.0.0.1:${port}`));
