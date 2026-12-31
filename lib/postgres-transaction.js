import pg from 'pg';

function bigint(value) {
  const result = Number(value);
  if (!Number.isSafeInteger(result)) throw new RangeError('Importe fuera del rango permitido.');
  return result;
}

export const postgresTypes = {
  getTypeParser: (id, format) => id === 20 ? bigint : pg.types.getTypeParser(id, format)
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

export async function postgresTransaction(client, mode, execute) {
  await client.query(mode === 'read' ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN');
  try {
    await client.query('SET LOCAL search_path TO perfumeria_panel, pg_catalog');
    if (mode === 'business') await client.query('SELECT id FROM settings WHERE id = 1 FOR UPDATE');
    const result = await execute(postgresQueries(client));
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}
