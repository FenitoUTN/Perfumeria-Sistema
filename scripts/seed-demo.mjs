import { createClient } from "@supabase/supabase-js";

const {
  SUPABASE_URL: url,
  SUPABASE_PUBLISHABLE_KEY: publishable,
  SUPABASE_SECRET_KEY: secret,
  DEMO_PASSPHRASE: password,
  DEMO_SUPABASE_URL: confirmedUrl,
} = process.env;

if (
  !url ||
  !publishable ||
  !secret ||
  !password ||
  password.length < 12 ||
  url !== confirmedUrl
) {
  throw new Error(
    "Configura la URL de prueba dos veces, las claves y una contraseña de al menos 12 caracteres.",
  );
}

const options = {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
};
const service = createClient(url, secret, options);
const adminEmail = "admin@example.invalid";
const collectorEmail = "cobros@example.invalid";

function checked(result, label) {
  if (result.error || !result.data)
    throw new Error(`${label}: ${result.error?.message ?? "sin resultado"}`);
  return result.data;
}

async function ensureUser(email, name, role) {
  const existing = await service
    .from("profiles")
    .select("id")
    .eq("name", name)
    .maybeSingle();
  if (existing.error)
    throw new Error(
      "Aplica las migraciones en la base de prueba antes de cargar los datos.",
    );
  if (existing.data) return existing.data.id;
  const result = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  const id = checked(result, `Crear ${role}`).user.id;
  checked(
    await service
      .from("profiles")
      .insert({ id, name, role })
      .select("id")
      .single(),
    "Asignar perfil",
  );
  return id;
}

await ensureUser(adminEmail, "Administradora de prueba", "admin");
const collector = await ensureUser(
  collectorEmail,
  "Cobrador de prueba",
  "collector",
);
const client = createClient(url, publishable, options);
checked(
  await client.auth.signInWithPassword({ email: adminEmail, password }),
  "Ingreso de prueba",
);

const zones = {};
for (const name of ["Centro", "Norte"]) {
  let zone = await client
    .from("zones")
    .select("id")
    .eq("name", name)
    .maybeSingle();
  if (!zone.error && !zone.data)
    zone = await client.from("zones").insert({ name }).select("id").single();
  zones[name] = checked(zone, "Guardar zona").id;
}

const assigned = await service
  .from("collector_zones")
  .upsert({ collector_id: collector, zone_id: zones.Centro });
if (assigned.error) throw new Error(assigned.error.message);

const customers = [];
for (const [index, name, zone] of [
  [1, "Ana Ejemplo", "Centro"],
  [2, "Luz Ejemplo", "Centro"],
  [3, "Mar Ejemplo", "Norte"],
]) {
  customers.push(
    checked(
      await client
        .from("customers")
        .upsert(
          {
            name,
            cedula: `DEMO-${index}`,
            phone: `0000000${index}`,
            address: `Dirección ficticia, ${zone}`,
            zone_id: zones[zone],
          },
          { onConflict: "cedula_key" },
        )
        .select("id")
        .single(),
      "Guardar cliente",
    ).id,
  );
}

const perfumes = [];
for (const [name, brand, size, price, cost] of [
  ["Ámbar", "Aroma de prueba", 50, 28000, 15500],
  ["Rosa Blanca", "Aroma de prueba", 50, 22000, 11000],
  ["Cedro", "Aroma de prueba", 100, 32000, 19500],
]) {
  const existing = await client
    .from("perfumes")
    .select("id")
    .eq("name", name)
    .eq("brand", brand)
    .eq("size_ml", size)
    .maybeSingle();
  if (existing.error) throw new Error(existing.error.message);
  perfumes.push(
    existing.data?.id ??
      checked(
        await client.rpc("save_perfume", {
          p_id: null,
          p_name: name,
          p_brand: brand,
          p_size: size,
          p_price: price,
          p_cost: cost,
          p_stock: 20,
        }),
        "Guardar perfume",
      ),
  );
}

const businessDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Costa_Rica",
}).format(new Date());
function offset(days) {
  const date = new Date(`${businessDay}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

for (const [index, due, deposit] of [
  [0, 0, 8000],
  [1, -7, 6000],
  [2, 0, 12000],
]) {
  const request = `dc29abe0-5366-4c04-ad8f-9e87da11111${index}`;
  const sale = checked(
    await client.rpc("record_sale", {
      p_customer: customers[index],
      p_sold_on: offset(-14),
      p_first_due: offset(due),
      p_cadence: "weekly",
      p_installment: 4000,
      p_deposit: deposit,
      p_items: [{ perfume_id: perfumes[index], quantity: 1 }],
      p_request: request,
    }),
    "Emitir tarjeta",
  );

  if (index === 2) {
    const paid = await client
      .from("payments")
      .select("id")
      .eq("sale_id", sale)
      .eq("kind", "payment")
      .maybeSingle();
    if (!paid.data && !paid.error) {
      checked(
        await client.rpc("record_payment", {
          p_sale: sale,
          p_amount: 20000,
          p_paid_on: businessDay,
          p_request: "dc29abe0-5366-4c04-ad8f-9e87da111121",
        }),
        "Liquidar tarjeta de prueba",
      );
    }
  }
}

console.log(
  "Datos ficticios preparados. Cuentas: admin@example.invalid y cobros@example.invalid.",
);
