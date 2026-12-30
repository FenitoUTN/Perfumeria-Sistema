import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { schema } from './sqlite-schema.js';

export function sqlite(demo) {
  const directory = new URL('../data/', import.meta.url);
  if (!demo) mkdirSync(directory, { recursive: true, mode: 0o700 });
  const database = new DatabaseSync(demo ? ':memory:' : new URL('perfumeria.sqlite', directory));
  database.exec(schema);
  database.exec('BEGIN IMMEDIATE');
  try {
    const columns = database.prepare('PRAGMA table_info(customers)').all();
    if (!columns.some(column => column.name === 'contact')) {
      database.exec("ALTER TABLE customers ADD COLUMN contact TEXT NOT NULL DEFAULT '{}'");
    }
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    database.close();
    throw error;
  }
  const queries = {
    all: (sql, ...args) => database.prepare(sql).all(...args),
    get: (sql, ...args) => database.prepare(sql).get(...args),
    run: (sql, ...args) => database.prepare(sql).run(...args)
  };
  let previous = Promise.resolve();
  return {
    transaction(mode, execute) {
      const transaction = previous.then(async () => {
        database.exec(mode === 'read' ? 'BEGIN' : 'BEGIN IMMEDIATE');
        try {
          const result = await execute(queries);
          database.exec('COMMIT');
          return result;
        } catch (error) {
          database.exec('ROLLBACK');
          throw error;
        }
      });
      previous = transaction.catch(() => {});
      return transaction;
    },
    close: () => database.close()
  };
}
