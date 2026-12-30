import { application } from '../lib/application.js';
import { business } from '../lib/business.js';
import { postgres } from '../lib/database.js';

const databaseUrl = process.env.PANEL_DATABASE_URL;
const demo = process.env.VERCEL_ENV === 'preview' && process.env.PANEL_DEV_DEMO === '1';
const database = databaseUrl ? postgres(databaseUrl) : null;
const handle = database ? application({
  database, demo,
  secure: true,
  setupCode: process.env.PANEL_SETUP_CODE,
  getOrigin: request => request.headers.host ? `https://${request.headers.host}` : null
}) : null;
let seed;

export default async function handler(request, response) {
  if (!handle) {
    response.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return response.end(JSON.stringify({ error: 'Está pendiente la configuración de la base de datos.' }));
  }
  const route = request.query?.route;
  const path = typeof route === 'string' && /^[A-Za-z]+(?:\/[A-Za-z]+)?$/.test(route) ? `/api/${route}` : '/api/handler';
  if (demo && path === '/api/auth/demo' && request.method === 'POST' &&
      request.headers.origin === `https://${request.headers.host}`) {
    seed ??= database.transaction('business', async queries => {
      const initialized = await queries.get('SELECT id FROM requests WHERE id=?', 'development-seed');
      if (initialized) return;
      await business(queries, true).seed();
      await queries.run('INSERT INTO requests VALUES(?,?,?)', 'development-seed', 'seed', '{}');
    }).catch(error => {
      seed = undefined;
      throw error;
    });
    try {
      await seed;
    } catch (error) {
      console.error('Preparación de datos de desarrollo:', error.code ?? error.name);
      response.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return response.end(JSON.stringify({ error: 'No se pudieron preparar los datos de desarrollo.' }));
    }
  }
  return handle(request, response, path);
}
