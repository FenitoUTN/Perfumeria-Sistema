export const schema = `
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '{}');
  CREATE TABLE IF NOT EXISTS inventory(id INTEGER PRIMARY KEY,
    name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 75), brand TEXT NOT NULL DEFAULT '' CHECK(length(brand) <= 70),
    presentation TEXT NOT NULL DEFAULT '' CHECK(length(presentation) <= 22),
    price INTEGER NOT NULL CHECK(price BETWEEN 1 AND 100000000000), stock INTEGER NOT NULL CHECK(stock BETWEEN 0 AND 1000000));
  CREATE TABLE IF NOT EXISTS sales(id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers,
    date TEXT NOT NULL, items TEXT NOT NULL, total INTEGER NOT NULL CHECK(total > 0), card TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS dues(id INTEGER PRIMARY KEY, sale_id INTEGER NOT NULL REFERENCES sales,
    date TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0));
  CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY, sale_id INTEGER NOT NULL REFERENCES sales,
    date TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0), method TEXT NOT NULL, note TEXT NOT NULL,
    reversed_on TEXT, reason TEXT);
  CREATE TABLE IF NOT EXISTS allocations(payment_id INTEGER NOT NULL REFERENCES payments,
    due_id INTEGER NOT NULL REFERENCES dues, amount INTEGER NOT NULL CHECK(amount > 0), PRIMARY KEY(payment_id,due_id));
  CREATE TABLE IF NOT EXISTS expenses(id INTEGER PRIMARY KEY, date TEXT NOT NULL, concept TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK(amount > 0), method TEXT NOT NULL, reversed_on TEXT, reason TEXT);
  CREATE TABLE IF NOT EXISTS card_followup(
    sale_id INTEGER PRIMARY KEY REFERENCES sales(id),
    unreachable INTEGER NOT NULL CHECK(unreachable IN (0,1)),
    frequent_late INTEGER NOT NULL CHECK(frequent_late IN (0,1)));
  CREATE TABLE IF NOT EXISTS card_notes(
    id INTEGER PRIMARY KEY, sale_id INTEGER NOT NULL REFERENCES sales(id),
    body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 1000), created_at TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS card_notes_sale_idx ON card_notes(sale_id,id DESC);
  CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY CHECK(id=1), name TEXT NOT NULL, card TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY, action TEXT NOT NULL, result TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS admin(id INTEGER PRIMARY KEY CHECK(id=1), username TEXT NOT NULL,
    salt TEXT NOT NULL, password_hash TEXT NOT NULL);
  INSERT OR IGNORE INTO settings VALUES(1,'Perfumería','{}');

  CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, csrf TEXT NOT NULL, expires BIGINT NOT NULL);
  CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires);
  CREATE TABLE IF NOT EXISTS auth_attempts(source TEXT PRIMARY KEY, attempts INTEGER NOT NULL, window_end BIGINT NOT NULL);
`;
