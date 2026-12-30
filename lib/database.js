import pg from 'pg';
import { readFileSync } from 'node:fs';

const schema = 'perfumeria_panel';
const bigint = value => {
  const result = Number(value);
  if (!Number.isSafeInteger(result)) throw new RangeError('Importe fuera del rango permitido.');
  return result;
};

function postgresQueries(client) {
  function query(sql, args) {
    let index = 0;
    return client.query(sql.replace(/\?/g, () => '$' + ++index), args);
  }
  return {
    all: async (sql, ...args) => (await query(sql, args)).rows,
    get: async (sql, ...args) => (await query(sql, args)).rows[0],
    run: async (sql, ...args) => ({ changes: (await query(sql, args)).rowCount })
  };
}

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
    types: { getTypeParser: (id, format) => id === 20 ? bigint : pg.types.getTypeParser(id, format) }
  });
  pool.on('error', error => console.error('Conexión inactiva a PostgreSQL:', error.code ?? error.name));
  return {
    async transaction(mode, execute) {
      const client = await pool.connect();
      try {
        await client.query(mode === 'read' ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
        await client.query(`SET LOCAL search_path TO ${schema}, pg_catalog`);
        if (mode === 'business') await client.query('SELECT id FROM settings WHERE id = 1 FOR UPDATE');
        const result = await execute(postgresQueries(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end()
  };
}
