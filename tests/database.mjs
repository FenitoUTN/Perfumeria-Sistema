import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";

export const admin = "00000000-0000-4000-8000-000000000001";
export const collector = "00000000-0000-4000-8000-000000000002";
export const central = "10000000-0000-4000-8000-000000000001";
export const north = "10000000-0000-4000-8000-000000000002";
export const ana = "20000000-0000-4000-8000-000000000001";
export const luz = "20000000-0000-4000-8000-000000000002";

export async function setup(stage = 3) {
  const db = await PGlite.create();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
  `);
  const directory = new URL("../supabase/migrations/", import.meta.url);
  const files = (await readdir(directory))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of files.slice(0, stage))
    await db.exec(await readFile(new URL(file, directory), "utf8"));
  await db.exec(`
    insert into auth.users values ('${admin}'), ('${collector}');
    insert into profiles values ('${admin}', 'Admin demo', 'admin'), ('${collector}', 'Cobrador demo', 'collector');
    insert into zones values ('${central}', 'Centro'), ('${north}', 'Norte');
    insert into collector_zones values ('${collector}', '${central}');
    insert into customers(id,name,cedula,phone,address,zone_id)
    values ('${ana}', 'Ana Ejemplo', 'DEMO-01', '00000001','Dirección ficticia','${central}'),
      ('${luz}', 'Luz Ejemplo', 'DEMO-02', '00000002','Dirección ficticia','${north}');
  `);
  return db;
}

export async function as(db, uid, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${uid ? "authenticated" : "anon"}`);
    if (uid)
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [
        uid,
      ]);
    return (await tx.query(sql, params)).rows;
  });
}
