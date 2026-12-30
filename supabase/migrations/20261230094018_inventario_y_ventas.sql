create table public.perfumes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  brand text not null check (length(trim(brand)) between 1 and 100),
  size_ml integer not null check (size_ml between 1 and 10000),
  price integer not null check (price between 1 and 100000000),
  stock integer not null default 0 check (stock between 0 and 100000),
  unique (name, brand, size_ml)
);

create table public.perfume_costs (
  perfume_id uuid primary key references public.perfumes,
  cost integer not null check (cost between 0 and 100000000)
);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  number integer generated always as identity unique,
  customer_id uuid not null references public.customers,
  sold_on date not null,
  first_due date not null check (first_due >= sold_on),
  cadence text not null check (cadence in ('weekly', 'fortnightly', 'monthly')),
  installment integer not null check (installment between 1 and 100000000),
  total bigint not null check (total > 0),
  imported boolean not null default false,
  created_by uuid not null references public.profiles,
  request_id uuid not null,
  unique(created_by, request_id)
);
create index sales_customer on public.sales(customer_id);

create table public.sale_items (
  sale_id uuid references public.sales,
  perfume_id uuid references public.perfumes,
  description text not null,
  quantity integer not null check (quantity between 1 and 1000),
  unit_price integer not null check (unit_price > 0),
  primary key (sale_id, perfume_id)
);

create table public.sale_costs (
  sale_id uuid,
  perfume_id uuid,
  unit_cost integer not null check (unit_cost >= 0),
  primary key (sale_id, perfume_id),
  foreign key (sale_id, perfume_id) references public.sale_items
);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  perfume_id uuid not null references public.perfumes,
  sale_id uuid references public.sales,
  delta integer not null check (delta <> 0),
  created_at timestamptz not null default now(),
  created_by uuid not null references public.profiles
);
create index inventory_movements_perfume on public.inventory_movements(perfume_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales,
  kind text not null check (kind in ('deposit', 'payment', 'opening')),
  amount bigint not null check (amount > 0),
  paid_on date not null,
  recorded_at timestamptz not null default now(),
  created_by uuid not null references public.profiles,
  request_id uuid,
  voided_at timestamptz,
  voided_by uuid references public.profiles,
  void_reason text,
  unique (sale_id, request_id),
  check (
    (voided_at is null and voided_by is null and void_reason is null)
    or (voided_at is not null and voided_by is not null and void_reason is not null and length(trim(void_reason)) between 3 and 400)
  )
);
create index payments_sale on public.payments(sale_id);
create index payments_active_date on public.payments(paid_on) where voided_at is null;

create function app_private.can_access_customer(target uuid) returns boolean
language sql stable security invoker set search_path = ''
as $$ select exists(select 1 from public.customers where id = target) $$;

create function app_private.can_access_sale(target uuid) returns boolean
language sql stable security invoker set search_path = ''
as $$ select exists(select 1 from public.sales where id = target) $$;

revoke all on function app_private.can_access_customer(uuid), app_private.can_access_sale(uuid) from public, anon;
grant execute on function app_private.can_access_customer(uuid), app_private.can_access_sale(uuid) to authenticated;

alter table public.perfumes enable row level security;
alter table public.perfume_costs enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.sale_costs enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.payments enable row level security;

revoke all on public.perfumes, public.perfume_costs, public.sales, public.sale_items, public.sale_costs, public.inventory_movements, public.payments from public, anon, authenticated;
grant select on public.perfumes, public.perfume_costs, public.sales, public.sale_items, public.sale_costs, public.inventory_movements, public.payments to authenticated;

