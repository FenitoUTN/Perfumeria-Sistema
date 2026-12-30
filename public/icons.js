const paths = {
  logout: '<path d="M10 4H5v16h5m4-12 4 4-4 4m-5-4h9"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  message: '<path d="M4 18l-1 3 4-1a9 9 0 1 0-3-2ZM8 12h.01M12 12h.01M16 12h.01"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  bottle: '<path d="M9 3h6v4H9zM10 7v4m4-4v4M7 11h10l2 3v6a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-6zM9 16h6"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.3"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.3"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.3"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.3"/>',
  bag: '<path d="M5 8h14l1 12H4L5 8Zm4 2V6a3 3 0 1 1 6 0v4"/>',
  wallet: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M21 10h-5a2 2 0 0 0 0 4h5m-5-2h.01"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 5a3 3 0 0 1 0 6m2 3a4 4 0 0 1 3 4v2"/>',
  chart: '<path d="M4 4v16h16M9 15v-3m5 3V7m5 8V9"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M10 3h4l.5 2.3 2 .9 2-.9 2.2 3.4-1.6 1.6v2.4l1.6 1.6-2.2 3.4-2-.9-2 .9L14 20h-4l-.5-2.3-2-.9-2 .9-2.2-3.4 1.6-1.6v-2.4L3.3 8.7l2.2-3.4 2 .9 2-.9z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
  external: '<path d="M7 17 17 7M7 7h10v10"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<path d="M10.4 4.5 3 18a1.5 1.5 0 0 0 1.3 2.2h15.4A1.5 1.5 0 0 0 21 18L13.6 4.5a1.8 1.8 0 0 0-3.2 0ZM12 9v4m0 3h.01"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  card: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3m4 0h3"/>',
  edit: '<path d="m4 16-1 5 5-1L20 8a2.8 2.8 0 0 0-4-4L4 16zm10-10 4 4"/>',
  print: '<path d="M6 8V3h12v5M6 17H4a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2M6 14h12v7H6zM17 12h1"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  back: '<path d="M19 12H5m5 5-5-5 5-5"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>'
};
export function icon(name, size = 20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || ''}</svg>`;
}
