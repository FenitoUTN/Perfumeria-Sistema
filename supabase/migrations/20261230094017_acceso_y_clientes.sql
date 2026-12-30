create schema app_private;
revoke all on schema app_private from public;
grant usage on schema app_private to authenticated;

create table public.zones (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 1 and 80)
);

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  role text not null check (role in ('admin', 'collector'))
);

create table public.collector_zones (
  collector_id uuid references public.profiles on delete cascade,
  zone_id uuid references public.zones on delete cascade,
  primary key (collector_id, zone_id)
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  cedula text not null check (length(trim(cedula)) between 1 and 40),
  phone text not null check (length(regexp_replace(phone, '[^0-9]', '', 'g')) in (8,11)),
  address text not null check (length(trim(address)) between 1 and 400),
  zone_id uuid not null references public.zones,
  cedula_key text generated always as (regexp_replace(upper(cedula), '[^A-Z0-9]', '', 'g')) stored unique,
  phone_key text generated always as (regexp_replace(phone, '[^0-9]', '', 'g')) stored,
  check (cedula_key <> '')
);
create index customers_zone on public.customers(zone_id);

create function app_private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.profiles where id = (select auth.uid()) and role = 'admin') $$;

create function app_private.can_access_zone(target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select app_private.is_admin() or exists(
  select 1 from public.collector_zones cz join public.profiles p on p.id = cz.collector_id
  where cz.collector_id = (select auth.uid()) and p.role = 'collector' and cz.zone_id = target
) $$;

revoke all on function app_private.is_admin(), app_private.can_access_zone(uuid) from public, anon;
grant execute on function app_private.is_admin(), app_private.can_access_zone(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.zones enable row level security;
alter table public.collector_zones enable row level security;
alter table public.customers enable row level security;

revoke all on public.profiles, public.zones, public.collector_zones, public.customers from public, anon, authenticated;
grant select on public.profiles, public.zones, public.collector_zones, public.customers to authenticated;
grant insert, update on public.customers to authenticated;
grant insert on public.zones to authenticated;
grant select, insert on public.profiles to service_role;
grant select, insert, update on public.collector_zones to service_role;

create policy profiles_read on public.profiles for select to authenticated using (id = (select auth.uid()) or (select app_private.is_admin()));
create policy zones_read on public.zones for select to authenticated using (app_private.can_access_zone(id));
create policy zones_create on public.zones for insert to authenticated with check ((select app_private.is_admin()));
create policy assignments_read on public.collector_zones for select to authenticated using (collector_id = (select auth.uid()) or (select app_private.is_admin()));
create policy customers_read on public.customers for select to authenticated using (app_private.can_access_zone(zone_id));
create policy customers_create on public.customers for insert to authenticated with check ((select app_private.is_admin()));
create policy customers_update on public.customers for update to authenticated using ((select app_private.is_admin())) with check ((select app_private.is_admin()));

create function public.search_customers(term text default '', page_offset integer default 0)
returns setof public.customers language sql stable security invoker set search_path = ''
as $$
  select * from public.customers
  where position(lower(trim(term)) in lower(name)) > 0 or
    (regexp_replace(upper(term), '[^A-Z0-9]', '', 'g') <> '' and position(regexp_replace(upper(term), '[^A-Z0-9]', '', 'g') in cedula_key) > 0) or
    (term ~ '^[+0-9 ().-]+$' and regexp_replace(term, '[^0-9]', '', 'g') <> '' and position(regexp_replace(term, '[^0-9]', '', 'g') in phone_key) > 0)
  order by lower(name), id
  limit 26 offset greatest(0, page_offset)
$$;
revoke all on function public.search_customers(text,integer) from public, anon;
grant execute on function public.search_customers(text,integer) to authenticated;
