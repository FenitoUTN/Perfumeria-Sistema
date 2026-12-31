import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { business, check } from './business.js';

const derivePassword = promisify(scrypt);
const sessionSeconds = 8 * 60 * 60;
const sha256 = value => createHash('sha256').update(value).digest();
const sameSecret = (left, right) => timingSafeEqual(sha256(left), sha256(right));
const csp = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

function sessionId(request) {
  const id = /(?:^|;\s*)perfumeria_session=([0-9a-f]{64})(?:;|$)/.exec(request.headers.cookie || '')?.[1];
  return id ? sha256(id).toString('hex') : null;
}
function sessionCookie(value, seconds, secure) {
  return `perfumeria_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secure ? '; Secure' : ''}`;
}
async function readBody(request, limit) {
  check(request.headers['content-type']?.split(';')[0] === 'application/json', 'Formato de solicitud inválido.');
  let payload = request.body;
  if (payload === undefined) {
    payload = '';
    for await (const chunk of request.setEncoding('utf8')) {
      payload += chunk;
      check(Buffer.byteLength(payload) <= limit, 'La solicitud es demasiado grande.');
    }
  }
  const encoded = typeof payload === 'string' ? payload : JSON.stringify(payload);
  check(Buffer.byteLength(encoded) <= limit, 'La solicitud es demasiado grande.');
  let body;
  try { body = JSON.parse(encoded); } catch { check(false, 'Datos inválidos.'); }
  check(body && typeof body === 'object' && !Array.isArray(body), 'Solicitud inválida.');
  return body;
}
function json(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}
function session(queries, id) {
  return id ? queries.get('SELECT csrf FROM sessions WHERE id=? AND expires>?', id, Date.now()) : undefined;
}
async function countLogin(database, source, now) {
  return database.transaction('write', async ({ get, run }) => {
    await run('DELETE FROM auth_attempts WHERE window_end<=?', now);
    const row = await get(`INSERT INTO auth_attempts(source, attempts, window_end) VALUES (?,1,?)
      ON CONFLICT(source) DO UPDATE SET attempts=auth_attempts.attempts+1 RETURNING attempts`, source, now + 60_000);
    return row.attempts;
  });
}
export function application({
  database, secure = false, demo = false, getOrigin, assets, setupCode = '',
  getClientAddress = request => secure ? request.headers['x-vercel-forwarded-for'] : request.socket.remoteAddress
}) {
  const read = execute => database.transaction('read', execute);
  const write = execute => database.transaction('write', execute);

  async function authenticate(request, response, path, origin) {
    const id = sessionId(request);
    if (request.method === 'GET' && path === '/api/auth') {
      const { admin, loggedIn } = await read(async queries => ({
        admin: await queries.get('SELECT id FROM admin WHERE id=1'),
        loggedIn: Boolean(await session(queries, id))
      }));
      return json(response, 200, { authenticated: loggedIn, setup: !demo && !admin, setupCode: secure, demo });
    }
    if (request.method !== 'POST' || request.headers.origin !== origin) {
      return json(response, 403, { error: 'Recargá la página e intentá de nuevo.' });
    }
    if (path === '/api/auth/logout') {
      if (id) await write(({ run }) => run('DELETE FROM sessions WHERE id=?', id));
      response.setHeader('Set-Cookie', sessionCookie('', 0, secure));
      return json(response, 200, {});
    }
    if (!['/api/auth/login', '/api/auth/setup', '/api/auth/demo'].includes(path) || (path === '/api/auth/demo') !== demo) {
      return json(response, 404, { error: 'No se encontró la página.' });
    }
    const body = await readBody(request, 4096);
    const now = Date.now();
    const address = getClientAddress(request);
    const source = sha256(String(address || 'unknown')).toString('hex');
    if (await countLogin(database, source, now) > 8) {
      return json(response, 429, { error: 'Demasiados intentos. Esperá un minuto.' });
    }
    if (!demo) {
      const username = typeof body.username === 'string' ? body.username.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      check(username.length >= 2 && username.length <= 70 && password.length <= 256, 'Revisá el usuario y la contraseña.');
      if (path === '/api/auth/setup') {
        if (secure && !setupCode) return json(response, 503, { error: 'Falta configurar el código de activación.' });
        if (secure && (typeof body.setupCode !== 'string' || !sameSecret(body.setupCode, setupCode))) {
          return json(response, 403, { error: 'Código de activación incorrecto.' });
        }
        check(password.length >= 12, 'Usá al menos 12 caracteres para la contraseña.');
        const salt = randomBytes(16).toString('hex');
        const hash = await derivePassword(password, salt, 64);
        const result = await write(({ run }) => run(
          'INSERT INTO admin VALUES(1,?,?,?) ON CONFLICT(id) DO NOTHING', username, salt, hash.toString('hex')
        ));
        if (!result.changes) return json(response, 409, { error: 'La cuenta ya está configurada. Recargá la página.' });
      } else {
        const admin = await read(({ get }) => get('SELECT username,salt,password_hash FROM admin WHERE id=1'));
        const hash = await derivePassword(password, admin?.salt ?? 'unconfigured', 64);
        if (!admin || !timingSafeEqual(hash, Buffer.from(admin.password_hash, 'hex')) || username !== admin.username) {
          return json(response, 401, { error: 'Usuario o contraseña incorrectos.' });
        }
      }
    }
    const raw = randomBytes(32).toString('hex');
    await write(async ({ run }) => {
      if (id) await run('DELETE FROM sessions WHERE id=?', id);
      await run('DELETE FROM sessions WHERE expires<=?', now);
      await run('INSERT INTO sessions VALUES(?,?,?)', sha256(raw).toString('hex'), randomUUID(), now + sessionSeconds * 1000);
    });
    response.setHeader('Set-Cookie', sessionCookie(raw, sessionSeconds, secure));
    return json(response, 200, {});
  }

  return async function handle(request, response, routedPath) {
    try {
      response.setHeader('X-Content-Type-Options', 'nosniff');
      response.setHeader('Content-Security-Policy', csp);
      const origin = getOrigin(request);
      if (!origin) return json(response, 403, { error: 'Origen no permitido.' });
      const path = routedPath ?? new URL(request.url, origin).pathname;
      if (request.method === 'GET' && assets?.has(path)) {
        const [mime, data] = assets.get(path);
        response.writeHead(200, { 'Content-Type': mime.startsWith('text/') ? `${mime}; charset=utf-8` : mime, 'Cache-Control': 'no-cache' });
        return response.end(data());
      }
      if (path === '/api/auth' || path.startsWith('/api/auth/')) return await authenticate(request, response, path, origin);
      if (!path.startsWith('/api/')) return json(response, 404, { error: 'No se encontró la página.' });
      const id = sessionId(request);
      if (!id) return json(response, 401, { error: 'Iniciá sesión para continuar.' });
      if (request.method === 'GET' && path === '/api/state') {
        const state = await read(async queries => {
          const current = await session(queries, id);
          return current ? { ...await business(queries, demo).snapshot(), token: current.csrf } : null;
        });
        return state ? json(response, 200, state) : json(response, 401, { error: 'Iniciá sesión para continuar.' });
      }
      if (request.method !== 'POST') return json(response, 404, { error: 'No se encontró la página.' });
      if (request.headers.origin !== origin) return json(response, 403, { error: 'Recargá la página e intentá de nuevo.' });
      const body = await readBody(request, 500_000);
      check(/^[\da-f-]{36}$/i.test(body.requestId), 'Solicitud inválida.');
      const action = path.slice('/api/'.length);
      const result = await database.transaction('business', async queries => {
        const current = await session(queries, id);
        if (!current) return [401, { error: 'Iniciá sesión para continuar.' }];
        if (request.headers['x-app-token'] !== current.csrf) return [403, { error: 'Recargá la página e intentá de nuevo.' }];
        const operations = business(queries, demo);
        if (!operations.canRun(action)) return [404, { error: 'No se encontró la página.' }];
        return [200, await operations.transact(action, body.requestId, body)];
      });
      return json(response, ...result);
    } catch (error) {
      if (!error.status) console.error('Solicitud fallida:', error.code ?? error.name);
      if (!response.headersSent) json(response, error.status || 500, {
        error: error.status ? error.message : 'Ocurrió un error al procesar la solicitud.'
      });
    }
  };
}