create policy perfumes_read on public.perfumes for select to authenticated
using (exists(select 1 from public.profiles where id = (select auth.uid())));
create policy perfume_costs_read on public.perfume_costs for select to authenticated using ((select app_private.is_admin()));
create policy sales_read on public.sales for select to authenticated using (app_private.can_access_customer(customer_id));
create policy items_read on public.sale_items for select to authenticated using (app_private.can_access_sale(sale_id));
create policy sale_costs_read on public.sale_costs for select to authenticated using ((select app_private.is_admin()));
create policy inventory_read on public.inventory_movements for select to authenticated using ((select app_private.is_admin()));
create policy payments_read on public.payments for select to authenticated using (app_private.can_access_sale(sale_id));

create function app_private.save_perfume(p_id uuid, p_name text, p_brand text, p_size integer, p_price integer, p_cost integer, p_stock integer)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  perfume uuid;
  old_stock integer := 0;
begin
  if auth.uid() is null or not app_private.is_admin() then raise exception 'Sin permiso'; end if;
  if p_id is null then
    insert into public.perfumes(name,brand,size_ml,price,stock)
    values(trim(p_name),trim(p_brand),p_size,p_price,p_stock)
    returning id into perfume;
  else
    select stock into strict old_stock from public.perfumes where id = p_id for update;
    update public.perfumes set name = trim(p_name), brand = trim(p_brand), size_ml = p_size,
      price = p_price, stock = coalesce(p_stock, stock) where id = p_id returning id into perfume;
  end if;
  insert into public.perfume_costs values(perfume,p_cost)
    on conflict(perfume_id) do update set cost = excluded.cost;
  if p_stock is not null and p_stock <> old_stock then
    insert into public.inventory_movements(perfume_id,delta,created_by)
    values(perfume,p_stock-old_stock,auth.uid());
  end if;
  return perfume;
end
$$;

create function public.save_perfume(p_id uuid, p_name text, p_brand text, p_size integer, p_price integer, p_cost integer, p_stock integer)
returns uuid language sql security invoker set search_path = ''
as $$ select app_private.save_perfume(p_id,p_name,p_brand,p_size,p_price,p_cost,p_stock) $$;

