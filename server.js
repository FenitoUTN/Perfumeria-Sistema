import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { application } from './lib/application.js';
import { business } from './lib/business.js';
import { sqlite } from './lib/local-database.js';

const demo = process.argv.includes('--demo');
const port = Number(process.env.PORT || (demo ? 4173 : 4174));
const database = sqlite(demo);
if (demo) await database.transaction('business', queries => business(queries, true).seed());
const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
function asset(file, mime) {
  return [mime, () => readFileSync(new URL('./public/' + file, import.meta.url))];
}
const assets = new Map([
  ['/', asset('index.html', 'text/html')],
  ['/app.js', asset('app.js', 'text/javascript')],
  ['/contact.js', asset('contact.js', 'text/javascript')],
  ['/sale-correction.js', asset('sale-correction.js', 'text/javascript')],
  ['/style.css', asset('style.css', 'text/css')],
  ['/icons.js', asset('icons.js', 'text/javascript')],
  ['/login-perfume.webp', asset('login-perfume.webp', 'image/webp')]
]);

createServer(application({
  database, demo, assets,
  getOrigin: request => allowedHosts.has(request.headers.host) ? `http://${request.headers.host}` : null
})).listen(port, '127.0.0.1', () => console.log(`Perfumería${demo ? ' (demostración)' : ''} · http://127.0.0.1:${port}`));
