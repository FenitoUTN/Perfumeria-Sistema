import { icon } from './icons.js';
import { whatsappNumber } from './contact.js';
import { correctedSchedule, saleCorrectionVersion } from './sale-correction.js';

const $ = (selector, root = document) => root.querySelector(selector);
const main = $('#main');
const dialog = $('#dialog');
const context = $('#context');
const workspace = $('#workspace');
const access = $('#access');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const moneyFormat = new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC', maximumFractionDigits: 2 });
const dayFormat = new Intl.DateTimeFormat('es-CR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('es-CR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const noteDate = new Intl.DateTimeFormat('es-CR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Costa_Rica' });
const weekday = new Intl.DateTimeFormat('es-CR', { weekday: 'short', timeZone: 'UTC' });
const months = new Intl.DateTimeFormat('es-CR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const methods = ['Efectivo', 'SINPE Móvil', 'Transferencia', 'Tarjeta', 'Otro'];
const navigation = [
  ['cobros', 'Cobros', 'wallet'], ['clientes', 'Clientes', 'people'], ['ventas', 'Tarjetas', 'card'],
  ['inventario', 'Inventario', 'bottle'],
  ['gastos', 'Gastos', 'card'], ['resumen', 'Resumen mensual', 'chart'], ['ajustes', 'Configuración', 'settings']
];
const mobileSections = ['cobros', 'ventas', 'clientes', 'inventario'];
const cardTabs = [['cuotas', 'Cuotas', 'calendar'], ['abonos', 'Abonos', 'wallet'], ['notas', 'Notas', 'note']];
const dueFilters = [['all', 'Todas'], ['late', 'Vencidas'], ['today', 'Para hoy'], ['week', 'Esta semana'], ['upcoming', 'Próximas']];
const agendaPeriods = [
  ['late', 'Vencidas', 'alert', 'No hay cuotas vencidas.'],
  ['today', 'Para hoy', 'clock', 'No hay cuotas para hoy.'],
  ['week', 'Esta semana', 'calendar', 'No quedan cuotas para esta semana.']
];
const avatars = ['ash', 'graphite', 'silver', 'stone'];
const initialRoute = () => location.hash.slice(1).split('/');
let snapshot;
let customers;
let sales;
let paymentsBySale;
let pending;
let weekEnd;
let route = 'cobros';
let recordId;
let cardTab = 'cuotas';
let cardInfoOpen = false;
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
function matchesDueFilter(due, filter) {
  if (filter === 'all') return true;
  const dueStatus = status(due.date);
  return filter === 'week' ? dueStatus === 'upcoming' && due.date <= weekEnd : dueStatus === filter;
}
const statusText = { late: 'Vencida', today: 'Para hoy', upcoming: 'Próxima', paid: 'Pagada' };
const dueStatus = due => due.paid === due.amount ? 'paid' : status(due.date);
const periodLabel = value => dateText(value + '-01', months);
const saleItems = sale => sale.items.map(item => item.name).join(', ');
const hasFollowupAlert = sale => Boolean(sale.followup?.unreachable || sale.followup?.frequentLate);
const saleFilters = {
  all: () => true,
  open: sale => balance(sale) > 0,
  late: sale => sale.dues.some(due => dueStatus(due) === 'late'),
  alert: hasFollowupAlert,
  paid: sale => balance(sale) === 0
};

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
function followupBadges(sale) {
  const flags = (sale.followup?.unreachable ? badge('unreachable', 'Sin respuesta') : '') +
    (sale.followup?.frequentLate ? badge('frequent-late', 'Atrasos frecuentes') : '');
  return flags ? `<div class="followup-tags">${flags}</div>` : '';
}
function empty(title, detail = '', name = 'search', action = '') {
  return `<div class="empty"><span class="tile-icon">${icon(name)}</span><strong>${title}</strong>${detail ? `<p>${detail}</p>` : ''}${action}</div>`;
}
function heading(title, caption, actions = '') {
  return `<div class="page-heading"><div><h1>${title}</h1>${caption ? `<p>${caption}</p>` : ''}</div>${actions ? `<div class="actions">${actions}</div>` : ''}</div>`;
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
  const dayOfWeek = dateObject(snapshot.today).getUTCDay();
  weekEnd = datePlus(snapshot.today, (7 - dayOfWeek) % 7);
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
function showAccess() {
  snapshot = null;
  workspace.hidden = true;
  main.replaceChildren();
  context.replaceChildren();
  if (dialog.open) dialog.close();
  access.hidden = false;
}
function passwordField(label, name, autocomplete, minLength = 0, help = '') {
  const id = 'login-' + name;
  const subject = name === 'confirmPassword' ? 'confirmación de contraseña' : label.toLowerCase();
  return `<div class="login-field">
    <label for="${id}">${label}</label>
    <div class="login-input login-password">
      <span class="login-input-icon">${icon('lock', 18)}</span>
      <input id="${id}" name="${name}" type="password" required maxlength="256" autocomplete="${autocomplete}"
        ${minLength ? `minlength="${minLength}"` : ''} ${help ? `aria-describedby="${id}-help"` : ''}>
      <button type="button" class="icon-btn password-toggle" data-subject="${subject}" aria-label="Mostrar ${subject}" aria-controls="${id}">${icon('eye', 19)}</button>
    </div>
    ${help ? `<small id="${id}-help">${help}</small>` : ''}
  </div>`;
}
function authScreen(info) {
  showAccess();
  const title = info.demo ? 'Probá el panel' : info.setup ? 'Creá tu cuenta' : 'Iniciá sesión';
  const submitLabel = info.demo ? 'Entrar a la demo' : info.setup ? 'Crear cuenta' : 'Iniciar sesión';
  const inProgress = info.demo ? 'Abriendo el panel…' : info.setup ? 'Creando cuenta…' : 'Iniciando sesión…';
  const description = info.demo ? 'Explorá el sistema con datos de ejemplo.' : info.setup ?
    'Elegí las credenciales con las que vas a administrar la perfumería.' : 'Entrá para administrar tus tarjetas, cobros e inventario.';
  access.innerHTML = `<div class="login-shell"><div class="login-art">
    <img class="login-photo" src="/login-perfume.webp" alt="" width="1120" height="1120" fetchpriority="high" decoding="async">
    <div class="login-brand">${brand()}</div>
    </div>
    <main class="login-content" id="login-main" tabindex="-1" aria-labelledby="login-title"><div class="login-inner">
    <header class="login-heading"><h1 id="login-title">${title}</h1><p>${description}</p></header>
    <form id="login-form" aria-describedby="login-error">
    ${info.demo ? '' : `
      <div class="login-field"><label for="login-username">Usuario o correo electrónico</label>
      <div class="login-input"><span class="login-input-icon">${icon('mail', 18)}</span>
      <input id="login-username" name="username" required minlength="2" maxlength="70" autocomplete="username" autocapitalize="none" spellcheck="false"></div></div>
      ${passwordField('Contraseña', 'password', info.setup ? 'new-password' : 'current-password', info.setup ? 12 : 0,
        info.setup ? 'Usá al menos 12 caracteres.' : '')}
      ${info.setup ? passwordField('Confirmar contraseña', 'confirmPassword', 'new-password', 12) : ''}
      ${info.setup && info.setupCode ? passwordField('Código de activación', 'setupCode', 'off') : ''}`}
    <p id="login-error" class="form-error" role="alert"></p>
    <button class="btn primary login-submit" type="submit"><span>${submitLabel}</span><i class="login-submit-icon" aria-hidden="true">${icon('arrow', 17)}</i></button>
    </form></div></main></div>`;
  const form = $('#login-form');
  const shell = $('.login-shell', access);
  const submit = $('button[type=submit]', form);
  const errorBox = $('#login-error', form);
  $('.login-photo', shell).decode().catch(() => {}).then(() => {
    if (!reduceMotion.matches && shell.isConnected && !form.matches(':focus-within')) shell.classList.add('login-playing');
  });
  form.addEventListener('focusin', () => shell.classList.remove('login-playing'));
  const clearError = () => {
    errorBox.textContent = '';
    for (const input of form.querySelectorAll('[aria-invalid]')) input.removeAttribute('aria-invalid');
  };
  form.addEventListener('input', clearError);
  for (const toggle of form.querySelectorAll('.password-toggle')) {
    const input = document.getElementById(toggle.getAttribute('aria-controls'));
    toggle.addEventListener('click', () => {
      const visible = input.type === 'password';
      input.type = visible ? 'text' : 'password';
      toggle.setAttribute('aria-label', `${visible ? 'Ocultar' : 'Mostrar'} ${toggle.dataset.subject}`);
      toggle.innerHTML = icon(visible ? 'eye-off' : 'eye', 19);
    });
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    clearError();
    const { confirmPassword, ...credentials } = Object.fromEntries(new FormData(form));
    if (info.setup && credentials.password !== confirmPassword) {
      errorBox.textContent = 'Las contraseñas no coinciden.';
      form.elements.confirmPassword.setAttribute('aria-invalid', 'true');
      form.elements.confirmPassword.focus();
      return;
    }
    submit.disabled = true;
    form.setAttribute('aria-busy', 'true');
    $('span', submit).textContent = inProgress;
    try {
      await api(`auth/${info.demo ? 'demo' : info.setup ? 'setup' : 'login'}`, credentials);
      if (!location.hash) history.replaceState(null, '', '#cobros');
      try {
        await openWorkspace();
      } catch {
        accessConnectionError();
      }
    } catch (error) {
      errorBox.textContent = error.message;
      if (error.status === 401 && form.elements.password) {
        form.elements.username.setAttribute('aria-invalid', 'true');
        form.elements.password.setAttribute('aria-invalid', 'true');
        form.elements.password.focus();
        form.elements.password.select();
      }
    } finally {
      $('span', submit).textContent = submitLabel;
      submit.disabled = false;
      form.removeAttribute('aria-busy');
    }
  });
}
function accessConnectionError() {
  showAccess();
  access.innerHTML = `<div class="loading" role="status">No se pudo conectar con el sistema. ${button('Reintentar', '', 'retry')}</div>`;
  $('[data-action=retry]', access).focus();
}
async function boot() {
  try {
    const auth = await api('auth');
    if (auth.authenticated) await openWorkspace();
    else authScreen(auth);
  } catch {
    accessConnectionError();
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
  const [page, id, tab] = initialRoute();
  route = [...navigation.map(([key]) => key), 'tarjeta', 'cliente'].includes(page) ? page : 'cobros';
  recordId = Number(id);
  cardTab = route === 'tarjeta' && cardTabs.some(([key]) => key === tab) ? tab : 'cuotas';
  cardInfoOpen = false;
  filters = { q: '', status: 'all', page: 0 };
  navOpen = contextOpen = false;
  render();
  revealPage();
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
}
function revealPage() {
  const sections = main.querySelectorAll(':scope > :not(.dashboard, .card-view), .dashboard > *, .card-view > :not(#print-card), #print-card > *');
  sections.forEach((section, index) => {
    section.style.setProperty('--section-order', Math.min(index, 4));
    section.classList.add('section-enter');
  });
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
  $('#mobile-navigation').innerHTML = mobileSections.map(section => {
    const [key, label, name] = navigation.find(([key]) => key === section);
    return `<a href="#${key}" ${key === current ? 'aria-current="page"' : ''}>${icon(name, 21)}<span>${label}</span></a>`;
  }).join('');
  const sale = route === 'tarjeta' ? sales.get(recordId) : undefined;
  const remaining = sale ? balance(sale) : 0;
  const mobileAction = $('#mobile-card-action');
  mobileAction.hidden = !remaining;
  mobileAction.innerHTML = remaining ? `<div><small>Saldo pendiente</small><strong>${money(remaining)}</strong></div>
    ${button('Registrar abono', 'plus', 'payment', `data-id="${sale.id}"`, 'primary')}` : '';
  workspace.classList.toggle('has-card-action', remaining > 0);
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
    cliente: customerPage, inventario: inventoryPage, resumen: report, gastos: expensesPage, ajustes: settingsPage
  })[route]();
  renderList();
  panelVisibility();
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
  const total = sum(values, value => value.amount);
  const labels = [peak, peak / 2, 0];
  const chartLabel = days === 7 ? weekday : dayFormat;
  return `<section class="panel chart-panel" aria-labelledby="chart-title">
    <div class="panel-head"><div><h2 id="chart-title">Cobros por día</h2></div>
    <label class="period"><span class="sr">Período de la gráfica</span><select id="chart-period">
    ${[7, 14, 30].map(value => `<option value="${value}" ${value === days ? 'selected' : ''}>Últimos ${value} días</option>`).join('')}</select></label></div>
    ${total ? `<div class="chart-total"><strong>${money(total)}</strong><span><i></i> Total del período</span></div>
    <div class="plot" aria-hidden="true"><div class="axis">${labels.map(amount => `<span>${money(amount)}</span>`).join('')}</div>
    <div class="plot-inner"><div class="bars">${values.map(({ amount, date }, index) => `
      <div class="bar-slot"><span class="bar ${date === snapshot.today ? 'current' : ''}" style="--height:${100 * amount / peak}%;--delay:${Math.min(index, 12) * 18}ms" data-tip="${dateText(date)} · ${money(amount)}"></span></div>`).join('')}</div>
      <div class="chart-labels">${values.map(({ date }, index) => `<span>${days === 7 || index === 0 || index === days - 1 || index % (days === 14 ? 3 : 7) === 0 ? dateText(date, chartLabel) : ''}</span>`).join('')}</div></div></div>
    <details class="form-disclosure chart-breakdown"><summary>Ver importes por día</summary><dl>
      ${values.filter(value => value.amount).map(({ date, amount }) => `<div><dt>${dateText(date, fullDate)}</dt><dd>${money(amount)}</dd></div>`).join('')}</dl></details>` :
    '<p class="chart-empty">Todavía no hay pagos registrados en este período.</p>'}
    </section>`;
}
function search(label) {
  return `<label class="search">${icon('search', 16)}<input id="list-search" type="search" aria-label="${label}" placeholder="${label}…" value="${escape(filters.q)}" autocomplete="off"></label>`;
}
function listPanel(title, caption, toolbar = '', titleAttributes = '') {
  return `<section class="panel list-panel"><div class="panel-head"><div><h2 ${titleAttributes}>${title}</h2>${caption ? `<p>${caption}</p>` : ''}</div></div>
    ${toolbar ? `<div class="list-tools">${toolbar}</div>` : ''}<div id="list-results"></div></section>`;
}
function dueActionData(due) {
  return `data-id="${due.sale.id}" data-due="${due.id}"`;
}
function agendaEntry(due, index) {
  return `<li class="agenda-entry${index ? ' agenda-entry-secondary' : ''}">
    <div class="agenda-entry-head">
      <a href="#tarjeta/${due.sale.id}">${escape(due.customer.name)}</a>
      <strong>${money(due.remaining)}</strong>
    </div>
    <div class="agenda-entry-meta"><time datetime="${due.date}">${dateText(due.date)}</time><span>Tarjeta #${cardNumber(due.sale.id)}</span></div>
    <div class="agenda-entry-actions">
      ${button('Abonar', 'plus', 'payment', dueActionData(due), 'agenda-pay')}
      ${button('WhatsApp', 'message', 'message', `${dueActionData(due)} aria-label="Preparar recordatorio por WhatsApp"`)}
    </div>
  </li>`;
}
function collectionAgenda(groups) {
  return `<section class="agenda" aria-labelledby="agenda-title">
    <div class="agenda-heading"><h2 id="agenda-title">Agenda de cobros</h2>
      <time datetime="${snapshot.today}">${dateText(snapshot.today, fullDate)}</time>
    </div>
    <div class="agenda-grid">${agendaPeriods.map(([key, label, name, emptyMessage]) => {
      const dues = groups[key];
      const titleId = 'agenda-' + key;
      return `<section class="panel agenda-group agenda-${key}" aria-labelledby="${titleId}">
        <header class="agenda-group-head">
          <span class="tile-icon">${icon(name, 17)}</span>
          <div><h3 id="${titleId}">${label}</h3>
            <small>${countLabel(dues.length, 'cuota', 'cuotas')}${key === 'week' ? ' · Hasta el ' + dateText(weekEnd) : ''}</small></div>
          ${dues.length > 1 ? `<strong class="agenda-total">${money(sum(dues, due => due.remaining))}</strong>` : ''}
        </header>
        ${dues.length ? `<ul class="agenda-entries" role="list">${dues.slice(0, 2).map(agendaEntry).join('')}</ul>` :
          `<p class="agenda-empty">${emptyMessage}</p>`}
        ${dues.length > 1 ? button(`Ver las ${dues.length} cuotas`, 'arrow', 'agenda-filter',
          `data-value="${key}" aria-label="Ver las ${dues.length} cuotas · ${label}"`,
          'agenda-more' + (dues.length === 2 ? ' agenda-more-compact' : '')) : ''}
      </section>`;
    }).join('')}</div>
  </section>`;
}
function dashboard() {
  const groups = Object.fromEntries(agendaPeriods.map(([key]) => [key, pending.filter(due => matchesDueFilter(due, key))]));
  const { late, today } = groups;
  const received = active(snapshot.payments).filter(payment => payment.date.startsWith(snapshot.today.slice(0, 7)));
  const filterButtons = dueFilters.map(([key, label]) => {
    const count = groups[key]?.length ?? pending.filter(due => matchesDueFilter(due, key)).length;
    return `<button type="button" data-action="filter" data-value="${key}" aria-pressed="${filters.status === key}">${label}<span>${count}</span></button>`;
  }).join('');
  return `<div class="dashboard">${heading('Panel de cobros', '',
    iconButton('Mostrar detalle del cobro', 'sidebar', 'open-context') + button('Registrar abono', 'wallet', 'pick-payment', pending.length ? '' : 'disabled') + button('Nueva venta', 'plus', 'sale', '', 'primary'))}
    ${collectionAgenda(groups)}
    <div class="metrics">
      ${metric('Saldo por cobrar', sum(pending, due => due.remaining), countLabel(new Set(pending.map(due => due.sale.id)).size, 'tarjeta con saldo', 'tarjetas con saldo'), 'wallet', 'neutral')}
      ${metric('Saldo vencido', sum(late, due => due.remaining), countLabel(late.length, 'cuota vencida', 'cuotas vencidas'), 'alert', 'coral')}
      ${metric('Vence hoy', sum(today, due => due.remaining), countLabel(today.length, 'cuota para hoy', 'cuotas para hoy'), 'calendar', 'amber')}
      ${metric('Cobrado este mes', sum(received, payment => payment.amount), countLabel(received.length, 'pago recibido', 'pagos recibidos'), 'chart', 'mint')}
    </div>
    ${listPanel('Cuotas por cobrar', '', pending.length ? `<div class="filters" role="group" aria-label="Filtrar cuotas por estado">${filterButtons}</div>${search('Buscar cliente, perfume o tarjeta')}` : '', 'id="due-list-title" tabindex="-1"')}
    <div id="chart-slot">${chart()}</div>
    </div>`;
}
function countLabel(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}
function paginate(rows, renderPage, noResults) {
  if (!rows.length) return empty(noResults, filters.q ? 'Probá con otra búsqueda.' : '');
  const limit = 20;
  const pages = Math.ceil(rows.length / limit);
  filters.page = Math.min(filters.page, pages - 1);
  const start = limit * filters.page;
  return renderPage(rows.slice(start, start + limit)) + `
    <div class="table-footer"><span>${start + 1}–${Math.min(start + limit, rows.length)} de ${rows.length}</span>
    ${pages > 1 ? `<div class="actions">${button('Anterior', '', 'page', 'data-value="-1"' + (filters.page ? '' : ' disabled'))}
    ${button('Siguiente', '', 'page', 'data-value="1"' + (filters.page + 1 < pages ? '' : ' disabled'))}</div>` : ''}</div>`;
}
function paginatedTable(rows, renderer, headers, label, noResults) {
  return paginate(rows, page => table(headers, page.map(renderer).join(''), label), noResults);
}
function matches(...values) {
  return normalized(values.join(' ')).includes(normalized(filters.q.trim()));
}
function dueRows() {
  if (!pending.length) {
    selected = undefined;
    return snapshot.sales.length ? empty('Estás al día con los cobros.', 'Las ventas con cuotas aparecerán acá cuando tengan saldo pendiente.', 'check') :
      empty('Todavía no hay cuotas por cobrar.', 'Registrá una venta a cuotas para crear una tarjeta de cobro.', 'wallet', button('Registrar primera venta', 'plus', 'sale'));
  }
  const rows = pending.filter(due => matchesDueFilter(due, filters.status) &&
    matches(due.customer.name, saleItems(due.sale), cardNumber(due.sale.id)));
  if (!sortAscending) rows.reverse();
  if (!rows.some(due => due.id === selected)) selected = rows[0]?.id;
  const noResults = 'No hay cuotas con estos filtros.';
  if (mobileNav.matches) return paginate(rows, dueCards, noResults);
  return paginatedTable(rows, due => `<tr class="${due.id === selected ? 'selected' : ''}">
    <td>${dueClientButton(due)}</td>
    <td>${dateText(due.date)}</td><td>${badge(status(due.date))}</td><td class="amount">${money(due.remaining)}</td>
    <td><div class="due-list-actions">${iconButton('Registrar abono', 'plus', 'payment', dueActionData(due))}
    ${iconButton('Preparar recordatorio por WhatsApp', 'message', 'message', dueActionData(due))}</div></td></tr>`,
    ['Cliente / perfume', { html: `<button class="sort" type="button" data-action="sort">Vencimiento ${icon(sortAscending ? 'down' : 'up', 13)}</button>` },
      'Estado', 'Por cobrar', '<span class="sr">Acciones</span>'], 'Cuotas por cobrar', noResults);
}
function dueClientButton(due) {
  return `<button type="button" class="client-button" data-action="select-due" data-id="${due.id}" aria-pressed="${due.id === selected}">
    ${avatar(due.customer)}<span><strong>${escape(due.customer.name)}</strong><small>${escape(saleItems(due.sale))}</small></span></button>`;
}
function dueCards(rows) {
  return `<div class="due-card-sort">${button(sortAscending ? 'Fecha: más antigua primero' : 'Fecha: más reciente primero', sortAscending ? 'down' : 'up', 'sort')}</div>
    <ul class="due-cards" aria-label="Cuotas por cobrar" tabindex="0">${rows.map(due => `<li class="due-card ${due.id === selected ? 'selected' : ''}" data-status="${status(due.date)}">
      <div class="due-card-person">${dueClientButton(due)}</div>
      <div class="due-card-amount"><small>Por cobrar</small><strong>${money(due.remaining)}</strong></div>
      <div class="due-card-date">${badge(status(due.date))}<time datetime="${due.date}">${dateText(due.date)}</time></div>
      <div class="due-list-actions">${button('Abonar', 'plus', 'payment', `${dueActionData(due)} aria-label="Abonar a ${escape(due.customer.name)}"`, 'due-pay')}
        ${iconButton('Preparar recordatorio por WhatsApp', 'message', 'message', dueActionData(due))}</div>
    </li>`).join('')}</ul>`;
}
function salesPage() {
  const options = [['all', 'Todas las ventas'], ['open', 'Con saldo pendiente'], ['late', 'Con cuotas vencidas'], ['alert', 'Con alertas de seguimiento'], ['paid', 'Pagadas']];
  return heading('Tarjetas', 'Cada venta genera su propia tarjeta de cobro.', button('Nueva venta', 'plus', 'sale', '', 'primary')) +
    listPanel('Tarjetas de cobro', '', snapshot.sales.length ? search('Buscar cliente, perfume o tarjeta') +
    `<label><span class="sr">Filtrar tarjetas</span><select id="list-status">${options.map(([key, label]) =>
      `<option value="${key}" ${key === filters.status ? 'selected' : ''}>${label}</option>`).join('')}</select></label>` : '');
}
function salesRows() {
  if (!snapshot.sales.length) return empty('Todavía no hay ventas.', 'Registrá una venta para crear la primera tarjeta de cobro.', 'card', button('Registrar primera venta', 'plus', 'sale'));
  const rows = snapshot.sales.filter(sale => matches(customers.get(sale.customer_id).name, saleItems(sale), cardNumber(sale.id)) &&
    saleFilters[filters.status](sale));
  return paginatedTable(rows, saleRow, ['Cliente / perfume', 'Fecha', 'Total', 'Por cobrar', 'Tarjeta de cobro'], 'Tarjetas', 'No hay tarjetas con estos filtros.');
}
function saleRow(sale) {
  const customer = customers.get(sale.customer_id);
  return `<tr><td><div class="person">${avatar(customer)}<span><strong>${escape(customer.name)}</strong><small>${escape(saleItems(sale))}</small></span></div></td>
    <td>${dateText(sale.date, fullDate)}</td><td class="amount">${money(sale.total)}</td><td class="amount">${money(balance(sale))}</td>
    <td><a class="text-link" href="#tarjeta/${sale.id}">Ver tarjeta #${cardNumber(sale.id)} ${icon('external', 14)}</a>
    ${followupBadges(sale)}</td></tr>`;
}
function customersPage() {
  return heading('Clientes', '', button('Nuevo cliente', 'plus', 'customer', '', 'primary')) +
    listPanel('Lista de clientes', '', snapshot.customers.length ? search('Buscar por nombre, teléfono, correo o zona') : '');
}
function contactDetails(customer, showPhone = true) {
  const { whatsapp, email, zone, address, reference } = customer.contact ?? {};
  return [
    [showPhone && 'Teléfono', customer.phone, 'phone'],
    [showPhone && 'WhatsApp', whatsapp, 'message'],
    ['Correo', email, 'mail'],
    ['Zona', zone, 'pin'],
    ['Dirección de entrega', address, 'pin'],
    ['Referencia', reference, 'info']
  ].filter(([label, value]) => label && value);
}
function contactGrid(customer, showPhone = true) {
  const entries = contactDetails(customer, showPhone);
  return entries.length ? `<dl class="contact-grid">${entries.map(([label, value, name]) => `
    <div class="${['Dirección de entrega', 'Referencia'].includes(label) ? 'contact-full' : ''}">
    <dt>${icon(name, 14)} ${label}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>` :
    '<p class="help">No hay datos de contacto para mostrar.</p>';
}
function customerRows() {
  if (!snapshot.customers.length) return empty('Todavía no hay clientes.', 'Guardá su contacto una sola vez para reutilizarlo en cada venta.', 'people', button('Agregar primer cliente', 'plus', 'customer'));
  const grouped = Map.groupBy(snapshot.sales, sale => sale.customer_id);
  return paginatedTable(snapshot.customers.filter(customer => matches(customer.name,
    ...contactDetails(customer).map(([, value]) => value))), customer => {
    const customerSales = grouped.get(customer.id) ?? [];
    const { whatsapp, email, zone } = customer.contact ?? {};
    return `<tr><td><a class="person text-link" href="#cliente/${customer.id}">${avatar(customer)}<strong>${escape(customer.name)}</strong></a></td>
    <td><span>${escape(whatsapp || customer.phone || email || '—')}</span>${email && (whatsapp || customer.phone) ? `<small>${escape(email)}</small>` : ''}</td>
    <td>${escape(zone || '—')}</td><td>${customerSales.length}</td><td class="amount">${money(sum(customerSales, balance))}</td>
    <td>${iconButton('Editar cliente', 'edit', 'customer', `data-id="${customer.id}"`)}</td></tr>`;
  }, ['Cliente', 'Contacto', 'Zona', 'Tarjetas', 'Por cobrar', '<span class="sr">Acciones</span>'], 'Clientes', 'No se encontraron clientes.');
}
function customerPage() {
  const customer = customers.get(recordId);
  if (!customer) return missing('clientes', 'clientes');
  const rows = snapshot.sales.filter(sale => sale.customer_id === customer.id);
  return `<a class="back" href="#clientes">${icon('back', 16)} Clientes</a>
    ${heading(escape(customer.name), 'Ficha del cliente',
      button('Editar cliente', 'edit', 'customer', `data-id="${customer.id}"`) +
      button('Nueva venta', 'plus', 'sale', `data-id="${customer.id}"`, 'primary'))}
    <div class="customer-overview">
      <section class="panel client-contact"><div class="panel-head"><h2>Contacto y entrega</h2></div>
      <div class="contact-content">${contactGrid(customer)}</div></section>
      ${metric('Total por cobrar', sum(rows, balance), countLabel(rows.filter(sale => balance(sale)).length, 'tarjeta con saldo', 'tarjetas con saldo'), 'wallet', 'neutral')}
    </div>
    <section class="panel"><div class="panel-head"><h2>Tarjetas del cliente</h2></div>
    ${rows.length ? table(['Cliente / perfume', 'Fecha', 'Total', 'Por cobrar', 'Tarjeta de cobro'], rows.map(saleRow).join(''), 'Tarjetas del cliente') :
      empty('Todavía no tiene tarjetas.', 'La primera tarjeta se crea al guardar una venta para este cliente.', 'card', button('Registrar venta para este cliente', 'plus', 'sale', `data-id="${customer.id}"`))}</section>`;
}
function missing(page, label) {
  return `<a class="back" href="#${page}">${icon('back', 16)} Volver a ${label}</a>${empty('No se encontró el registro.')}`;
}
function messageButton(sale, dueId, paymentId) {
  const ids = `data-id="${sale.id}" data-due="${dueId ?? ''}" data-payment="${paymentId ?? ''}"`;
  return paymentId ? button('Confirmar abono por WhatsApp', 'message', 'message', ids) :
    button(dueId ? 'Preparar recordatorio' : 'Mensaje de WhatsApp', 'message', 'message', ids);
}
function renderContext() {
  if (route !== 'cobros') {
    context.replaceChildren();
    return;
  }
  const due = pending.find(row => row.id === selected);
  const first = pending.filter(row => row.date <= snapshot.today).slice(0, 4);
  const applied = due ? 100 * (due.sale.total - balance(due.sale)) / due.sale.total : 0;
  context.innerHTML = `<div class="context-head"><div>${icon('card', 18)}<h2>Detalle de la cuota</h2></div>
    ${iconButton('Cerrar detalle', 'close', 'close-context')}</div>
    ${due ? `<article class="due-detail">
      <div class="context-person">${avatar(due.customer, 'large')}<div><strong>${escape(due.customer.name)}</strong><small>Tarjeta #${cardNumber(due.sale.id)}</small></div></div>
      <p class="detail-item">${escape(saleItems(due.sale))}</p>
      ${followupBadges(due.sale)}
      <div class="detail-money"><span>Cuota pendiente</span><strong>${money(due.remaining)}</strong><div>${badge(status(due.date))}
      <span>${dateText(due.date, fullDate)}</span></div></div>
      <div class="progress-label"><span>Pagado de la venta</span><b>${Math.floor(applied)} %</b></div>
      <progress aria-label="Pagado de la venta" max="100" value="${applied}"></progress>
      <div class="detail-actions">${button('Registrar abono', 'plus', 'payment', `data-id="${due.sale.id}" data-due="${due.id}"`, 'primary')}
      <a class="btn secondary" href="#tarjeta/${due.sale.id}">${icon('external', 16)} Ver tarjeta</a>
      ${messageButton(due.sale, due.id)}
      <a class="text-link contact-link" href="#cliente/${due.customer.id}">Ver contacto ${icon('arrow', 14)}</a></div>
    </article>` : pending.length ? empty('Seleccioná una cuota.', 'Podés cambiar la búsqueda o los filtros.', 'search') :
      empty('No hay cuotas pendientes.', '', 'check')}
    <div class="priority"><h3>Vencidas y para hoy</h3>
    ${first.length ? first.map(row => `<button class="priority-row" type="button" data-action="select-due" data-id="${row.id}">
      <span class="priority-dot ${status(row.date)}"></span><span><strong>${escape(row.customer.name)}</strong><small>${dateText(row.date)}</small></span>
      <b>${money(row.remaining)}</b></button>`).join('') : '<p>Sin cuotas vencidas ni por vencer hoy.</p>'}</div>`;
}
function followupPanel(sale) {
  const notes = sale.notes ?? [];
  const entry = note => `<li class="note-entry"><div>${icon('note', 15)}
    <time datetime="${escape(note.created_at)}">${noteDate.format(new Date(note.created_at))}</time></div>
    <p>${escape(note.body)}</p></li>`;
  return `<section class="panel card-section followup-panel no-print" aria-labelledby="followup-title">
    <div class="panel-head"><div><h2 id="followup-title">Seguimiento interno</h2>
      <p>Alertas y notas privadas de esta tarjeta.</p></div>
      <div class="actions">${button('Editar alertas', 'flag', 'card-followup', `data-id="${sale.id}"`)}
      ${button('Agregar nota', 'plus', 'card-note', `data-id="${sale.id}"`, 'primary')}</div>
    </div>
    <div class="followup-content">
      ${followupBadges(sale) || '<p class="help">Sin alertas activas.</p>'}
      ${notes.length ? `<ul class="note-list">${notes.slice(0, 3).map(entry).join('')}</ul>
        ${notes.length > 3 ? `<details class="form-disclosure"><summary>Ver ${countLabel(notes.length - 3, 'nota anterior', 'notas anteriores')}</summary>
          <ul class="note-list">${notes.slice(3).map(entry).join('')}</ul></details>` : ''}` :
        '<p class="help">Todavía no hay notas.</p>'}
    </div>
  </section>`;
}
function duesPanel(sale, next) {
  return `<section class="panel card-section" aria-labelledby="card-dues-title">
    <div class="panel-head"><div><h2 id="card-dues-title">Cuotas y vencimientos</h2></div>
    <div class="actions no-print">${next ? messageButton(sale, next.id) : ''}
    ${sale.dues.some(due => !due.locked) ? button('Reprogramar cuotas', 'calendar', 'plan', `data-id="${sale.id}"`) : ''}</div></div>
    <ul class="card-entries" aria-label="Cuotas de la tarjeta">${sale.dues.map(due => `<li class="card-entry due-entry">
      <div class="entry-label">${icon('calendar', 17)}<div><strong>${dateText(due.date, fullDate)}</strong>${badge(dueStatus(due))}</div></div>
      <dl class="entry-money"><div><dt>Monto de la cuota</dt><dd>${money(due.amount)}</dd></div>
      <div><dt>Pagado</dt><dd>${money(due.paid)}</dd></div>
      <div class="entry-emphasis"><dt>Pendiente</dt><dd>${money(due.amount - due.paid)}</dd></div></dl>
    </li>`).join('')}</ul>
  </section>`;
}
function paymentsPanel(sale, payments) {
  const latest = active(payments).reduce((last, payment) => !last || payment.id > last.id ? payment : last, null);
  return `<section class="panel card-section" aria-labelledby="card-payments-title">
    <div class="panel-head"><h2 id="card-payments-title">Pagos recibidos</h2></div>
    ${payments.length ? `<ul class="card-entries" aria-label="Abonos de la tarjeta">${payments.map(payment => `<li class="card-entry payment-entry">
      <div class="payment-summary"><div class="entry-label">${icon('wallet', 17)}
        <div><strong>${escape(payment.method)}</strong><small>${dateText(payment.date, fullDate)}</small></div></div>
        <div class="payment-amount"><strong>${money(payment.amount)}</strong>
        ${badge(payment.reversed_on ? 'late' : 'paid', payment.reversed_on ? 'Anulado' : 'Registrado')}</div>
      </div>
      <div class="payment-extra">
        ${payment.note || payment.reason ? `<p>${escape(payment.reversed_on ? payment.reason : payment.note)}</p>` : ''}
        ${payment.reversed_on ? '' : `<div class="actions no-print">
          ${messageButton(sale, undefined, payment.id)}
          ${latest?.id === payment.id ? button('Anular abono', '', 'reversePayment', `data-id="${payment.id}"`) : ''}
        </div>`}
      </div>
    </li>`).join('')}</ul>` : empty('Todavía no hay abonos.', '', 'wallet')}
  </section>`;
}
function cardActivity(panels) {
  return `<div class="card-tabs no-print" role="tablist" aria-label="Movimientos de la tarjeta">${cardTabs.map(([key, label, name]) =>
    `<button class="card-tab" id="card-tab-${key}" type="button" role="tab" data-action="card-tab" data-value="${key}"
      aria-controls="card-panel-${key}" aria-selected="${cardTab === key}" tabindex="${cardTab === key ? 0 : -1}">${icon(name, 17)}${label}</button>`).join('')}</div>
    ${cardTabs.map(([key], index) => `<div class="card-tab-panel${key === 'notas' ? ' no-print' : ''}" id="card-panel-${key}"
      role="tabpanel" aria-labelledby="card-tab-${key}" tabindex="0" ${cardTab === key ? '' : 'hidden'}>${panels[index]}</div>`).join('')}`;
}
function activateCardTab(key) {
  if (key === cardTab) return;
  cardTab = key;
  for (const [name] of cardTabs) {
    const button = $('#card-tab-' + name);
    const panel = $('#card-panel-' + name);
    const active = name === key;
    button.setAttribute('aria-selected', String(active));
    button.tabIndex = active ? 0 : -1;
    panel.hidden = !active;
    panel.classList.toggle('content-enter', active);
  }
  history.replaceState(history.state, '', '#tarjeta/' + recordId + (key === 'cuotas' ? '' : '/' + key));
}
function cardPage() {
  const sale = sales.get(recordId);
  if (!sale) return missing('ventas', 'tarjetas');
  const customer = customers.get(sale.customer_id);
  const payments = paymentsBySale.get(sale.id) ?? [];
  const due = sale.dues.find(row => row.paid < row.amount);
  const remaining = balance(sale);
  const currentStyle = sale.card;
  const cardStatus = !due ? 'paid' : status(due.date);
  const cardLabel = { paid: 'Pagada', late: 'Con atraso', today: 'Vence hoy', upcoming: 'Con saldo' }[cardStatus];
  return `<div class="card-view">
    <a class="back" href="#ventas">${icon('back', 16)} Tarjetas</a>
    ${heading(escape(customer.name), 'Tarjeta #' + cardNumber(sale.id) + ' · Venta del ' + dateText(sale.date, fullDate))}
    <div id="print-card">
    <article class="collection-card ${escape(currentStyle.layout)}" style="--card-color:${escape(currentStyle.color)};--card-text:${escape(currentStyle.textColor)}">
      <header>${currentStyle.logo ? `<img src="${escape(currentStyle.logo)}" width="52" height="52" alt="Logo de la perfumería">` : icon('bottle', 28)}
      <div class="card-title"><p>${escape(snapshot.settings.name)} · #${cardNumber(sale.id)}</p><h2>${escape(currentStyle.title)}</h2></div>
      ${badge(cardStatus, cardLabel)}</header>
      <div class="card-body">
      <section class="card-balance" data-status="${cardStatus}" aria-label="Resumen de la tarjeta">
        <div class="card-balance-total"><p>Saldo pendiente</p><strong class="card-balance-amount">${money(remaining)}</strong></div>
        ${due ? `<div class="card-next">${icon('calendar', 20)}<div><small>${cardStatus === 'late' ? 'Cuota vencida' : 'Próximo vencimiento'}</small>
          <strong><time datetime="${due.date}">${dateText(due.date, fullDate)}</time></strong><b>${money(due.amount - due.paid)}</b></div></div>` :
          `<div class="card-next">${icon('check', 20)}<div><strong>Venta pagada</strong><small>Cuotas al día</small></div></div>`}
        <dl class="card-money"><div><dt>Total de la venta</dt><dd>${money(sale.total)}</dd></div>
        <div><dt>Total abonado</dt><dd>${money(sale.total - remaining)}</dd></div>
        <div><dt>Cuotas pendientes</dt><dd>${sale.dues.filter(row => row.paid < row.amount).length}</dd></div></dl>
      </section>
      <button type="button" class="card-info-toggle no-print" data-action="card-info" aria-expanded="${cardInfoOpen}" aria-controls="card-info">
        ${icon('info', 17)}<span>Datos de la venta y del cliente</span>${icon('down', 16)}
      </button>
      <div id="card-info" class="card-info" ${cardInfoOpen ? '' : 'hidden'}>
      <section class="card-contact" aria-label="Datos del cliente"><div class="card-person">${avatar(customer, 'large')}
      <div><h3>${escape(customer.name)}</h3><p>Datos del cliente</p></div>
      ${iconButton('Editar datos del cliente', 'edit', 'customer', `data-id="${customer.id}"`)}</div>
      ${contactGrid(customer, currentStyle.showPhone)}
      <a class="text-link no-print card-client-link" href="#cliente/${customer.id}">Ver ficha del cliente ${icon('arrow', 14)}</a></section>
      ${currentStyle.showItems ? `<div class="card-products"><h3>Perfumes de la venta</h3>
        <ul class="product-list">${sale.items.map(item => `<li><span>${item.qty} × ${escape(item.name)}</span><strong>${money(item.price * item.qty)}</strong></li>`).join('')}</ul>
      </div>` : ''}
      ${currentStyle.note ? `<div class="card-products"><h3>Nota para el cliente</h3><p class="card-note">${escape(currentStyle.note)}</p></div>` : ''}
      </div>
      </div>
    </article>
    <div class="card-actions actions no-print">
      ${remaining ? button('Registrar abono', 'plus', 'payment', `data-id="${sale.id}"`, 'primary card-desktop-payment') : ''}
      ${messageButton(sale)}
      <details class="card-action-menu" ${mobileNav.matches ? '' : 'open'}>
        <summary class="btn">Más acciones ${icon('down', 15)}</summary>
        <div class="actions">
          ${button('Corregir venta', 'edit', 'correct-sale', `data-id="${sale.id}"`)}
          ${button('Imprimir / PDF', 'print', 'print')}
          ${button('Personalizar tarjeta', 'settings', 'style', `data-id="${sale.id}"`)}
        </div>
      </details>
    </div>
    ${hasFollowupAlert(sale) ? `<div class="card-alerts no-print">${followupBadges(sale)}</div>` : ''}
    ${cardActivity([duesPanel(sale, due), paymentsPanel(sale, payments), followupPanel(sale)])}
    </div></div>`;
}
function expensesPage() {
  return heading('Gastos', '', button('Nuevo gasto', 'plus', 'expense', '', 'primary')) +
    listPanel('Gastos registrados', '', snapshot.expenses.length ? search('Buscar concepto o medio de pago') : '');
}
function inventoryPage() {
  const options = [['all', 'Todas las colonias'], ['available', 'Con existencias'], ['out', 'Agotadas']];
  return heading('Inventario', 'Administrá las colonias disponibles para vender.', button('Agregar colonia', 'plus', 'inventory-item', '', 'primary')) +
    listPanel('Colonias', '', snapshot.inventory.length ? search('Buscar colonia, marca o presentación') +
    `<label><span class="sr">Filtrar existencias</span><select id="list-status">${options.map(([key, label]) =>
      `<option value="${key}" ${filters.status === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>` : '');
}
function inventoryRows() {
  if (!snapshot.inventory.length) return empty('Todavía no hay colonias.', 'Agregá la primera para poder elegirla en una venta.', 'bottle',
    button('Agregar primera colonia', 'plus', 'inventory-item'));
  const rows = snapshot.inventory.filter(item => matches(item.name, item.brand, item.presentation) &&
    (filters.status === 'all' || (filters.status === 'available' ? item.stock > 0 : item.stock === 0)));
  return paginatedTable(rows, item => `<tr>
    <td class="inventory-name"><strong>${escape(item.name)}</strong>${item.brand || item.presentation ?
      `<small>${escape([item.brand, item.presentation].filter(Boolean).join(' · '))}</small>` : ''}</td>
    <td class="amount">${money(item.price)}</td>
    <td>${item.stock ? badge('paid', countLabel(item.stock, 'unidad', 'unidades')) : badge('late', 'Agotada')}</td>
    <td>${iconButton('Editar colonia', 'edit', 'inventory-item', `data-id="${item.id}"`)}</td>
    </tr>`, ['Colonia', 'Precio', 'Existencias', '<span class="sr">Acciones</span>'], 'Inventario de colonias', 'No hay colonias con estos filtros.');
}
function expenseRows() {
  if (!snapshot.expenses.length) return empty('Todavía no hay gastos.', '', 'wallet', button('Registrar primer gasto', 'plus', 'expense'));
  return paginatedTable(snapshot.expenses.filter(row => matches(row.concept, row.method)), row => `<tr>
    <td><strong>${escape(row.concept)}</strong><small>${escape(row.reason)}</small></td><td>${dateText(row.date, fullDate)}</td>
    <td>${escape(row.method)}</td><td class="amount">${money(row.amount)}</td><td>${badge(row.reversed_on ? 'late' : 'paid', row.reversed_on ? 'Anulado' : 'Registrado')}</td>
    <td>${row.reversed_on ? '' : button('Anular gasto', '', 'reverseExpense', `data-id="${row.id}"`)}</td></tr>`,
    ['Concepto', 'Fecha', 'Medio de pago', 'Monto', 'Estado', '<span class="sr">Acciones</span>'], 'Gastos', 'No hay gastos con estos filtros.');
}
function report() {
  const inMonth = row => row.date.startsWith(month);
  const collected = active(snapshot.payments).filter(inMonth);
  const expenses = active(snapshot.expenses).filter(inMonth);
  const sold = snapshot.sales.filter(inMonth);
  const open = pending.filter(inMonth);
  const cashIn = sum(collected, payment => payment.amount);
  const cashOut = sum(expenses, expense => expense.amount);
  return heading('Resumen mensual', '',
      `<label class="period"><span class="sr">Mes del resumen</span><input id="report-month" type="month" value="${escape(month)}"></label>`) +
    `<div class="metrics">
      ${metric('Vendido en el mes', sum(sold, sale => sale.total), countLabel(sold.length, 'venta registrada', 'ventas registradas'), 'bag', 'neutral')}
      ${metric('Cobrado en el mes', cashIn, countLabel(collected.length, 'pago recibido', 'pagos recibidos'), 'wallet', 'mint')}
      ${metric('Cuotas pendientes del mes', sum(open, due => due.remaining), `${open.length} cuotas con saldo`, 'calendar', 'amber')}
      ${metric('Gastos pagados', cashOut, countLabel(expenses.length, 'gasto registrado', 'gastos registrados'), 'card', 'coral')}
    </div>
    <section class="panel cash-summary"><div><h2>Balance de caja del mes</h2><p>Cobros recibidos menos gastos pagados.</p></div>
    <strong class="${cashIn >= cashOut ? 'positive' : 'negative'}">${money(cashIn - cashOut)}</strong></section>
    <section class="panel"><div class="panel-head"><div><h2>Cobros por medio de pago</h2><p>${escape(periodLabel(month))}</p></div></div>
    ${collected.length ? table(['Medio de pago', 'Pagos', 'Total cobrado'], [...Map.groupBy(collected, row => row.method)].map(([method, rows]) =>
      `<tr><td>${escape(method)}</td><td>${rows.length}</td><td class="amount">${money(sum(rows, row => row.amount))}</td></tr>`).join(''), 'Cobros por medio') :
      empty('No hay cobros en este mes.', '', 'wallet')}</section>`;
}
function settingsPage() {
  return heading('Configuración', '') +
    `<section class="panel settings-panel"><div class="panel-head"><h2>Datos de la perfumería y plantilla de tarjetas</h2></div>
    <div class="settings-summary"><div>${brand(snapshot.settings.name)}</div><p>Título de las nuevas tarjetas: ${escape(snapshot.settings.card.title)}</p>
    ${button('Editar datos y plantilla', 'edit', 'settings')}</div></section>`;
}
function renderList(animated = false) {
  const target = $('#list-results');
  if (target) {
    target.innerHTML = ({ cobros: dueRows, ventas: salesRows, clientes: customerRows, inventario: inventoryRows, gastos: expenseRows })[route]();
    if (animated) target.firstElementChild?.classList.add('content-enter');
  }
  renderContext();
}

function field(label, name, type = 'text', value = '', attrs = '') {
  return `<label>${label}<input name="${name}" type="${type}" value="${escape(value)}" ${attrs}></label>`;
}
function selectField(label, name, options, selectedValue, required = true) {
  return `<label>${label}<select name="${name}" aria-label="${escape(label)}"${required ? ' required' : ''}>${options.map(([value, text]) =>
    `<option value="${escape(value)}" ${String(value) === String(selectedValue) ? 'selected' : ''}>${escape(text)}</option>`).join('')}</select></label>`;
}
function textarea(label, name, max, value = '', required = false) {
  return `<label>${label}<textarea name="${name}" aria-label="${escape(label)}" maxlength="${max}" ${required ? 'required' : ''}>${escape(value)}</textarea></label>`;
}
function amountField(label, name, amount, { min = 0.01, max, required = true } = {}) {
  return field(label, name, 'number', amount == null ? '' : amount / 100,
    `min="${min}" max="${max ?? 1_000_000_000}" step="0.01" inputmode="decimal"${required ? ' required' : ''}`);
}
const methodField = () => selectField('Medio de pago', 'method', [['', 'Elegí un medio de pago'], ...methods.map(method => [method, method])], '');
const formObject = form => Object.fromEntries(new FormData(form));

function modal(title, body, submitLabel, handler, wide = false, extraActions = '') {
  if (!dialog.open) dialogTrigger = document.activeElement;
  submitForm = handler;
  dialog.classList.toggle('wide', wide);
  dialog.innerHTML = `<form id="dialog-form" autocomplete="off"><div class="dialog-head"><h2 id="dialog-title">${title}</h2>
    ${iconButton('Cerrar', 'close', 'close-dialog')}</div><div class="dialog-body${dialog.open ? ' content-enter' : ''}">${body}<p class="form-error" role="alert"></p></div>
    <div class="dialog-actions">${button(submitLabel ? 'Cancelar' : 'Cerrar', '', 'close-dialog')}
    ${submitLabel ? `<button type="submit" class="btn primary">${submitLabel}</button>` : ''}${extraActions}</div></form>`;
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
function customerForm(id, continueSale = false, onSaved) {
  const customer = customers.get(id);
  const contact = customer?.contact;
  const offerSale = !customer && !continueSale && !onSaved;
  modal(customer ? 'Editar cliente' : 'Nuevo cliente', `
    ${continueSale ? '<p class="help">Guardá el cliente una vez y seguí con su venta.</p>' : ''}
    <div class="fields customer-fields">
    ${field('Nombre completo', 'name', 'text', customer?.name, 'required maxlength="100" autocomplete="name"')}
    ${field('Teléfono', 'phone', 'tel', customer?.phone, 'maxlength="35" autocomplete="tel"')}
    </div>
    <details class="form-disclosure" ${customer ? 'open' : ''}><summary>Más datos de contacto y entrega</summary>
    <div class="fields customer-fields">
    ${field('WhatsApp', 'whatsapp', 'tel', contact?.whatsapp, 'maxlength="35" aria-describedby="whatsapp-help"')}
    ${field('Correo electrónico', 'email', 'email', contact?.email, 'maxlength="160" autocomplete="email" spellcheck="false"')}
    <p id="whatsapp-help" class="help full">Si no agregás WhatsApp, se usa el teléfono de la ficha.</p>
    ${field('Zona o localidad', 'zone', 'text', contact?.zone, 'maxlength="100" autocomplete="address-level2"')}
    ${field('Referencia de entrega', 'reference', 'text', contact?.reference, 'maxlength="160"')}
    <div class="full">${textarea('Dirección de entrega', 'address', 240, contact?.address)}</div>
    </div></details>`,
  continueSale ? 'Guardar y crear venta' : 'Guardar cliente', (form, submitter) => {
    const startsSale = continueSale || (offerSale && submitter?.value === 'customer-and-sale');
    return save('customer', { ...formObject(form), id: customer?.id }, 'Cliente guardado.', result => {
      if (startsSale) saleForm(result.id);
      else if (onSaved) onSaved(result);
      else if (!customer) location.hash = `cliente/${result.id}`;
    });
  }, false, offerSale ? '<button type="submit" class="btn secondary" value="customer-and-sale">Guardar y crear venta</button>' : '');
}
function inventoryForm(id) {
  const item = snapshot.inventory.find(row => row.id === id);
  modal(item ? 'Editar colonia' : 'Agregar colonia', `
    ${field('Nombre de la colonia', 'name', 'text', item?.name, 'required maxlength="75"')}
    <div class="fields">${field('Marca (opcional)', 'brand', 'text', item?.brand, 'maxlength="70"')}
    ${field('Presentación (opcional)', 'presentation', 'text', item?.presentation, 'maxlength="22" placeholder="Ej. 100 ml…"')}</div>
    <div class="fields">${amountField('Precio de venta (₡)', 'price', item?.price)}
    ${field('Unidades disponibles', 'stock', 'number', item?.stock ?? 0, 'required min="0" max="1000000" step="1" inputmode="numeric"')}</div>`,
  'Guardar colonia', form => {
    const body = formObject(form);
    return save('inventoryItem', { ...body, id: item?.id, expectedStock: item?.stock, price: cents(body.price), stock: Number(body.stock) }, 'Colonia guardada.');
  });
}
function messageForm(id, dueId, paymentId, draft) {
  const sale = sales.get(id);
  if (!sale) return;
  const customer = customers.get(sale.customer_id);
  const dues = sale.dues.filter(due => due.paid < due.amount);
  const due = dues.find(row => row.id === dueId) ?? dues[0];
  const payments = active(paymentsBySale.get(id) ?? []);
  const payment = payments.find(row => row.id === paymentId) ?? payments[0];
  const remaining = balance(sale);
  const phone = whatsappNumber(customer.contact?.whatsapp || customer.phone);
  const intro = `Hola, ${customer.name}. Te escribo de ${snapshot.settings.name} por tu tarjeta #${cardNumber(id)}.`;
  const options = [];
  if (due) options.push(['reminder', 'Recordatorio de cuota',
    `${intro}\n\nLa cuota de ${money(due.amount - due.paid)} ${due.date < snapshot.today ? 'venció el' : 'vence el'} ${dateText(due.date, fullDate)}. El saldo total de la tarjeta es ${money(remaining)}.\n\n¡Gracias!`]);
  options.push(['balance', 'Estado de cuenta',
    `${intro}\n\nTotal de la venta: ${money(sale.total)}\nPagado: ${money(sale.total - remaining)}\nSaldo pendiente: ${money(remaining)}\n\n¡Gracias!`]);
  if (payment) options.push(['receipt', 'Confirmación de abono',
    `${intro}\n\nRecibimos tu abono de ${money(payment.amount)} el ${dateText(payment.date, fullDate)} por ${payment.method}. ${remaining ? `El saldo pendiente es ${money(remaining)}.` : 'La tarjeta quedó pagada.'}\n\n¡Gracias!`]);
  options.push(['free', 'Mensaje libre', '']);
  const template = draft?.template ?? (paymentId && payment ? 'receipt' : options[0][0]);
  const initial = draft?.message ?? options.find(([name]) => name === template)?.[2] ?? '';
  modal('Preparar WhatsApp', `
    <div class="message-recipient"><div class="person">${avatar(customer, 'large')}
    <div><strong>${escape(customer.name)}</strong><small>Tarjeta #${cardNumber(sale.id)} · ${phone ? '+' + phone : 'Falta un número válido'}</small></div></div>
    ${button(phone ? 'Editar contacto' : 'Agregar número', 'edit', 'edit-message-contact')}</div>
    ${selectField('Tipo de mensaje', 'template', options.map(([name, label]) => [name, label]), template)}
    <div class="message-editor">${textarea('Mensaje para el cliente', 'message', 1500, initial)}</div>
    <p class="help">${phone ? 'Revisá el texto. Al abrir WhatsApp, el mensaje queda listo para que lo enviés.' :
      'Agregá un número válido para abrir el chat. También podés copiar el texto.'}</p>
    <p id="message-feedback" class="help" role="status"></p>`, null, null, false,
    `<button type="button" class="btn secondary" id="copy-message">${icon('copy', 16)} Copiar mensaje</button>
    <a class="btn primary" id="open-whatsapp" target="_blank" rel="noopener noreferrer">${icon('external', 16)} Abrir WhatsApp</a>`);
  const form = $('#dialog-form');
  const editor = form.elements.message;
  const feedback = $('#message-feedback', form);
  const whatsapp = $('#open-whatsapp', form);
  const copy = $('#copy-message', form);
  const sync = () => {
    const message = editor.value.trim();
    copy.disabled = !message;
    if (message && phone) {
      whatsapp.href = `https://wa.me/${phone}?text=${encodeURIComponent(message.toWellFormed())}`;
      whatsapp.removeAttribute('aria-disabled');
    } else {
      whatsapp.removeAttribute('href');
      whatsapp.setAttribute('aria-disabled', 'true');
    }
    feedback.textContent = '';
  };
  form.elements.template.addEventListener('change', () => {
    editor.value = options.find(([name]) => name === form.elements.template.value)?.[2] ?? '';
    sync();
  });
  editor.addEventListener('input', sync);
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(editor.value.trim());
      feedback.textContent = 'Mensaje copiado.';
    } catch {
      editor.focus();
      editor.select();
      feedback.textContent = 'Texto seleccionado. Usá la opción de copiar de tu dispositivo.';
    }
  });
  $('[data-action=edit-message-contact]', form).addEventListener('click', () => {
    const savedDraft = { template: form.elements.template.value, message: editor.value };
    customerForm(customer.id, false, () => messageForm(id, dueId, paymentId, savedDraft));
  });
  sync();
}
function recordPicker(title, searchLabel, records, onPick, action = '') {
  modal(title, `<div class="picker-tools"><label class="search">${icon('search', 16)}
    <input type="search" name="recordSearch" aria-label="${searchLabel}" placeholder="${searchLabel}…"></label>${action}</div>
    <p class="help picker-status" role="status"></p><div class="picker-results"></div>`);
  const input = $('[name=recordSearch]', dialog);
  const results = $('.picker-results', dialog);
  const update = () => {
    const term = normalized(input.value.trim());
    const found = records.filter(record => normalized(`${record.label} ${record.detail} ${record.search ?? ''}`).includes(term));
    const visible = found.slice(0, 40);
    $('.picker-status', dialog).textContent = found.length > visible.length ?
      `Mostrando ${visible.length} de ${found.length}. Afiná la búsqueda para ver otros resultados.` :
      countLabel(found.length, 'resultado', 'resultados');
    results.innerHTML = visible.length ? visible.map(({ id, label, detail }) => `<button class="picker-option" type="button" data-record="${id}">
      <span><strong>${escape(label)}</strong>${detail ? `<small>${escape(detail)}</small>` : ''}</span>${icon('arrow', 16)}</button>`).join('') :
      '<p class="help">No se encontraron coincidencias. Probá otra búsqueda.</p>';
  };
  input.addEventListener('input', update);
  results.addEventListener('click', event => {
    const pick = event.target.closest('[data-record]');
    if (pick) onPick(Number(pick.dataset.record));
  });
  $('#dialog-form').addEventListener('submit', event => {
    event.preventDefault();
    event.stopPropagation();
    const onlyResult = results.children.length === 1 && $('[data-record]', results);
    if (onlyResult) onPick(Number(onlyResult.dataset.record));
  });
  update();
}
function paymentPicker() {
  const open = snapshot.sales.filter(sale => balance(sale) > 0);
  if (!open.length) {
    modal('Registrar abono', empty('No hay tarjetas con saldo.', 'Las ventas a crédito aparecerán acá.', 'wallet'));
    return;
  }
  recordPicker('¿A qué tarjeta corresponde el abono?', 'Buscar cliente, perfume o tarjeta', open.map(sale => ({
    id: sale.id, label: customers.get(sale.customer_id).name,
    detail: `#${cardNumber(sale.id)} · ${saleItems(sale)} · ${money(balance(sale))} por cobrar`
  })), paymentForm);
}
function paymentForm(id, dueId) {
  const sale = sales.get(id);
  const dues = pending.filter(row => row.sale.id === id);
  const first = dues[0];
  if (!sale || !first) return;
  const total = balance(sale);
  const openedDue = dues.find(row => row.id === dueId);
  modal('Registrar abono', `<div class="form-summary"><span>${escape(customers.get(sale.customer_id).name)} · Tarjeta #${cardNumber(id)}</span><strong>${money(total)} por cobrar</strong></div>
    ${openedDue && openedDue.id !== first.id ? `<p class="help">La cuota del ${dateText(openedDue.date, fullDate)} tiene una cuota anterior por pagar.</p>` : ''}
    <div class="fields">${amountField('Monto recibido (₡)', 'amount', undefined, { max: total / 100 })}
    ${methodField()}${field('Fecha', 'date', 'date', snapshot.today, `required min="${sale.date}" max="${snapshot.today}"`)}</div>
    <div class="actions amount-actions">${button('Usar monto de la primera cuota', '', 'payment-amount', `data-amount="${first.remaining}"`)}
    ${first.remaining < total ? button('Usar todo el saldo', '', 'payment-amount', `data-amount="${total}"`) : ''}</div>
    <section class="payment-allocation" aria-label="Aplicación del abono"><strong>Cómo se aplicará el abono</strong>
    <p class="help">Primero se cubre la cuota del ${dateText(first.date, fullDate)} (${money(first.remaining)} pendientes).</p>
    <div role="status" class="allocation-preview"></div></section>
    ${textarea('Nota del abono (opcional)', 'note', 280)}`, 'Guardar abono', form => {
    const body = formObject(form);
    return save('payment', { ...body, saleId: id, amount: cents(body.amount) }, 'Abono registrado.');
  });
  const form = $('#dialog-form');
  const amount = form.elements.amount;
  const preview = $('.allocation-preview', form);
  const update = () => {
    let remaining = cents(amount.value);
    if (!remaining || !amount.validity.valid) {
      preview.replaceChildren();
      return;
    }
    const lines = [];
    for (const due of dues) {
      const applied = Math.min(remaining, due.remaining);
      lines.push(`<div><dt>${dateText(due.date, fullDate)}</dt><dd>${money(applied)}</dd></div>`);
      remaining -= applied;
      if (!remaining) break;
    }
    preview.innerHTML = `<dl>${lines.join('')}</dl>`;
  };
  amount.addEventListener('input', update);
  for (const option of form.querySelectorAll('[data-action=payment-amount]')) {
    option.addEventListener('click', () => {
      amount.value = Number(option.dataset.amount) / 100;
      update();
      amount.focus();
    });
  }
}
function cardFollowupForm(id) {
  const sale = sales.get(id);
  if (!sale) return;
  modal('Alertas de seguimiento', `
    <label class="check followup-option unreachable"><input type="checkbox" name="unreachable" ${sale.followup?.unreachable ? 'checked' : ''}>
    <span><strong>Sin respuesta</strong><small>Marcala si todavía no lográs contactar al cliente.</small></span></label>
    <label class="check followup-option frequent-late"><input type="checkbox" name="frequentLate" ${sale.followup?.frequentLate ? 'checked' : ''}>
    <span><strong>Atrasos frecuentes</strong><small>Marcala si la tarjeta tiene un historial de atrasos repetidos.</small></span></label>`,
  'Guardar alertas', form => save('cardFollowup', {
    id, unreachable: form.elements.unreachable.checked, frequentLate: form.elements.frequentLate.checked
  }, 'Alertas actualizadas.'));
}
function cardNoteForm(id) {
  if (!sales.has(id)) return;
  modal('Agregar nota interna', `
    ${textarea('Nota interna', 'note', 1000, '', true)}
    <p class="help">La nota se queda en el seguimiento de esta tarjeta.</p>`,
  'Guardar nota', form => save('cardNote', { id, note: form.elements.note.value }, 'Nota guardada.'));
}
function productRow() {
  const available = snapshot.inventory.filter(item => item.stock > 0);
  return `<div class="product-edit">
    ${available.length ? `<div class="product-inventory">${selectField('Elegir del inventario', 'inventoryId', [['', 'Ingresar manualmente'], ...available.map(item => [
      item.id, `${[item.name, item.brand, item.presentation].filter(Boolean).join(' · ')} (${item.stock} disponibles)`
    ])], '', false)}</div>` : ''}
    ${field('Perfume', 'itemName', 'text', '', 'required maxlength="100"')}
    ${field('Cantidad', 'qty', 'number', 1, 'required min="1" max="1000" step="1"')}
    ${amountField('Precio por unidad (₡)', 'price')}
    ${iconButton('Quitar perfume', 'close', 'remove-row')}
    <details class="product-cost"><summary>Costo de compra (opcional)</summary>
    ${amountField('Costo de compra por unidad (₡)', 'cost', 0, { min: 0, required: false })}</details></div>`;
}
function editableDue(date, amount, minimum) {
  return `<div class="due-edit">
    ${field('Fecha de la cuota', 'dueDate', 'date', date, `required min="${minimum}"`)}
    ${amountField('Monto de la cuota', 'dueAmount', amount)}
    ${iconButton('Quitar cuota', 'close', 'remove-row')}</div>`;
}
function installmentGenerator() {
  return `<fieldset id="quick-plan" class="generator fields">
    <legend class="sr">Cuotas automáticas</legend>
    ${field('Número de cuotas', 'count', 'number', 2, 'required min="1" max="120" step="1"')}
    ${selectField('Frecuencia', 'interval', [[7, 'Semanal'], [14, 'Cada 14 días'], [15, 'Cada 15 días'], [30, 'Cada 30 días']], 14)}
    ${field('Primera cuota', 'firstDate', 'date', datePlus(snapshot.today, 14), `required min="${snapshot.today}"`)}
    <p id="quick-plan-preview" class="help full" role="status"></p>
    <button class="plain-action full" type="button" data-action="edit-installments">Editar cuotas una por una</button>
    </fieldset>
    <fieldset id="manual-plan" class="manual-plan" disabled hidden>
    <legend class="sr">Cuotas editadas</legend><div id="editable-dues"></div>
    <div class="actions">${button('Agregar cuota', 'plus', 'add-due')}
    <button class="plain-action" type="button" data-action="automatic-installments">Volver a cuotas automáticas</button></div></fieldset>`;
}
function getProducts(form) {
  const body = new FormData(form);
  const quantities = body.getAll('qty');
  const prices = body.getAll('price');
  const costs = body.getAll('cost');
  const inventoryIds = body.getAll('inventoryId');
  return body.getAll('itemName').map((name, index) => ({
    name, qty: Number(quantities[index]), price: cents(prices[index]), cost: cents(costs[index]),
    inventoryId: Number(inventoryIds[index]) || undefined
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
function customerOptions() {
  return snapshot.customers.map(customer => {
    const contact = customer.phone || customer.contact?.whatsapp || customer.contact?.email;
    return [customer.id, contact ? `${customer.name} · ${contact}` : customer.name];
  });
}
function startSale(customerId) {
  if (customers.has(customerId)) return saleForm(customerId);
  if (!snapshot.customers.length) return customerForm(undefined, true);
  recordPicker('¿Para quién es la venta?', 'Buscar cliente por nombre o teléfono', snapshot.customers.map(customer => ({
    id: customer.id, label: customer.name, detail: customer.contact?.whatsapp || customer.phone || customer.contact?.email,
    search: [customer.phone, customer.contact?.whatsapp, customer.contact?.email].filter(Boolean).join(' ')
  })), saleForm, button('Crear cliente', 'plus', 'customer-for-sale'));
}
function saleForm(customerId) {
  const customer = customers.get(customerId);
  if (!customer) return startSale();
  modal('Nueva venta', `<div id="sale-form-fields"><div class="form-stack">
    <div class="sale-client">
      <div class="person">${avatar(customer)}<div><small>Cliente</small><strong id="sale-client-name">${escape(customer.name)}</strong></div></div>
      ${snapshot.customers.length > 1 ? `<details class="sale-client-change"><summary>Cambiar cliente</summary>
      ${selectField('Cliente de la venta', 'customerId', customerOptions(), customerId)}</details>` :
      `<input type="hidden" name="customerId" value="${customerId}">`}
    </div>
    <fieldset><legend>Perfumes</legend><div id="products">${productRow()}</div>${button('Agregar perfume', 'plus', 'add-product')}
    ${snapshot.inventory.some(item => item.stock > 0) ? '<p class="help product-stock-hint">Las colonias que elijas del inventario descuentan unidades al guardar la venta.</p>' : ''}</fieldset>
    <details class="form-disclosure sale-date"><summary>Cambiar fecha de venta</summary>
      ${field('Fecha de venta', 'date', 'date', snapshot.today, `required min="1900-01-01" max="${snapshot.today}"`)}
    </details>
    <fieldset><legend>Pago de la venta</legend><div class="fields three">
      ${selectField('Cómo se paga', 'saleType', [['credit', 'A cuotas'], ['cash', 'De contado']], 'credit')}
      <div id="initial-field">${amountField('Pago inicial (₡)', 'initial', 0, { min: 0, required: false })}</div>
      <div id="method-field">${methodField()}</div></div></fieldset>
    <fieldset id="installments" data-mode="automatic"><legend>Cuotas</legend>${installmentGenerator()}</fieldset>
    <div class="form-summary three" id="sale-totals"></div>
    </div></div>`, 'Guardar venta y abrir tarjeta', form => {
    const body = formObject(form);
    const cash = body.saleType === 'cash';
    const total = saleTotal(form);
    const initial = cash ? total : cents(body.initial);
    const remaining = total - initial;
    if (remaining < 0) throw new Error('El pago inicial supera el total de la venta.');
    const manual = $('#installments', form).dataset.mode === 'manual';
    const dues = remaining ? manual ? formDues(form) : automaticDues(form, remaining) : [];
    if (!dues) throw new Error('Revisá el número de cuotas, el saldo y la fecha de la primera cuota.');
    if (sum(dues, row => row.amount) !== remaining) throw new Error('La suma de las cuotas debe coincidir con el saldo pendiente.');
    return save('sale', { customerId: Number(body.customerId), date: body.date, items: getProducts(form),
      cash, initial, method: body.method, dues }, 'Venta registrada y tarjeta creada.', result => { location.hash = `tarjeta/${result.id}`; });
  }, true);
  const form = $('#dialog-form');
  form.elements.firstDate.addEventListener('input', () => { form.elements.firstDate.dataset.custom = 'true'; });
  updateFormSummary();
}
function correctSaleForm(id) {
  const sale = sales.get(id);
  if (!sale) return;
  const customer = customers.get(sale.customer_id);
  const paid = sum(sale.dues, due => due.paid);
  const version = saleCorrectionVersion(sale.items, sale.dues);
  const correctedItems = form => {
    const values = new FormData(form);
    const prices = values.getAll('price');
    return values.getAll('itemName').map((name, index) => ({ name: name.trim(), price: cents(prices[index]) }));
  };
  const totalFor = items => sale.items.reduce((total, item, index) => total + item.qty * items[index].price, 0);

  modal('Corregir venta', `
    <p class="help">${escape(customer.name)} · Tarjeta #${cardNumber(id)} · Total actual ${money(sale.total)}</p>
    <div class="form-stack">${sale.items.map((item, index) => `<fieldset class="correction-item">
      <legend>Perfume ${index + 1} · ${countLabel(item.qty, 'unidad', 'unidades')}</legend>
      <div class="fields">${field('Nombre del perfume', 'itemName', 'text', item.name, 'required maxlength="100"')}
      ${amountField('Precio por unidad (₡)', 'price', item.price)}</div>
    </fieldset>`).join('')}</div>
    <div class="form-summary three correction-totals">
      <span>Nuevo total <strong id="correction-total"></strong></span>
      <span>Ya pagado <strong>${money(paid)}</strong></span>
      <span>Nuevo saldo <strong id="correction-balance"></strong></span>
    </div>
    <p class="help" role="status" id="correction-preview"></p>
    <details class="form-disclosure" id="correction-dues" hidden><summary>Ver ajuste de cuotas</summary><ul></ul></details>
    <p class="help">Los abonos mantienen sus montos y fechas. La corrección queda en el seguimiento interno.</p>`,
  'Guardar corrección', form => {
    const items = correctedItems(form);
    if (items.every((item, index) => item.price === sale.items[index].price && item.name === sale.items[index].name)) {
      throw new Error('Cambiá el nombre o el precio de al menos un perfume.');
    }
    const total = totalFor(items);
    if (total < paid) throw new Error('El total corregido es menor que los abonos registrados. Revisá el precio de la venta.');
    if (!correctedSchedule(sale.dues, total - sale.total, snapshot.today)) {
      throw new Error('La corrección dejaría sin saldo una cuota vinculada a abonos anulados. Revisá el precio.');
    }
    return save('correctSale', { id, items, version }, 'Venta corregida. Los abonos conservan sus importes.');
  }, true);

  const form = $('#dialog-form');
  const totalOutput = $('#correction-total', form);
  const balanceOutput = $('#correction-balance', form);
  const preview = $('#correction-preview', form);
  const details = $('#correction-dues', form);
  function update() {
    const total = totalFor(correctedItems(form));
    const adjustment = total >= paid ? correctedSchedule(sale.dues, total - sale.total, snapshot.today) : null;
    totalOutput.textContent = money(total);
    balanceOutput.textContent = adjustment ? money(total - paid) : '—';
    details.hidden = true;
    if (total < paid) {
      preview.textContent = 'El nuevo total debe cubrir todo lo que ya pagó el cliente.';
      return;
    }
    if (!adjustment) {
      preview.textContent = 'La corrección dejaría sin saldo una cuota vinculada a abonos anulados.';
      return;
    }
    if (adjustment.addition) {
      const { date, amount } = adjustment.addition;
      preview.textContent = `Se agrega una cuota de ${money(amount)} con vencimiento el ${dateText(date, fullDate)}.`;
      return;
    }
    if (adjustment.updates.length) {
      preview.textContent = 'El cambio se aplica a las últimas cuotas pendientes.';
      details.hidden = false;
      $('ul', details).innerHTML = adjustment.updates.map(due => `<li>${dateText(due.date, fullDate)} · ${
        due.amount ? `${money(due.amount - due.paid)} por cobrar` : 'Se quita esta cuota sin abonos'}</li>`).join('');
      return;
    }
    preview.textContent = 'Si el total queda igual, las cuotas conservan sus importes.';
  }
  form.addEventListener('input', update);
  update();
}
function automaticDues(form, remaining) {
  const count = Number(form.elements.count.value);
  const interval = Number(form.elements.interval.value);
  const first = form.elements.firstDate.value;
  const day = form.elements.date.value;
  if (!Number.isInteger(count) || count < 1 || count > 120 || ![7, 14, 15, 30].includes(interval) ||
      !first || !day || first < day || remaining < count) return null;
  const amount = Math.floor(remaining / count);
  return Array.from({ length: count }, (_, index) => ({
    date: datePlus(first, index * interval),
    amount: amount + (index < remaining % count ? 1 : 0)
  }));
}
function updateFormSummary() {
  const form = $('#dialog-form');
  if (!form) return;
  if ($('#sale-totals', form)) {
    const cash = form.elements.saleType.value === 'cash';
    const total = saleTotal(form);
    const initial = cash ? total : cents(form.elements.initial.value);
    const remaining = total - initial;
    const installments = $('#installments', form);
    const manual = installments.dataset.mode === 'manual';
    const noFinancing = cash || (total > 0 && remaining <= 0);
    const firstDate = form.elements.firstDate;
    const day = form.elements.date.value;
    const removeProducts = form.querySelectorAll('#products [data-action=remove-row]');
    for (const remove of removeProducts) remove.disabled = removeProducts.length === 1;
    const holder = customers.get(Number(form.elements.customerId.value));
    $('#sale-client-name', form).textContent = holder?.name ?? '';
    $('#initial-field', form).hidden = cash;
    form.elements.initial.disabled = cash;
    form.elements.initial.setCustomValidity(!cash && total > 0 && remaining < 0 ? 'El pago inicial supera el total de la venta.' : '');
    $('#method-field', form).hidden = !cash && initial <= 0;
    form.elements.method.disabled = !cash && initial <= 0;
    installments.hidden = noFinancing;
    installments.disabled = noFinancing;
    firstDate.min = day;
    if (!firstDate.dataset.custom && day) firstDate.value = datePlus(day, Number(form.elements.interval.value));
    if (manual) for (const input of form.querySelectorAll('[name=dueDate]')) input.min = day;
    const dues = noFinancing ? [] : manual ? formDues(form) : automaticDues(form, remaining);
    if (!noFinancing && !manual) {
      const preview = dues ? `${countLabel(dues.length, 'cuota', 'cuotas')} de ${money(dues[0].amount)}${dues.at(-1).amount !== dues[0].amount ? ` a ${money(dues.at(-1).amount)}` : ''}. Primera fecha: ${dateText(dues[0].date, fullDate)}.` :
        remaining > 0 ? 'Revisá el número de cuotas y la primera fecha.' : 'Las cuotas se calculan al ingresar el precio.';
      const output = $('#quick-plan-preview', form);
      if (output.textContent !== preview) output.textContent = preview;
    }
    $('#sale-totals', form).innerHTML = `<span>Total <strong>${money(total)}</strong></span><span>${cash ? 'Pago de contado' : 'Pago inicial'}
      <strong>${money(initial)}</strong></span><span>${manual && remaining > 0 ? 'Suma de cuotas' : 'Saldo pendiente'}
      <strong>${money(manual && remaining > 0 ? sum(dues ?? [], row => row.amount) : Math.max(0, remaining))}</strong></span>`;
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
  'Guardar nuevas cuotas', form => {
    const dues = formDues(form);
    if (sum(dues, row => row.amount) !== target) throw new Error('La suma de las cuotas debe coincidir con el saldo a distribuir.');
    return save('plan', { id, dues }, 'Cuotas actualizadas.');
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
  modal(payment ? 'Anular abono' : 'Anular gasto', `<p>${payment ? 'El abono de' : 'El gasto de'} <strong>${money(row.amount)}</strong> quedará marcado como anulado.
    ${payment ? 'El importe volverá al saldo por cobrar de la tarjeta.' : 'El importe dejará de contar en el balance de caja.'}</p>
    ${textarea('Motivo de la anulación', 'reason', 280, '', true)}`, payment ? 'Anular abono' : 'Anular gasto',
  form => save(action, { id, reason: form.elements.reason.value }, payment ? 'Abono anulado.' : 'Gasto anulado.'));
}
function colorFields(card) {
  return `${field('Título de tarjeta', 'title', 'text', card.title, 'maxlength="80"')}
    <div class="fields three">${field('Color principal', 'color', 'color', card.color)}
    ${field('Color del texto', 'textColor', 'color', card.textColor)}
    ${selectField('Estilo', 'layout', [['band', 'Franja'], ['outline', 'Contorno'], ['solid', 'Completo']], card.layout)}</div>
    ${textarea('Nota visible para el cliente', 'note', 400, card.note)}
    <label>Logo<input name="logo" type="file" accept="image/png,image/jpeg,image/webp"><small>PNG, JPG o WebP de hasta 290 KB.</small></label>
    ${card.logo ? '<label class="check"><input type="checkbox" name="removeLogo"> Quitar logo actual</label>' : ''}
    <div class="fields"><label class="check"><input type="checkbox" name="showPhone" ${card.showPhone ? 'checked' : ''}> Mostrar teléfono y WhatsApp</label>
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
  const interval = Number(form.elements.interval?.value ?? 14);
  target.insertAdjacentHTML('beforeend', editableDue(datePlus(formDues(form).at(-1)?.date || minimum || snapshot.today, interval), undefined, minimum));
  target.lastElementChild.querySelector('input').focus();
  updateFormSummary();
}
function chooseInstallmentMode(manual) {
  const form = $('#dialog-form');
  const error = $('.form-error', form);
  error.textContent = '';
  if (manual) {
    const remaining = saleTotal(form) - cents(form.elements.initial.value);
    const dues = automaticDues(form, remaining);
    if (!dues) {
      error.textContent = 'Ingresá un precio y una fecha válida para calcular las cuotas antes de editarlas.';
      return;
    }
    $('#editable-dues', form).innerHTML = dues.map(due => editableDue(due.date, due.amount, form.elements.date.value)).join('');
  }
  const quick = $('#quick-plan', form);
  const custom = $('#manual-plan', form);
  quick.disabled = quick.hidden = manual;
  custom.disabled = custom.hidden = !manual;
  $('#installments', form).dataset.mode = manual ? 'manual' : 'automatic';
  updateFormSummary();
  $(manual ? 'input' : '[name=count]', manual ? custom : quick).focus();
}
const mobileNav = matchMedia('(max-width: 820px)');
const mobileContext = matchMedia('(max-width: 1160px)');
function syncOverlay() {
  const overlay = (navOpen && mobileNav.matches) || (contextOpen && mobileContext.matches);
  main.inert = overlay;
  $('#topbar').inert = overlay;
  $('#mobile-dock').inert = overlay;
  $('#sidebar').inert = contextOpen && mobileContext.matches || mobileNav.matches && !navOpen;
  document.body.classList.toggle('overlay-open', overlay);
}
function closeOverlay() {
  navOpen = contextOpen = false;
  panelVisibility();
  if (overlayTrigger?.isConnected) overlayTrigger.focus();
}
function showDue(id, trigger) {
  const animateDetail = !mobileContext.matches || contextOpen;
  selected = id;
  contextCollapsed = false;
  contextOpen = mobileContext.matches;
  overlayTrigger = trigger;
  renderContext();
  if (animateDetail) $('.due-detail', context)?.classList.add('content-enter');
  panelVisibility();
  main.querySelectorAll('[data-action=select-due]').forEach(button => {
    const isSelected = Number(button.dataset.id) === selected;
    button.setAttribute('aria-pressed', String(isSelected));
    button.closest('tr, .due-card').classList.toggle('selected', isSelected);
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
  const tab = event.target.closest('.card-tab');
  if (tab && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
    event.preventDefault();
    const index = cardTabs.findIndex(([key]) => key === tab.dataset.value);
    const last = cardTabs.length - 1;
    const next = { ArrowLeft: (index + last) % cardTabs.length, ArrowRight: (index + 1) % cardTabs.length, Home: 0, End: last }[event.key];
    const [key] = cardTabs[next];
    activateCardTab(key);
    $('#card-tab-' + key).focus();
  }
  if (event.target.matches('[data-resize]') && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault();
    resizeNav(navWidth() + (event.key === 'ArrowLeft' ? -12 : 12), event.target);
  }
});
mobileNav.addEventListener('change', () => {
  closeOverlay();
  if (snapshot && route === 'cobros') renderList();
  const cardMenu = $('.card-action-menu', main);
  if (cardMenu) cardMenu.open = !mobileNav.matches;
});
mobileContext.addEventListener('change', closeOverlay);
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
  if (target.name === 'inventoryId' && target.closest('#products')) {
    const row = target.closest('.product-edit');
    const name = $('[name=itemName]', row);
    const item = snapshot.inventory.find(product => product.id === Number(target.value));
    name.readOnly = Boolean(item);
    $('[name=qty]', row).max = item ? Math.min(item.stock, 1000) : 1000;
    if (item) {
      name.value = [item.name, item.presentation].filter(Boolean).join(' · ');
      $('[name=price]', row).value = item.price / 100;
    }
    updateFormSummary();
  }
  if (target.id === 'chart-period') {
    days = Number(target.value);
    $('#chart-slot').innerHTML = chart();
    $('#chart-period').focus();
  }
  if (target.id === 'list-status') {
    filters.status = target.value;
    filters.page = 0;
    renderList(true);
  }
  if (target.id === 'report-month' && /^\d{4}-\d{2}$/.test(target.value)) {
    month = target.value;
    main.innerHTML = report();
    revealPage();
    $('#report-month').focus();
  }
});
dialog.addEventListener('cancel', event => {
  if (busy) event.preventDefault();
});
dialog.addEventListener('close', () => {
  if (!dialog.open && dialogTrigger?.isConnected) dialogTrigger.focus();
});
dialog.addEventListener('invalid', event => {
  for (let detail = event.target.closest('details'); detail; detail = detail.parentElement.closest('details')) {
    detail.open = true;
  }
}, true);
dialog.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !submitForm) return;
  const form = event.target;
  const submit = event.submitter ?? $('button[type=submit]', form);
  const buttons = form.querySelectorAll('button[type=submit]');
  const error = $('.form-error', form);
  const original = submit.textContent;
  error.textContent = '';
  busy = true;
  form.setAttribute('aria-busy', 'true');
  for (const button of buttons) button.disabled = true;
  submit.classList.add('saving');
  submit.textContent = 'Guardando…';
  try {
    await submitForm(form, submit);
  } catch (failure) {
    if (failure.status === 401) {
      await boot();
      toast('Tu sesión terminó. Iniciá sesión para continuar.');
    } else error.textContent = failure.message;
  } finally {
    busy = false;
    form.removeAttribute('aria-busy');
    for (const button of buttons) button.disabled = false;
    submit.classList.remove('saving');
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
    case 'agenda-filter':
    case 'filter': {
      if (action === 'agenda-filter') {
        filters.q = '';
        $('#list-search').value = '';
      }
      filters.status = value;
      filters.page = 0;
      for (const filter of main.querySelectorAll('[data-action=filter]')) filter.setAttribute('aria-pressed', String(filter.dataset.value === value));
      renderList(true);
      if (action === 'agenda-filter') {
        const title = $('#due-list-title');
        title.focus({ preventScroll: true });
        title.scrollIntoView({ block: 'start' });
      }
      return;
    }
    case 'sort':
      sortAscending = !sortAscending;
      filters.page = 0;
      renderList(true);
      $('[data-action=sort]')?.focus();
      return;
    case 'page':
      filters.page += Number(value);
      renderList(true);
      $('.table-scroll, .due-cards', main)?.focus();
      return;
    case 'select-due': return showDue(id, trigger);
    case 'card-tab': return activateCardTab(value);
    case 'card-info':
      cardInfoOpen = !cardInfoOpen;
      trigger.setAttribute('aria-expanded', String(cardInfoOpen));
      $('#card-info').hidden = !cardInfoOpen;
      return;
    case 'sale': return startSale(id);
    case 'correct-sale': return correctSaleForm(id);
    case 'customer': return customerForm(id);
    case 'inventory-item': return inventoryForm(id);
    case 'customer-for-sale': return customerForm(undefined, true);
    case 'pick-payment': return paymentPicker();
    case 'payment': return paymentForm(id, Number(trigger.dataset.due));
    case 'message': return messageForm(id, Number(trigger.dataset.due), Number(trigger.dataset.payment));
    case 'card-followup': return cardFollowupForm(id);
    case 'card-note': return cardNoteForm(id);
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
      target.lastElementChild.querySelector('select, input').focus();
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
    case 'edit-installments': return chooseInstallmentMode(true);
    case 'automatic-installments': return chooseInstallmentMode(false);
  }
});
boot();
