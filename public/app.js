import { icon } from './icons.js';

const $ = (selector, root = document) => root.querySelector(selector);
const main = $('#main');
const dialog = $('#dialog');
const context = $('#context');
const workspace = $('#workspace');
const access = $('#access');
const moneyFormat = new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC', maximumFractionDigits: 2 });
const dayFormat = new Intl.DateTimeFormat('es-CR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('es-CR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const weekday = new Intl.DateTimeFormat('es-CR', { weekday: 'short', timeZone: 'UTC' });
const months = new Intl.DateTimeFormat('es-CR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const methods = ['Efectivo', 'SINPE Móvil', 'Transferencia', 'Tarjeta', 'Otro'];
const navigation = [
  ['cobros', 'Cobros', 'wallet'], ['ventas', 'Ventas', 'bag'], ['clientes', 'Clientes', 'people'],
  ['resumen', 'Resumen mensual', 'chart'], ['gastos', 'Gastos', 'card'], ['ajustes', 'Configuración', 'settings']
];
const dueFilters = [['all', 'Todas'], ['late', 'Vencidas'], ['today', 'Para hoy'], ['upcoming', 'Próximas']];
const avatars = ['ash', 'graphite', 'silver', 'stone'];
const initialRoute = () => location.hash.slice(1).split('/');
let snapshot;
let customers;
let sales;
let paymentsBySale;
let pending;
let route = 'cobros';
let recordId;
let selected;
let filters = { q: '', status: 'all', page: 0 };
let days = 7;
let month;
let sortAscending = true;
let navCollapsed = false;
let navOpen = false;
let contextCollapsed = false;
let contextOpen = false;
let toastTimer;
let submitForm;
let busy = false;
let dialogTrigger;
let overlayTrigger;

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const normalized = value => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const sum = (rows, amount) => rows.reduce((total, row) => total + amount(row), 0);
const money = cents => moneyFormat.format(cents / 100);
const cents = value => Math.round(Number(value) * 100);
const dateObject = date => new Date(date + 'T12:00:00Z');
const dateText = (date, format = dayFormat) => format.format(dateObject(date));
const datePlus = (date, days) => {
  const result = dateObject(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
};
const cardNumber = id => String(id).padStart(4, '0');
const balance = sale => sum(sale.dues, due => due.amount - due.paid);
const active = rows => rows.filter(row => !row.reversed_on);
const status = date => date < snapshot.today ? 'late' : date === snapshot.today ? 'today' : 'upcoming';
const statusText = { late: 'Vencida', today: 'Para hoy', upcoming: 'Próxima', paid: 'Pagada' };
const dueStatus = due => due.paid === due.amount ? 'paid' : status(due.date);
const periodLabel = value => dateText(value + '-01', months);
const saleItems = sale => sale.items.map(item => item.name).join(', ');

function button(label, name, action, data = '', kind = 'secondary') {
  return `<button type="button" class="btn ${kind}" data-action="${action}" ${data}>${name ? icon(name, 16) : ''}<span>${label}</span></button>`;
}
function iconButton(label, name, action, data = '') {
  return `<button type="button" class="icon-btn" data-action="${action}" aria-label="${label}" data-tip="${label}" ${data}>${icon(name, 18)}</button>`;
}
function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map(word => [...word][0] ?? '').join('').toUpperCase();
}
function avatar(customer, className = '') {
  return `<span aria-hidden="true" class="avatar ${avatars[customer.id % avatars.length]} ${className}">${escape(initials(customer.name))}</span>`;
}
function badge(key, label = statusText[key]) {
  return `<span class="badge ${key}"><i></i>${escape(label)}</span>`;
}
function empty(title, detail = '', name = 'search') {
  return `<div class="empty"><span class="tile-icon">${icon(name)}</span><strong>${title}</strong>${detail ? `<p>${detail}</p>` : ''}</div>`;
}
function heading(title, caption, actions = '') {
  return `<div class="page-heading"><div><h1>${title}</h1><p>${caption}</p></div>${actions ? `<div class="actions">${actions}</div>` : ''}</div>`;
}
function table(headers, rows, label) {
  return `<div class="table-scroll" tabindex="0" role="region" aria-label="${label}"><table aria-label="${label}"><thead><tr>${headers.map(header => {
    if (typeof header === 'string') return `<th scope="col">${header}</th>`;
    return `<th scope="col" aria-sort="${sortAscending ? 'ascending' : 'descending'}">${header.html}</th>`;
  }).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
}
function toast(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 4200);
}
async function api(path, body, headers = {}) {
  const response = await fetch('/api/' + path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error ?? 'No se pudo completar la solicitud.'), { status: response.status });
  return data;
}
async function refresh() {
  snapshot = await api('state');
  customers = new Map(snapshot.customers.map(customer => [customer.id, customer]));
  sales = new Map(snapshot.sales.map(sale => [sale.id, sale]));
  paymentsBySale = Map.groupBy(snapshot.payments, payment => payment.sale_id);
  pending = snapshot.sales.flatMap(sale => sale.dues.filter(due => due.amount > due.paid)
    .map(due => ({ ...due, sale, customer: customers.get(sale.customer_id), remaining: due.amount - due.paid })))
    .sort((first, second) => first.date.localeCompare(second.date) || first.id - second.id);
  if (!pending.some(due => due.id === selected)) selected = pending[0]?.id;
  month ??= snapshot.today.slice(0, 7);
}
function brand(name = 'Perfumería') {
  return `<span class="brand-mark">${icon('bottle', 22)}</span><strong>${escape(name)}</strong>`;
}
function authScreen(info) {
  snapshot = null;
  workspace.hidden = true;
  workspace.querySelector('#main').replaceChildren();
  context.replaceChildren();
  if (dialog.open) dialog.close();
  access.hidden = false;
  const title = info.setup ? 'Creá tu cuenta' : 'Iniciá sesión';
  access.innerHTML = `<div class="login-shell"><div class="login-art">
    <div class="login-brand">${brand()}</div><div class="bottle-art" aria-hidden="true">${icon('bottle', 172)}</div>
    <div><h2>Tu perfumería,<br>en orden.</h2><p>Control de ventas, cuotas y abonos.</p></div></div>
    <main class="login-content" id="login-main" tabindex="-1"><div class="login-inner"><span class="tile-icon">${icon('lock')}</span><h1>${info.demo ? 'Probá el panel' : title}</h1>
    <p>${info.demo ? 'Explorá los cobros con los datos de demostración.' : info.setup ? 'Configurá la cuenta de administración de esta instalación.' : 'Accedé al panel de gestión de tu perfumería.'}</p>
    <form id="login-form">
    ${info.demo ? '' : `<label>Usuario<input name="username" required minlength="2" maxlength="70" autocomplete="username" spellcheck="false"></label>
      <label>Contraseña<input name="password" type="password" required ${info.setup ? 'minlength="12"' : ''} maxlength="256" autocomplete="${info.setup ? 'new-password' : 'current-password'}">${info.setup ? '<small>Al menos 12 caracteres.</small>' : ''}</label>`}
    ${info.setup && info.setupCode ? '<label>Código de activación<input name="setupCode" type="password" required maxlength="256" autocomplete="off"></label>' : ''}
    <p class="form-error" role="alert"></p>
    <button class="btn primary" type="submit">${info.demo ? 'Entrar a la demo' : info.setup ? 'Crear cuenta' : 'Iniciar sesión'}${icon('arrow', 17)}</button>
    </form></div></main></div>`;
  $('#login-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = $('button[type=submit]', form);
    submit.disabled = true;
    const errorBox = $('.form-error', form);
    errorBox.textContent = '';
    try {
      await api(`auth/${info.demo ? 'demo' : info.setup ? 'setup' : 'login'}`, Object.fromEntries(new FormData(form)));
      location.hash = 'cobros';
      await openWorkspace();
    } catch (error) {
      errorBox.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });
}
async function boot() {
  try {
    const auth = await api('auth');
    if (auth.authenticated) await openWorkspace();
    else authScreen(auth);
  } catch {
    access.innerHTML = `<div class="loading" role="status">No se pudo conectar con el sistema. ${button('Reintentar', '', 'retry')}</div>`;
  }
}
async function openWorkspace() {
  await refresh();
  access.hidden = true;
  access.replaceChildren();
  workspace.hidden = false;
  navigate();
}
function navigate() {
  if (!snapshot) return;
  const [page, id] = initialRoute();
  route = [...navigation.map(([key]) => key), 'tarjeta', 'cliente'].includes(page) ? page : 'cobros';
  recordId = Number(id);
  filters = { q: '', status: 'all', page: 0 };
  navOpen = contextOpen = false;
  render();
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
}
function shell() {
  const current = route === 'tarjeta' ? 'ventas' : route === 'cliente' ? 'clientes' : route;
  const title = navigation.find(([key]) => key === current)[1];
  $('#topbar').innerHTML = `<div class="top-left">${iconButton('Abrir menú', 'menu', 'mobile-nav', 'aria-controls="sidebar"')}
    <a class="brand" href="#cobros">${brand(snapshot.settings.name)}</a>
    <span class="breadcrumb">Gestión <b>/</b> ${title}</span></div>
    <div class="top-right">${snapshot.demo ? '<span class="demo-tag"><i></i><span>Demostración</span></span>' : ''}
    <span class="top-date">${icon('calendar', 16)}${dateText(snapshot.today, fullDate)}</span>
    ${iconButton('Cerrar sesión', 'logout', 'logout')}</div>`;
  const late = pending.filter(due => status(due.date) === 'late').length;
  $('#sidebar').innerHTML = `<div class="aside-head"><span>Espacio de trabajo</span>
    ${iconButton(navCollapsed ? 'Expandir navegación' : 'Colapsar navegación', 'sidebar', 'collapse-nav', `aria-expanded="${!navCollapsed}" aria-controls="navigation"`)}</div>
    <nav id="navigation" aria-label="Secciones">${navigation.map(([key, label, name]) => `<a href="#${key}" aria-label="${label}" data-tip="${label}" ${key === current ? 'aria-current="page"' : ''}>
      ${icon(name, 18)}<span>${label}</span>${key === 'cobros' && late ? `<small aria-label="${late} vencidas">${late}</small>` : ''}</a>`).join('')}</nav>
    <div class="aside-foot"><span class="avatar">AD</span><div><strong>Administración</strong><small>Perfumería</small></div></div>
    <div class="resizer" role="separator" aria-label="Ancho de navegación" aria-orientation="vertical" aria-valuemin="184" aria-valuemax="284" aria-valuenow="${navWidth()}" tabindex="0" data-resize></div>`;
}
function panelVisibility() {
  workspace.classList.toggle('nav-collapsed', navCollapsed);
  workspace.classList.toggle('nav-open', navOpen);
  workspace.classList.toggle('context-enabled', route === 'cobros' && !contextCollapsed);
  workspace.classList.toggle('context-open', contextOpen);
  context.hidden = route !== 'cobros' || (contextCollapsed && !contextOpen);
  $('#scrim').hidden = !navOpen && !contextOpen;
  syncOverlay();
}
function render() {
  shell();
  main.innerHTML = ({
    cobros: dashboard, ventas: salesPage, clientes: customersPage, tarjeta: cardPage,
    cliente: customerPage, resumen: report, gastos: expensesPage, ajustes: settingsPage
  })[route]();
  renderList();
  renderContext();
  panelVisibility();
  positionChart();
}
function positionChart() {
  const chartSlot = $('#chart-slot');
  if (!chartSlot) return;
  const list = $('.dashboard .list-panel');
  if (listFirst.matches && chartSlot.nextElementSibling === list) list.after(chartSlot);
  if (!listFirst.matches && list.nextElementSibling === chartSlot) list.before(chartSlot);
}
function metric(label, amount, note, name, tone) {
  return `<article class="metric ${tone}"><div class="metric-head"><span class="tile-icon">${icon(name, 18)}</span><span>${label}</span></div>
    <strong>${money(amount)}</strong><small>${note}</small></article>`;
}
function chart() {
  const receipts = active(snapshot.payments);
  const totals = new Map();
  receipts.forEach(payment => totals.set(payment.date, (totals.get(payment.date) ?? 0) + payment.amount));
  const start = datePlus(snapshot.today, 1 - days);
  const values = Array.from({ length: days }, (_, index) => {
    const date = datePlus(start, index);
    return { date, amount: totals.get(date) ?? 0 };
  });
  const peak = Math.max(100, ...values.map(value => value.amount));
  const labels = [peak, peak / 2, 0];
  const chartLabel = days === 7 ? weekday : dayFormat;
  return `<section class="panel chart-panel" aria-labelledby="chart-title">
    <div class="panel-head"><div><h2 id="chart-title">Actividad de cobros</h2><p>Abonos recibidos por día</p></div>
    <label class="period"><span class="sr">Período de la gráfica</span><select id="chart-period">
    ${[7, 14, 30].map(value => `<option value="${value}" ${value === days ? 'selected' : ''}>Últimos ${value} días</option>`).join('')}</select></label></div>
    <div class="chart-total"><strong>${money(sum(values, value => value.amount))}</strong><span><i></i> Total cobrado</span></div>
    <div class="plot"><div class="axis" aria-hidden="true">${labels.map(amount => `<span>${moneyFormat.format(Math.round(amount / 100))}</span>`).join('')}</div>
    <div class="plot-inner"><div class="bars">${values.map(({ amount, date }, index) => `
      <div class="bar-slot"><button type="button" class="bar ${date === snapshot.today ? 'current' : ''}" style="--height:${100 * amount / peak}%;--delay:${Math.min(index, 12) * 18}ms" data-tip="${dateText(date)} · ${money(amount)}" aria-label="${dateText(date)}: ${money(amount)}"></button></div>`).join('')}</div>
      <div class="chart-labels">${values.map(({ date }, index) => `<span>${days === 7 || index === 0 || index === days - 1 || index % (days === 14 ? 3 : 7) === 0 ? dateText(date, chartLabel) : ''}</span>`).join('')}</div></div></div>
    </section>`;
}
function search(label) {
  return `<label class="search">${icon('search', 16)}<input id="list-search" type="search" aria-label="${label}" placeholder="${label}…" autocomplete="off"></label>`;
}
function listPanel(title, caption, toolbar = '') {
  return `<section class="panel list-panel"><div class="panel-head"><div><h2>${title}</h2><p>${caption}</p></div></div>
    ${toolbar ? `<div class="list-tools">${toolbar}</div>` : ''}<div id="list-results"></div></section>`;
}
function dashboard() {
  const late = pending.filter(due => status(due.date) === 'late');
  const today = pending.filter(due => status(due.date) === 'today');
  const received = active(snapshot.payments).filter(payment => payment.date.startsWith(snapshot.today.slice(0, 7)));
  const filterButtons = dueFilters.map(([key, label]) => {
    const count = key === 'all' ? pending.length : pending.filter(due => status(due.date) === key).length;
    return `<button type="button" data-action="filter" data-value="${key}" aria-pressed="${filters.status === key}">${label}<span>${count}</span></button>`;
  }).join('');
  return `<div class="dashboard">${heading('Panel de cobros', 'Revisá vencimientos y registrá abonos desde un solo lugar.',
    iconButton('Mostrar detalle', 'sidebar', 'open-context') + button('Registrar abono', 'wallet', 'pick-payment') + button('Nueva venta', 'plus', 'sale', '', 'primary'))}
    <div class="metrics">
      ${metric('Saldo por cobrar', sum(pending, due => due.remaining), countLabel(new Set(pending.map(due => due.sale.id)).size, 'tarjeta con saldo', 'tarjetas con saldo'), 'wallet', 'neutral')}
      ${metric('Saldo vencido', sum(late, due => due.remaining), countLabel(late.length, 'cuota vencida', 'cuotas vencidas'), 'alert', 'coral')}
      ${metric('Vence hoy', sum(today, due => due.remaining), countLabel(today.length, 'cuota para hoy', 'cuotas para hoy'), 'calendar', 'amber')}
      ${metric('Cobrado este mes', sum(received, payment => payment.amount), countLabel(received.length, 'abono recibido', 'abonos recibidos'), 'chart', 'mint')}
    </div>
    <div id="chart-slot">${chart()}</div>
    ${listPanel('Vencimientos', 'Cuotas pendientes por fecha de vencimiento.', `<div class="filters" aria-label="Filtrar por estado">${filterButtons}</div>${search('Buscar cliente o perfume')}`)}
    </div>`;
}
function countLabel(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}
function paginate(rows, renderer, headers, label, noResults) {
  if (!rows.length) return empty(noResults, filters.q ? 'Probá con otra búsqueda.' : '');
  const limit = 20;
  const pages = Math.ceil(rows.length / limit);
  filters.page = Math.min(filters.page, pages - 1);
  const start = limit * filters.page;
  return table(headers, rows.slice(start, start + limit).map(renderer).join(''), label) + `
    <div class="table-footer"><span>${start + 1}–${Math.min(start + limit, rows.length)} de ${rows.length}</span>
    ${pages > 1 ? `<div class="actions">${button('Anterior', '', 'page', 'data-value="-1"' + (filters.page ? '' : ' disabled'))}
    ${button('Siguiente', '', 'page', 'data-value="1"' + (filters.page + 1 < pages ? '' : ' disabled'))}</div>` : ''}</div>`;
}
function matches(...values) {
  return normalized(values.join(' ')).includes(normalized(filters.q.trim()));
}
function dueRows() {
  const rows = pending.filter(due => (filters.status === 'all' || status(due.date) === filters.status) &&
    matches(due.customer.name, saleItems(due.sale), cardNumber(due.sale.id)));
  return paginate(sortAscending ? rows : rows.reverse(), due => `<tr class="${due.id === selected ? 'selected' : ''}">
    <td><button type="button" class="client-button" data-action="select-due" data-id="${due.id}" aria-pressed="${due.id === selected}">
      ${avatar(due.customer)}<span><strong>${escape(due.customer.name)}</strong><small>${escape(saleItems(due.sale))}</small></span></button></td>
    <td>${dateText(due.date)}</td><td>${badge(status(due.date))}</td><td class="amount">${money(due.remaining)}</td>
    <td>${iconButton('Registrar abono', 'plus', 'payment', `data-id="${due.sale.id}" data-due="${due.id}"`)}</td></tr>`,
    ['Cliente / perfume', { html: `<button class="sort" type="button" data-action="sort">Vence ${icon(sortAscending ? 'down' : 'up', 13)}</button>` },
      'Estado', 'Pendiente', '<span class="sr">Acciones</span>'], 'Vencimientos', 'No hay cuotas pendientes con estos filtros.');
}
function salesPage() {
  return heading('Ventas', 'Consultá tus ventas de contado y a crédito.', button('Nueva venta', 'plus', 'sale', '', 'primary')) +
    listPanel('Historial de ventas', 'Cada venta incluye su tarjeta de cobro.', search('Buscar cliente o perfume') +
    `<label><span class="sr">Estado de la venta</span><select id="list-status"><option value="all">Todas las ventas</option><option value="open">Con saldo</option><option value="paid">Pagadas</option></select></label>`);
}
function salesRows() {
  const rows = snapshot.sales.filter(sale => matches(customers.get(sale.customer_id).name, saleItems(sale), cardNumber(sale.id)) &&
    (filters.status === 'all' || (filters.status === 'open' ? balance(sale) > 0 : balance(sale) === 0)));
  return paginate(rows, saleRow, ['Cliente / perfume', 'Fecha', 'Total', 'Saldo', 'Tarjeta'], 'Ventas', 'No hay ventas con estos filtros.');
}
function saleRow(sale) {
  const customer = customers.get(sale.customer_id);
  return `<tr><td><div class="person">${avatar(customer)}<span><strong>${escape(customer.name)}</strong><small>${escape(saleItems(sale))}</small></span></div></td>
    <td>${dateText(sale.date, fullDate)}</td><td class="amount">${money(sale.total)}</td><td class="amount">${money(balance(sale))}</td>
    <td><a class="text-link" href="#tarjeta/${sale.id}">#${cardNumber(sale.id)} ${icon('external', 14)}</a></td></tr>`;
}
function customersPage() {
  return heading('Clientes', 'Consultá contactos, tarjetas y saldos por cliente.', button('Nuevo cliente', 'plus', 'customer', '', 'primary')) +
    listPanel('Directorio', 'Clientes de la perfumería.', search('Buscar nombre o teléfono'));
}
function customerRows() {
  const grouped = Map.groupBy(snapshot.sales, sale => sale.customer_id);
  return paginate(snapshot.customers.filter(customer => matches(customer.name, customer.phone)), customer => {
    const customerSales = grouped.get(customer.id) ?? [];
    return `<tr><td><a class="person text-link" href="#cliente/${customer.id}">${avatar(customer)}<strong>${escape(customer.name)}</strong></a></td>
    <td>${escape(customer.phone || '—')}</td><td>${customerSales.length}</td><td class="amount">${money(sum(customerSales, balance))}</td>
    <td>${iconButton('Editar cliente', 'edit', 'customer', `data-id="${customer.id}"`)}</td></tr>`;
  }, ['Cliente', 'Teléfono', 'Tarjetas', 'Saldo total', '<span class="sr">Acciones</span>'], 'Clientes', 'No hay clientes con estos filtros.');
}
function customerPage() {
  const customer = customers.get(recordId);
  if (!customer) return missing('clientes', 'clientes');
  const rows = snapshot.sales.filter(sale => sale.customer_id === customer.id);
  return `<a class="back" href="#clientes">${icon('back', 16)} Clientes</a>
    ${heading(escape(customer.name), customer.phone ? escape(customer.phone) : 'Sin teléfono registrado.',
      button('Editar cliente', 'edit', 'customer', `data-id="${customer.id}"`) +
      button('Nueva venta', 'plus', 'sale', `data-id="${customer.id}"`, 'primary'))}
    <div class="metrics compact">${metric('Saldo total', sum(rows, balance), `${rows.filter(sale => balance(sale)).length} tarjetas pendientes`, 'wallet', 'neutral')}</div>
    <section class="panel"><div class="panel-head"><h2>Tarjetas del cliente</h2></div>
    ${rows.length ? table(['Cliente / perfume', 'Fecha', 'Total', 'Saldo', 'Tarjeta'], rows.map(saleRow).join(''), 'Tarjetas del cliente') :
      empty('Todavía no tiene ventas.', '', 'bag')}</section>`;
}
function missing(page, label) {
  return `<a class="back" href="#${page}">${icon('back', 16)} Volver a ${label}</a>${empty('No se encontró el registro.')}`;
}
function reminder(due) {
  let phone = due.customer.phone.replace(/\D/g, '');
  if (phone.length === 8) phone = '506' + phone;
  if (!/^[1-9]\d{7,14}$/.test(phone)) return '';
  const message = `Hola, ${due.customer.name}. Te escribo de ${snapshot.settings.name} por la cuota de ${money(due.remaining)} con fecha ${dateText(due.date, fullDate)} (tarjeta #${cardNumber(due.sale.id)}). ¡Gracias!`;
  return `<a class="btn secondary" rel="noopener noreferrer" target="_blank" href="https://wa.me/${phone}?text=${encodeURIComponent(message).replace(/'/g, '%27')}">${icon('message', 16)} Preparar WhatsApp</a>`;
}
function renderContext() {
  if (route !== 'cobros') {
    context.replaceChildren();
    return;
  }
  const due = pending.find(row => row.id === selected);
  const first = pending.filter(row => row.date <= snapshot.today).slice(0, 4);
  const applied = due ? 100 * (due.sale.total - balance(due.sale)) / due.sale.total : 0;
  context.innerHTML = `<div class="context-head"><div>${icon('card', 18)}<h2>Detalle del cobro</h2></div>
    ${iconButton('Cerrar detalle', 'close', 'close-context')}</div>
    ${due ? `<article class="due-detail">
      <div class="context-person">${avatar(due.customer, 'large')}<div><strong>${escape(due.customer.name)}</strong><small>Tarjeta #${cardNumber(due.sale.id)}</small></div></div>
      <p class="detail-item">${escape(saleItems(due.sale))}</p>
      <div class="detail-money"><span>Cuota pendiente</span><strong>${money(due.remaining)}</strong><div>${badge(status(due.date))}
      <span>${dateText(due.date, fullDate)}</span></div></div>
      <div class="progress-label"><span>Pagado de la venta</span><b>${Math.floor(applied)} %</b></div>
      <progress aria-label="Pagado de la venta" max="100" value="${applied}"></progress>
      <div class="detail-actions">${button('Registrar abono', 'plus', 'payment', `data-id="${due.sale.id}" data-due="${due.id}"`, 'primary')}
      <a class="btn secondary" href="#tarjeta/${due.sale.id}">${icon('external', 16)} Ver tarjeta</a>
      ${reminder(due) || `<a class="text-link contact-link" href="#cliente/${due.customer.id}">Ver contacto ${icon('arrow', 14)}</a>`}</div>
    </article>` : empty('Todo al día', 'Las próximas cuotas aparecerán acá.', 'check')}
    <div class="priority"><h3>Requieren atención</h3>
    ${first.length ? first.map(row => `<button class="priority-row" type="button" data-action="select-due" data-id="${row.id}">
      <span class="priority-dot ${status(row.date)}"></span><span><strong>${escape(row.customer.name)}</strong><small>${dateText(row.date)}</small></span>
      <b>${money(row.remaining)}</b></button>`).join('') : '<p>Sin cuotas vencidas ni por vencer hoy.</p>'}</div>`;
}
function cardPage() {
  const sale = sales.get(recordId);
  if (!sale) return missing('ventas', 'ventas');
  const customer = customers.get(sale.customer_id);
  const payments = paymentsBySale.get(sale.id) ?? [];
  const due = pending.find(row => row.sale.id === sale.id);
  const latest = active(payments)[0];
  const currentStyle = sale.card;
  const initial = payments.find(payment => payment.note === 'Prima' || payment.note === 'Venta de contado');
  return `<a class="back" href="#ventas">${icon('back', 16)} Ventas</a>${heading('Tarjeta #' + cardNumber(sale.id), escape(customer.name) + ' · ' + dateText(sale.date, fullDate),
    button('Imprimir / PDF', 'print', 'print') + button('Personalizar', 'edit', 'style', `data-id="${sale.id}"`) +
    (balance(sale) ? button('Registrar abono', 'plus', 'payment', `data-id="${sale.id}"`, 'primary') : ''))}
    <div id="print-card"><article class="collection-card ${escape(currentStyle.layout)}" style="--card-color:${escape(currentStyle.color)};--card-text:${escape(currentStyle.textColor)}">
      <header>${currentStyle.logo ? `<img src="${escape(currentStyle.logo)}" width="52" height="52" alt="Logo de la perfumería">` : icon('bottle', 28)}
      <div><p>${escape(snapshot.settings.name)} · #${cardNumber(sale.id)}</p><h2>${escape(currentStyle.title)}</h2></div></header>
      <div class="card-body"><h3>${escape(customer.name)}</h3><p>${dateText(sale.date, fullDate)}${customer.phone && currentStyle.showPhone ? ' · ' + escape(customer.phone) : ''}</p>
      <dl class="card-money"><div><dt>Total</dt><dd>${money(sale.total)}</dd></div><div><dt>Prima / contado</dt><dd>${money(initial && !initial.reversed_on ? initial.amount : 0)}</dd></div>
      <div><dt>Pagado</dt><dd>${money(sale.total - balance(sale))}</dd></div><div><dt>Saldo</dt><dd>${money(balance(sale))}</dd></div></dl>
      ${currentStyle.showItems ? `<ul class="product-list">${sale.items.map(item => `<li><span>${item.qty} × ${escape(item.name)}</span><strong>${money(item.price * item.qty)}</strong></li>`).join('')}</ul>` : ''}
      ${currentStyle.note ? `<p class="card-note">${escape(currentStyle.note)}</p>` : ''}</div></article>
      <section class="panel card-section"><div class="panel-head"><h2>Cuotas</h2><div class="actions no-print">${due ? reminder(due) : ''}
      ${sale.dues.some(row => !row.locked) ? button('Reprogramar', 'calendar', 'plan', `data-id="${sale.id}"`) : ''}</div></div>
      ${table(['Fecha', 'Cuota', 'Pagado', 'Pendiente', 'Estado'], sale.dues.map(row => `<tr><td>${dateText(row.date, fullDate)}</td><td>${money(row.amount)}</td>
      <td>${money(row.paid)}</td><td>${money(row.amount - row.paid)}</td><td>${badge(dueStatus(row))}</td></tr>`).join(''), 'Cuotas')}</section>
      <section class="panel card-section"><div class="panel-head"><h2>Historial de abonos</h2></div>
      ${payments.length ? table(['Fecha', 'Medio y nota', 'Monto', 'Estado', '<span class="sr">Acciones</span>'],
      payments.map(payment => `<tr><td>${dateText(payment.date, fullDate)}</td><td><span>${escape(payment.method)}</span>
      <small>${escape(payment.reversed_on ? payment.reason : payment.note)}</small></td><td class="amount">${money(payment.amount)}</td>
      <td>${badge(payment.reversed_on ? 'late' : 'paid', payment.reversed_on ? 'Revertido' : 'Aplicado')}</td>
      <td class="no-print">${latest?.id === payment.id ? button('Revertir', '', 'reversePayment', `data-id="${payment.id}"`) : ''}</td></tr>`).join(''), 'Abonos') : empty('Todavía no hay abonos.', '', 'wallet')}</section></div>`;
}
function expensesPage() {
  return heading('Gastos', 'Registrá los gastos de la perfumería.', button('Nuevo gasto', 'plus', 'expense', '', 'primary')) +
    listPanel('Movimientos', 'Historial de gastos y reversiones.', search('Buscar concepto'));
}
function expenseRows() {
  return paginate(snapshot.expenses.filter(row => matches(row.concept, row.method)), row => `<tr>
    <td><strong>${escape(row.concept)}</strong><small>${escape(row.reason)}</small></td><td>${dateText(row.date, fullDate)}</td>
    <td>${escape(row.method)}</td><td class="amount">${money(row.amount)}</td><td>${badge(row.reversed_on ? 'late' : 'paid', row.reversed_on ? 'Revertido' : 'Registrado')}</td>
    <td>${row.reversed_on ? '' : button('Revertir', '', 'reverseExpense', `data-id="${row.id}"`)}</td></tr>`,
    ['Concepto', 'Fecha', 'Medio', 'Monto', 'Estado', '<span class="sr">Acciones</span>'], 'Gastos', 'No hay gastos con estos filtros.');
}
function report() {
  const inMonth = row => row.date.startsWith(month);
  const collected = active(snapshot.payments).filter(inMonth);
  const expenses = active(snapshot.expenses).filter(inMonth);
  const sold = snapshot.sales.filter(inMonth);
  const open = pending.filter(inMonth);
  return heading('Resumen mensual', 'Consultá ventas, cobros efectivos y cuotas pendientes por mes.',
      `<label class="period"><span class="sr">Mes del resumen</span><input id="report-month" type="month" value="${escape(month)}"></label>`) +
    `<div class="metrics">
      ${metric('Ventas', sum(sold, sale => sale.total), `${sold.length} ventas registradas`, 'bag', 'neutral')}
      ${metric('Cobrado', sum(collected, payment => payment.amount), `${collected.length} abonos efectivos`, 'wallet', 'mint')}
      ${metric('Cuotas pendientes del mes', sum(open, due => due.remaining), `${open.length} cuotas con saldo`, 'calendar', 'amber')}
      ${metric('Gastos', sum(expenses, row => row.amount), `${expenses.length} gastos activos`, 'card', 'coral')}
    </div>
    <section class="panel"><div class="panel-head"><div><h2>Cobros por medio de pago</h2><p>${escape(periodLabel(month))}</p></div></div>
    ${collected.length ? table(['Medio', 'Abonos', 'Total cobrado'], [...Map.groupBy(collected, row => row.method)].map(([method, rows]) =>
      `<tr><td>${escape(method)}</td><td>${rows.length}</td><td class="amount">${money(sum(rows, row => row.amount))}</td></tr>`).join(''), 'Cobros por medio') :
      empty('No hay cobros en este mes.', '', 'wallet')}</section>`;
}
function settingsPage() {
  return heading('Configuración', 'Administrá la identidad de tu perfumería y el diseño de las tarjetas nuevas.') +
    `<section class="panel settings-panel"><div class="panel-head"><h2>Negocio y tarjetas de cobro</h2></div>
    <div class="settings-summary"><div>${brand(snapshot.settings.name)}</div><p>Diseño predeterminado: ${escape(snapshot.settings.card.title)}</p>
    ${button('Editar configuración', 'edit', 'settings')}</div></section>`;
}
function renderList() {
  const target = $('#list-results');
  if (!target) return;
  target.innerHTML = ({ cobros: dueRows, ventas: salesRows, clientes: customerRows, gastos: expenseRows })[route]();
}

function field(label, name, type = 'text', value = '', attrs = '') {
  return `<label>${label}<input name="${name}" type="${type}" value="${escape(value)}" ${attrs}></label>`;
}
function selectField(label, name, options, selectedValue) {
  return `<label>${label}<select name="${name}" required>${options.map(([value, text]) =>
    `<option value="${escape(value)}" ${String(value) === String(selectedValue) ? 'selected' : ''}>${escape(text)}</option>`).join('')}</select></label>`;
}
function textarea(label, name, max, value = '', required = false) {
  return `<label>${label}<textarea name="${name}" maxlength="${max}" ${required ? 'required' : ''}>${escape(value)}</textarea></label>`;
}
function amountField(label, name, amount, { min = 0.01, max } = {}) {
  return field(label, name, 'number', amount == null ? '' : amount / 100,
    `min="${min}" max="${max ?? 1_000_000_000}" step="0.01" inputmode="decimal" required`);
}
const methodField = () => selectField('Medio de pago', 'method', methods.map(method => [method, method]), 'SINPE Móvil');
const formObject = form => Object.fromEntries(new FormData(form));

function modal(title, body, submitLabel, handler, wide = false) {
  if (!dialog.open) dialogTrigger = document.activeElement;
  submitForm = handler;
  dialog.classList.toggle('wide', wide);
  dialog.innerHTML = `<form id="dialog-form" autocomplete="off"><div class="dialog-head"><h2 id="dialog-title">${title}</h2>
    ${iconButton('Cerrar', 'close', 'close-dialog')}</div><div class="dialog-body">${body}<p class="form-error" role="alert"></p></div>
    <div class="dialog-actions">${button('Cancelar', '', 'close-dialog')}
    ${submitLabel ? `<button type="submit" class="btn primary">${submitLabel}</button>` : ''}</div></form>`;
  if (!dialog.open) dialog.showModal();
  if (submitLabel) $('button[type=submit]', dialog).addEventListener('click', () => {
    $('.form-error', dialog).textContent = '';
  });
}
async function save(action, body, feedback, onSaved) {
  const fingerprint = JSON.stringify({ action, body });
  const form = $('#dialog-form');
  if (form.dataset.fingerprint !== fingerprint) {
    form.dataset.fingerprint = fingerprint;
    form.dataset.requestId = crypto.randomUUID();
  }
  const result = await api(action, { ...body, requestId: form.dataset.requestId }, { 'x-app-token': snapshot.token });
  await refresh();
  dialog.close();
  render();
  main.focus({ preventScroll: true });
  toast(feedback);
  onSaved?.(result);
}
function customerForm(id, continueSale = false) {
  const customer = customers.get(id);
  modal(customer ? 'Editar cliente' : 'Nuevo cliente', `
    ${field('Nombre', 'name', 'text', customer?.name, 'required maxlength="100" autocomplete="name"')}
    ${field('Teléfono', 'phone', 'tel', customer?.phone, 'maxlength="35" autocomplete="tel"')}`,
  'Guardar cliente', form => save('customer', { ...formObject(form), id: customer?.id }, 'Cliente guardado.',
    continueSale ? result => saleForm(result.id) : undefined));
}
function paymentPicker() {
  const open = snapshot.sales.filter(sale => balance(sale));
  if (!open.length) {
    modal('Registrar abono', empty('No hay tarjetas con saldo.', 'Las ventas a crédito aparecerán acá.', 'wallet'));
    return;
  }
  modal('Elegí la tarjeta', selectField('Tarjeta con saldo', 'saleId', open.map(sale => [
    sale.id, `#${cardNumber(sale.id)} · ${customers.get(sale.customer_id).name} · ${money(balance(sale))}`
  ])), 'Continuar', form => paymentForm(Number(form.elements.saleId.value)));
}
function paymentForm(id, dueId) {
  const sale = sales.get(id);
  const amount = balance(sale);
  const due = pending.find(row => row.id === dueId);
  if (!amount) return;
  modal('Registrar abono', `<div class="form-summary"><span>${escape(customers.get(sale.customer_id).name)} · #${cardNumber(id)}</span><strong>${money(amount)} pendientes</strong></div>
    <div class="fields">${amountField('Monto en colones', 'amount', due?.remaining ?? amount, { max: amount / 100 })}
    ${methodField()}${field('Fecha', 'date', 'date', snapshot.today, `required min="${sale.date}" max="${snapshot.today}"`)}</div>
    <p class="help">El abono se aplica primero a la cuota pendiente más antigua.</p>
    ${textarea('Nota (opcional)', 'note', 280)}`, 'Guardar abono', form => {
    const body = formObject(form);
    return save('payment', { ...body, saleId: id, amount: cents(body.amount) }, 'Abono registrado.');
  });
}
function productRow() {
  return `<div class="product-edit">
    ${field('Perfume', 'itemName', 'text', '', 'required maxlength="100"')}
    ${field('Cantidad', 'qty', 'number', 1, 'required min="1" max="1000" step="1"')}
    ${amountField('Precio unitario', 'price')}
    ${amountField('Costo unitario', 'cost', 0, { min: 0 })}
    ${iconButton('Quitar perfume', 'close', 'remove-row')}</div>`;
}
function editableDue(date, amount, minimum) {
  return `<div class="due-edit">
    ${field('Fecha de la cuota', 'dueDate', 'date', date, `required min="${minimum}"`)}
    ${amountField('Monto de la cuota', 'dueAmount', amount)}
    ${iconButton('Quitar cuota', 'close', 'remove-row')}</div>`;
}
function installmentGenerator() {
  return `<div class="generator fields">
    ${field('Número de cuotas', 'count', 'number', 2, 'min="1" max="120" step="1"')}
    ${selectField('Frecuencia', 'interval', [[7, 'Semanal'], [14, 'Cada 14 días'], [15, 'Cada 15 días'], [30, 'Cada 30 días']], 14)}
    ${field('Primera cuota', 'firstDate', 'date', datePlus(snapshot.today, 14))}
    ${button('Generar cuotas', 'calendar', 'generate')}${button('Agregar cuota', 'plus', 'add-due')}
  </div><div id="editable-dues"></div>`;
}
function getProducts(form) {
  const body = new FormData(form);
  const quantities = body.getAll('qty');
  const prices = body.getAll('price');
  const costs = body.getAll('cost');
  return body.getAll('itemName').map((name, index) => ({
    name, qty: Number(quantities[index]), price: cents(prices[index]), cost: cents(costs[index])
  }));
}
function formDues(form) {
  const data = new FormData(form);
  const amounts = data.getAll('dueAmount');
  return data.getAll('dueDate').map((date, index) => ({ date, amount: cents(amounts[index]) }));
}
function saleTotal(form) {
  return sum(getProducts(form), item => item.price * item.qty);
}
function saleForm(customerId) {
  if (!snapshot.customers.length) {
    customerForm(undefined, true);
    return;
  }
  const choices = [['', 'Elegí un cliente'], ...snapshot.customers.map(customer => [customer.id, customer.name])];
  modal('Nueva venta', `<div id="sale-form-fields"><div class="form-stack">
    <div class="fields">${selectField('Cliente', 'customerId', choices, customerId ?? '')}
    ${field('Fecha de venta', 'date', 'date', snapshot.today, `required min="1900-01-01" max="${snapshot.today}"`)}</div>
    <fieldset><legend>Perfumes</legend><div id="products">${productRow()}</div>${button('Agregar perfume', 'plus', 'add-product')}</fieldset>
    <fieldset><legend>Forma de pago</legend><div class="fields three">
      ${selectField('Tipo de venta', 'saleType', [['cash', 'Contado'], ['credit', 'Crédito']], 'credit')}
      <div id="initial-field">${amountField('Prima', 'initial', 0, { min: 0 })}</div>
      ${methodField()}</div></fieldset>
    <fieldset id="installments"><legend>Plan de cuotas</legend>${installmentGenerator()}</fieldset>
    <div class="form-summary three" id="sale-totals"></div></div></div>`, 'Guardar venta', form => {
    const body = formObject(form);
    const cash = body.saleType === 'cash';
    const total = saleTotal(form);
    const initial = cash ? total : cents(body.initial);
    const dues = cash ? [] : formDues(form);
    if (initial > total) throw new Error('La prima supera el total de la venta.');
    if (sum(dues, row => row.amount) !== total - initial) throw new Error('La suma de las cuotas debe coincidir con el saldo. Revisá los montos o generá el plan.');
    return save('sale', { customerId: Number(body.customerId), date: body.date, items: getProducts(form),
      cash, initial, method: body.method, dues }, 'Venta registrada.', result => { location.hash = `tarjeta/${result.id}`; });
  }, true);
  updateFormSummary();
}
function updateFormSummary() {
  const form = $('#dialog-form');
  if (!form) return;
  if ($('#sale-totals', form)) {
    const cash = form.elements.saleType.value === 'cash';
    const total = saleTotal(form);
    const initial = cash ? total : cents(form.elements.initial.value);
    $('#initial-field', form).hidden = cash;
    form.elements.initial.disabled = cash;
    $('#installments', form).hidden = cash;
    $('#installments', form).disabled = cash;
    $('#sale-totals', form).innerHTML = `<span>Total <strong>${money(total)}</strong></span><span>Saldo a financiar
      <strong>${money(total - initial)}</strong></span><span>En cuotas <strong>${money(cash ? 0 : sum(formDues(form), row => row.amount))}</strong></span>`;
  }
  if ($('#plan-totals', form)) $('#plan-amount').textContent = money(sum(formDues(form), row => row.amount));
}
function planForm(id) {
  const sale = sales.get(id);
  const editable = sale.dues.filter(row => !row.locked);
  const fixed = sale.dues.filter(row => row.locked);
  const earliest = fixed.at(-1)?.date ?? sale.date;
  const target = sum(editable, row => row.amount);
  modal('Reprogramar cuotas', `<p class="help">Podés cambiar las cuotas que todavía no tienen abonos aplicados.</p>
    <div id="plan-form" data-min="${earliest}"><div id="editable-dues">${editable.map(row => editableDue(row.date, row.amount, earliest)).join('')}</div>
    ${button('Agregar cuota', 'plus', 'add-due')}</div><div class="form-summary" id="plan-totals">
    <span>Saldo a distribuir <strong>${money(target)}</strong></span><span>En cuotas <strong id="plan-amount"></strong></span></div>`,
  'Guardar plan', form => {
    const dues = formDues(form);
    if (sum(dues, row => row.amount) !== target) throw new Error('La suma de las cuotas debe coincidir con el saldo a distribuir.');
    return save('plan', { id, dues }, 'Plan actualizado.');
  });
  updateFormSummary();
}
function expenseForm() {
  modal('Nuevo gasto', `${field('Concepto', 'concept', 'text', '', 'required maxlength="120"')}
    <div class="fields">${amountField('Monto en colones', 'amount')}${methodField()}
    ${field('Fecha', 'date', 'date', snapshot.today, `required min="1900-01-01" max="${snapshot.today}"`)}</div>`,
  'Guardar gasto', form => {
    const body = formObject(form);
    return save('expense', { ...body, amount: cents(body.amount) }, 'Gasto registrado.');
  });
}
function reverseForm(action, id) {
  const payment = action === 'reversePayment';
  const row = (payment ? snapshot.payments : snapshot.expenses).find(row => row.id === id);
  if (!row) return;
  modal(payment ? 'Revertir abono' : 'Revertir gasto', `<p>Vas a revertir este movimiento por <strong>${money(row.amount)}</strong>.</p>
    ${textarea('Motivo de la reversión', 'reason', 280, '', true)}`, 'Confirmar reversión',
  form => save(action, { id, reason: form.elements.reason.value }, 'Movimiento revertido.'));
}
function colorFields(card) {
  return `${field('Título de tarjeta', 'title', 'text', card.title, 'maxlength="80"')}
    <div class="fields three">${field('Color principal', 'color', 'color', card.color)}
    ${field('Color del texto', 'textColor', 'color', card.textColor)}
    ${selectField('Estilo', 'layout', [['band', 'Franja'], ['outline', 'Contorno'], ['solid', 'Completo']], card.layout)}</div>
    ${textarea('Nota de la tarjeta', 'note', 400, card.note)}
    <label>Logo<input name="logo" type="file" accept="image/png,image/jpeg,image/webp"><small>PNG, JPG o WebP de hasta 290 KB.</small></label>
    ${card.logo ? '<label class="check"><input type="checkbox" name="removeLogo"> Quitar logo actual</label>' : ''}
    <div class="fields"><label class="check"><input type="checkbox" name="showPhone" ${card.showPhone ? 'checked' : ''}> Mostrar teléfono</label>
    <label class="check"><input type="checkbox" name="showItems" ${card.showItems ? 'checked' : ''}> Mostrar perfumes</label></div>`;
}
function styleForm(id) {
  const isSale = Boolean(id);
  const card = isSale ? sales.get(id).card : snapshot.settings.card;
  modal(isSale ? 'Personalizar tarjeta' : 'Configuración del negocio',
    (isSale ? '' : field('Nombre del negocio', 'name', 'text', snapshot.settings.name, 'required maxlength="70"')) +
    colorFields(card), 'Guardar cambios', async form => {
    const values = formObject(form);
    const file = form.elements.logo.files[0];
    let logo = values.removeLogo ? '' : card.logo;
    if (file) {
      if (file.size > 290_000 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
        throw new Error('Elegí un logo PNG, JPG o WebP de hasta 290 KB.');
      }
      logo = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('No se pudo leer el logo.'));
        reader.readAsDataURL(file);
      });
    }
    const { name, title, color, textColor, note, layout } = values;
    return save(isSale ? 'style' : 'settings', { name, id, card: {
      title, color, textColor, note, layout, logo, showPhone: Boolean(values.showPhone), showItems: Boolean(values.showItems)
    } }, 'Cambios guardados.');
  });
}
function addDue() {
  const form = $('#dialog-form');
  const minimum = $('#plan-form', form)?.dataset.min ?? form.elements.date.value;
  const target = $('#editable-dues', form);
  if (target.children.length >= 120) return toast('El plan admite hasta 120 cuotas.');
  target.insertAdjacentHTML('beforeend', editableDue(datePlus(formDues(form).at(-1)?.date || minimum || snapshot.today, 14), undefined, minimum));
  target.lastElementChild.querySelector('input').focus();
  updateFormSummary();
}
function generateDues() {
  const form = $('#dialog-form');
  const count = Number(form.elements.count.value);
  const interval = Number(form.elements.interval.value);
  const first = form.elements.firstDate.value;
  const remaining = saleTotal(form) - cents(form.elements.initial.value);
  const target = $('#editable-dues', form);
  const error = $('.form-error', form);
  error.textContent = '';
  if (!Number.isInteger(count) || count < 1 || count > 120 || !first || !form.elements.date.value ||
      first < form.elements.date.value || remaining < count) {
    error.textContent = 'Revisá las fechas, el número de cuotas y el saldo a financiar.';
    return;
  }
  const amount = Math.floor(remaining / count);
  target.innerHTML = Array.from({ length: count }, (_, index) =>
    editableDue(datePlus(first, index * interval), amount + (index < remaining % count ? 1 : 0), form.elements.date.value)).join('');
  updateFormSummary();
}
const mobileNav = matchMedia('(max-width: 820px)');
const mobileContext = matchMedia('(max-width: 1160px)');
const listFirst = matchMedia('(max-width: 820px), (max-height: 800px)');
function syncOverlay() {
  const overlay = (navOpen && mobileNav.matches) || (contextOpen && mobileContext.matches);
  main.inert = overlay;
  $('#topbar').inert = overlay;
  $('#sidebar').inert = contextOpen && mobileContext.matches || mobileNav.matches && !navOpen;
  document.body.classList.toggle('overlay-open', overlay);
}
function closeOverlay() {
  navOpen = contextOpen = false;
  panelVisibility();
  if (overlayTrigger?.isConnected) overlayTrigger.focus();
}
function showDue(id, trigger) {
  selected = id;
  contextCollapsed = false;
  contextOpen = mobileContext.matches;
  overlayTrigger = trigger;
  renderContext();
  panelVisibility();
  main.querySelectorAll('[data-action=select-due]').forEach(button => {
    const isSelected = Number(button.dataset.id) === selected;
    button.setAttribute('aria-pressed', String(isSelected));
    button.closest('tr').classList.toggle('selected', isSelected);
  });
  if (contextOpen) $('[data-action=close-context]', context).focus();
}
function navWidth() {
  return Number(workspace.style.getPropertyValue('--nav-size').replace('px', '')) || 216;
}
function resizeNav(value, separator) {
  const width = Math.round(Math.max(184, Math.min(284, value)));
  workspace.style.setProperty('--nav-size', width + 'px');
  separator.setAttribute('aria-valuenow', width);
}
let drag;
workspace.addEventListener('pointerdown', event => {
  const separator = event.target.closest('[data-resize]');
  if (!separator || navCollapsed || event.button !== 0) return;
  drag = { id: event.pointerId, x: event.clientX, width: navWidth() };
  separator.setPointerCapture(event.pointerId);
  document.body.classList.add('resizing');
});
workspace.addEventListener('pointermove', event => {
  if (drag?.id === event.pointerId) resizeNav(drag.width + event.clientX - drag.x, event.target);
});
workspace.addEventListener('lostpointercapture', () => {
  drag = null;
  document.body.classList.remove('resizing');
});
workspace.addEventListener('keydown', event => {
  if (event.target.matches('[data-resize]') && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault();
    resizeNav(navWidth() + (event.key === 'ArrowLeft' ? -12 : 12), event.target);
  }
});
mobileNav.addEventListener('change', closeOverlay);
mobileContext.addEventListener('change', closeOverlay);
listFirst.addEventListener('change', positionChart);
$('#scrim').addEventListener('click', closeOverlay);
window.addEventListener('hashchange', navigate);
$('.skip').addEventListener('click', event => {
  event.preventDefault();
  (snapshot ? main : $('#login-main'))?.focus();
});
document.addEventListener('keydown', event => {
  if (!dialog.open && event.key === 'Escape' && (navOpen || contextOpen)) closeOverlay();
  if (event.key !== 'Tab' || dialog.open || (!navOpen && !contextOpen)) return;
  const area = navOpen ? $('#sidebar') : context;
  const items = [...area.querySelectorAll('a[href],button:not([disabled])')].filter(item => item.getClientRects().length);
  const target = event.shiftKey ? items.at(-1) : items[0];
  if (target && (event.target === (event.shiftKey ? items[0] : items.at(-1)) || !area.contains(event.target))) {
    event.preventDefault();
    target.focus();
  }
});
document.addEventListener('input', event => {
  if (event.target.id === 'list-search') {
    filters.q = event.target.value;
    filters.page = 0;
    renderList();
  }
  if (dialog.contains(event.target)) updateFormSummary();
});
document.addEventListener('change', event => {
  const target = event.target;
  if (target.id === 'chart-period') {
    days = Number(target.value);
    $('#chart-slot').innerHTML = chart();
    $('#chart-period').focus();
  }
  if (target.id === 'list-status') {
    filters.status = target.value;
    filters.page = 0;
    renderList();
  }
  if (target.id === 'report-month' && /^\d{4}-\d{2}$/.test(target.value)) {
    month = target.value;
    main.innerHTML = report();
    $('#report-month').focus();
  }
});
dialog.addEventListener('cancel', event => {
  if (busy) event.preventDefault();
});
dialog.addEventListener('close', () => {
  if (!dialog.open && dialogTrigger?.isConnected) dialogTrigger.focus();
});
dialog.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !submitForm) return;
  const form = event.target;
  const submit = $('button[type=submit]', form);
  const error = $('.form-error', form);
  const original = submit.textContent;
  error.textContent = '';
  busy = true;
  submit.disabled = true;
  submit.textContent = 'Guardando…';
  try {
    await submitForm(form);
  } catch (failure) {
    if (failure.status === 401) {
      await boot();
      toast('Tu sesión terminó. Iniciá sesión para continuar.');
    } else error.textContent = failure.message;
  } finally {
    busy = false;
    submit.disabled = false;
    submit.textContent = original;
  }
});
document.addEventListener('click', async event => {
  const navLink = event.target.closest('#navigation a');
  if (navOpen && navLink?.hash === location.hash) closeOverlay();
  const trigger = event.target.closest('[data-action]');
  if (!trigger) return;
  const { action, value } = trigger.dataset;
  const id = Number(trigger.dataset.id);
  if (busy && dialog.contains(trigger)) return;
  switch (action) {
    case 'retry': return boot();
    case 'logout':
      trigger.disabled = true;
      try {
        await api('auth/logout', {});
        await boot();
      } catch (error) {
        toast(error.message);
      } finally {
        trigger.disabled = false;
      }
      return;
    case 'mobile-nav':
      overlayTrigger = trigger;
      navOpen = !navOpen;
      panelVisibility();
      $('#navigation a[aria-current=page]')?.focus();
      return;
    case 'collapse-nav':
      if (mobileNav.matches) return closeOverlay();
      navCollapsed = !navCollapsed;
      shell();
      panelVisibility();
      $('[data-action=collapse-nav]').focus();
      return;
    case 'close-context':
      contextCollapsed = !mobileContext.matches;
      closeOverlay();
      if (!mobileContext.matches) $('[data-action=open-context]')?.focus();
      return;
    case 'open-context': return showDue(selected, trigger);
    case 'close-dialog': return dialog.close();
    case 'filter':
      filters.status = value;
      filters.page = 0;
      for (const filter of main.querySelectorAll('[data-action=filter]')) filter.setAttribute('aria-pressed', String(filter === trigger));
      return renderList();
    case 'sort':
      sortAscending = !sortAscending;
      filters.page = 0;
      renderList();
      $('[data-action=sort]')?.focus();
      return;
    case 'page':
      filters.page += Number(value);
      renderList();
      $('.table-scroll')?.focus();
      return;
    case 'select-due': return showDue(id, trigger);
    case 'sale': return saleForm(id || undefined);
    case 'customer': return customerForm(id);
    case 'pick-payment': return paymentPicker();
    case 'payment': return paymentForm(id, Number(trigger.dataset.due));
    case 'plan': return planForm(id);
    case 'expense': return expenseForm();
    case 'reversePayment':
    case 'reverseExpense': return reverseForm(action, id);
    case 'settings': return styleForm();
    case 'style': return styleForm(id);
    case 'print': return window.print();
    case 'add-product': {
      const target = $('#products');
      if (target.children.length >= 40) return toast('La venta admite hasta 40 productos.');
      target.insertAdjacentHTML('beforeend', productRow());
      target.lastElementChild.querySelector('input').focus();
      return updateFormSummary();
    }
    case 'remove-row': {
      const row = trigger.parentElement;
      if (row.classList.contains('product-edit') && row.parentElement.children.length === 1) return;
      const focus = row.nextElementSibling?.querySelector('input') ?? row.previousElementSibling?.querySelector('input') ??
        $('[data-action=add-due]', dialog);
      row.remove();
      focus?.focus();
      return updateFormSummary();
    }
    case 'add-due': return addDue();
    case 'generate': return generateDues();
  }
});
boot();