create function app_private.record_sale(
  p_customer uuid, p_sold_on date, p_first_due date, p_cadence text, p_installment integer,
  p_deposit bigint, p_items jsonb, p_request uuid, p_imported boolean default false, p_opening bigint default 0,
  p_cutoff date default null
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  cust public.customers%rowtype;
  product record;
  sale_id uuid;
  units jsonb;
  original_prices jsonb;
  gross bigint;
  line_count integer;
  business_day date := timezone('America/Costa_Rica', now())::date;
begin
  if auth.uid() is null then raise exception 'Sin permiso'; end if;
  select * into cust from public.customers where id = p_customer for share;
  if not found or not app_private.can_access_zone(cust.zone_id) or (p_imported and not app_private.is_admin())
    then raise exception 'Sin permiso para este cliente'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text || p_request::text, 0));
  select s.id into sale_id from public.sales s where s.created_by = auth.uid() and s.request_id = p_request;
  if found then return sale_id; end if;

  if p_request is null or p_imported is null or p_sold_on is null or p_sold_on > business_day
    or p_first_due is null or p_first_due < p_sold_on or p_deposit is null or p_deposit < 0
    or p_opening is null or p_opening < 0 or (not p_imported and (p_opening <> 0 or p_cutoff is not null))
    or (p_imported and (p_cutoff is null or p_cutoff < p_sold_on or p_cutoff > business_day))
    then raise exception 'Revisa las fechas y los montos de la venta'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
    then raise exception 'Selecciona los perfumes de la venta'; end if;
  if jsonb_array_length(p_items) not between 1 and 50 then raise exception 'Selecciona de uno a 50 perfumes'; end if;

  select jsonb_object_agg(x.perfume_id,x.quantity), jsonb_object_agg(x.perfume_id,x.unit_price), count(*)
  into units, original_prices, line_count
  from jsonb_to_recordset(p_items) as x(perfume_id uuid,quantity integer,unit_price integer);
  if (select count(*) from jsonb_object_keys(units)) <> line_count
    or exists (select 1 from jsonb_each_text(units) as x(id,q) where q is null or q::integer not between 1 and 1000)
    or (p_imported and exists (select 1 from jsonb_each_text(original_prices) as x(id,price) where price is null or price::integer not between 1 and 100000000))
    then raise exception 'Revisa las cantidades y los precios'; end if;

  perform p.id from public.perfumes p where units ? p.id::text order by p.id for update;
  if (select count(*) from public.perfumes p join public.perfume_costs c on c.perfume_id=p.id where units ? p.id::text) <> line_count
    then raise exception 'Algún perfume no está disponible'; end if;
  if not p_imported and exists (
    select 1 from public.perfumes p where units ? p.id::text and p.stock < (units ->> p.id::text)::integer
  ) then raise exception 'Existencias insuficientes para completar la venta'; end if;

  select sum((case when p_imported then (original_prices ->> p.id::text)::integer else p.price end)::bigint
    * (units ->> p.id::text)::integer) into gross
    from public.perfumes p where units ? p.id::text;
  if p_deposit > gross or p_opening > gross - p_deposit
    then raise exception 'La prima y los abonos superan el total'; end if;

  insert into public.sales(customer_id,sold_on,first_due,cadence,installment,total,imported,created_by,request_id)
    values(p_customer,p_sold_on,p_first_due,p_cadence,p_installment,gross,p_imported,auth.uid(),p_request)
    returning id into sale_id;
  for product in
    select p.*, c.cost, (units ->> p.id::text)::integer as qty
    from public.perfumes p join public.perfume_costs c on c.perfume_id=p.id where units ? p.id::text
  loop
    insert into public.sale_items values(sale_id,product.id,
      format('%s · %s · %s ml',product.name,product.brand,product.size_ml),product.qty,
      case when p_imported then (original_prices ->> product.id::text)::integer else product.price end);
    insert into public.sale_costs values(sale_id,product.id,product.cost);
    if not p_imported then
      update public.perfumes set stock = stock-product.qty where id = product.id;
      insert into public.inventory_movements(perfume_id,sale_id,delta,created_by)
        values(product.id,sale_id,-product.qty,auth.uid());
    end if;
  end loop;
  if p_deposit > 0 then
    insert into public.payments(sale_id,kind,amount,paid_on,created_by)
      values(sale_id,'deposit',p_deposit,p_sold_on,auth.uid());
  end if;
  if p_opening > 0 then
    insert into public.payments(sale_id,kind,amount,paid_on,created_by)
      values(sale_id,'opening',p_opening,p_cutoff,auth.uid());
  end if;
  return sale_id;
end
$$;

create function public.record_sale(
  p_customer uuid, p_sold_on date, p_first_due date, p_cadence text, p_installment integer,
  p_deposit bigint, p_items jsonb, p_request uuid, p_imported boolean default false, p_opening bigint default 0,
  p_cutoff date default null
)
returns uuid language sql security invoker set search_path = ''
as $$ select app_private.record_sale(p_customer,p_sold_on,p_first_due,p_cadence,p_installment,p_deposit,p_items,p_request,p_imported,p_opening,p_cutoff) $$;

revoke all on function app_private.save_perfume(uuid,text,text,integer,integer,integer,integer),
  public.save_perfume(uuid,text,text,integer,integer,integer,integer),
  app_private.record_sale(uuid,date,date,text,integer,bigint,jsonb,uuid,boolean,bigint,date),
  public.record_sale(uuid,date,date,text,integer,bigint,jsonb,uuid,boolean,bigint,date) from public, anon;
grant execute on function app_private.save_perfume(uuid,text,text,integer,integer,integer,integer),
  public.save_perfume(uuid,text,text,integer,integer,integer,integer),
  app_private.record_sale(uuid,date,date,text,integer,bigint,jsonb,uuid,boolean,bigint,date),
  public.record_sale(uuid,date,date,text,integer,bigint,jsonb,uuid,boolean,bigint,date) to authenticated;
