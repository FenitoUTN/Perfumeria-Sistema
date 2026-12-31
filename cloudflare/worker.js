import { createServer } from 'node:http';
import { handleAsNodeRequest } from 'cloudflare:node';
import { env } from 'cloudflare:workers';
import pg from 'pg';
import { application } from '../lib/application.js';
import { postgresTransaction, postgresTypes } from '../lib/postgres-transaction.js';

const bridgePort = 8187;
const originHeader = 'x-perfumeria-request-origin';
const clientHeader = 'x-perfumeria-client-address';

const database = {
  async transaction(mode, execute) {
    const client = new pg.Client({
      connectionString: env.PANEL_DATABASE.connectionString,
      connectionTimeoutMillis: 5000,
      types: postgresTypes
    });
    let closing = false;
    client.on('error', error => {
      // The socket adapter can reject a pending read when client.end() closes it.
      if (closing && error instanceof TypeError && error.message === 'This socket has been closed.') return;
      console.error('Conexión a PostgreSQL:', error.code ?? error.name);
    });
    try {
      await client.connect();
      return await postgresTransaction(client, mode, execute);
    } finally {
      closing = true;
      await client.end().catch(() => {});
    }
  }
};

createServer(application({
  database,
  secure: true,
  setupCode: env.PANEL_SETUP_CODE,
  getOrigin: request => request.headers[originHeader],
  getClientAddress: request => request.headers[clientHeader]
})).listen(bridgePort);

export default {
  async fetch(request, bindings) {
    const url = new URL(request.url);
    if (url.pathname !== '/api' && !url.pathname.startsWith('/api/')) return bindings.ASSETS.fetch(request);
    if (!bindings.PANEL_DATABASE) {
      return Response.json({ error: 'Está pendiente configurar la base de Perfumería.' }, {
        status: 503, headers: { 'Cache-Control': 'no-store' }
      });
    }
    const headers = new Headers(request.headers);
    headers.set(originHeader, url.origin);
    headers.set(clientHeader, request.headers.get('CF-Connecting-IP') ?? '');
    return handleAsNodeRequest(bridgePort, new Request(request, { headers }));
  }
};
