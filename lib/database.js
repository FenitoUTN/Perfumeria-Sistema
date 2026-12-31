import pg from 'pg';
import { readFileSync } from 'node:fs';
import { postgresTransaction, postgresTypes } from './postgres-transaction.js';

export function postgres(connectionString) {
  if (!connectionString) throw new Error('Falta configurar PANEL_DATABASE_URL.');
  const endpoint = new URL(connectionString);
  const supabase = endpoint.hostname.endsWith('.pooler.supabase.com') || endpoint.hostname.endsWith('.supabase.co');
  const ca = supabase ? readFileSync(new URL('./certs/supabase-ca.pem', import.meta.url), 'utf8') : undefined;
  for (const param of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'ssl']) endpoint.searchParams.delete(param);
  const pool = new pg.Pool({
    connectionString: endpoint.href,
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
    ssl: { rejectUnauthorized: true, ca },
    types: postgresTypes
  });
  pool.on('error', error => console.error('Conexión inactiva a PostgreSQL:', error.code ?? error.name));
  return {
    async transaction(mode, execute) {
      const client = await pool.connect();
      try {
        return await postgresTransaction(client, mode, execute);
      } finally {
        client.release();
      }
    },
    close: () => pool.end()
  };
}
