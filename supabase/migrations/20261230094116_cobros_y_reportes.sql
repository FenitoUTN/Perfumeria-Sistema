create function app_private.record_payment(p_sale uuid, p_amount bigint, p_paid_on date, p_request uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  card public.sales%rowtype;
  zone uuid;
  payment_id uuid;
  paid bigint;
begin
  if auth.uid() is null then raise exception 'Sin permiso'; end if;
  select * into card from public.sales where id = p_sale for update;
  if not found then raise exception 'Tarjeta no disponible'; end if;
  select zone_id into zone from public.customers where id = card.customer_id for share;
  if not app_private.can_access_zone(zone) then raise exception 'Tarjeta no disponible'; end if;

  select id into payment_id from public.payments where sale_id=p_sale and request_id=p_request and created_by=auth.uid();
  if found then return payment_id; end if;
  if p_request is null or p_paid_on is null or p_paid_on < card.sold_on
    or p_paid_on > timezone('America/Costa_Rica',now())::date
    then raise exception 'La fecha del abono está fuera del rango permitido'; end if;

  select coalesce(sum(amount),0) into paid from public.payments where sale_id=p_sale and voided_at is null;
  if p_amount is null or p_amount <= 0 then raise exception 'El abono debe ser mayor a cero'; end if;
  if p_amount > card.total - paid then raise exception 'El abono supera el saldo disponible'; end if;

  insert into public.payments(sale_id,kind,amount,paid_on,created_by,request_id)
  values(p_sale,'payment',p_amount,p_paid_on,auth.uid(),p_request) returning id into payment_id;
  return payment_id;
end
$$;

create function public.record_payment(p_sale uuid, p_amount bigint, p_paid_on date, p_request uuid)
returns uuid language sql security invoker set search_path = ''
as $$ select app_private.record_payment(p_sale,p_amount,p_paid_on,p_request) $$;

create function app_private.void_payment(p_sale uuid, p_payment uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not app_private.is_admin() then raise exception 'Solo administración puede anular abonos'; end if;
  if p_reason is null or length(trim(p_reason)) not between 3 and 400 then raise exception 'Escribe un motivo de 3 a 400 caracteres'; end if;
  perform id from public.sales where id = p_sale for update;
  update public.payments set voided_at=now(), voided_by=auth.uid(), void_reason=trim(p_reason)
  where id=p_payment and sale_id=p_sale and kind='payment' and voided_at is null;
  if not found then raise exception 'Este abono no está disponible para anular'; end if;
end
$$;

create function public.void_payment(p_sale uuid, p_payment uuid, p_reason text)
returns void language sql security invoker set search_path = ''
as $$ select app_private.void_payment(p_sale,p_payment,p_reason) $$;

revoke all on function app_private.record_payment(uuid,bigint,date,uuid), public.record_payment(uuid,bigint,date,uuid),
  app_private.void_payment(uuid,uuid,text), public.void_payment(uuid,uuid,text) from public, anon;
grant execute on function app_private.record_payment(uuid,bigint,date,uuid), public.record_payment(uuid,bigint,date,uuid),
  app_private.void_payment(uuid,uuid,text), public.void_payment(uuid,uuid,text) to authenticated;

create function app_private.installment_date(first_due date, cadence text, installment_number integer) returns date
language sql immutable strict set search_path = ''
as $$
  select case cadence
    when 'weekly' then first_due + (7 * installment_number)
    when 'fortnightly' then first_due + (15 * installment_number)
    when 'monthly' then (first_due + pg_catalog.make_interval(months => installment_number))::date end
$$;

create function app_private.installments_through(first_due date, cadence text, through_date date) returns integer
language sql immutable strict set search_path = ''
as $$
  with month_offset as (
    select (extract(year from through_date)::int - extract(year from first_due)::int)*12
       + extract(month from through_date)::int - extract(month from first_due)::int as n
  )
  select case when through_date < first_due then 0
    when cadence = 'weekly' then 1 + (through_date-first_due)/7
    when cadence = 'fortnightly' then 1 + (through_date-first_due)/15
    else n + (app_private.installment_date(first_due,cadence,n) <= through_date)::int end from month_offset
$$;

create view public.card_status with (security_invoker = true) as
with paid as (
  select sale_id, coalesce(sum(amount) filter(where kind='deposit'),0)::bigint as deposit,
    coalesce(sum(amount) filter(where kind<>'deposit'),0)::bigint as installments_paid
  from public.payments where voided_at is null group by sale_id
), amounts as (
  select s.*, coalesce(p.deposit,0) as deposit, coalesce(p.installments_paid,0) as installments_paid,
    s.total-coalesce(p.deposit,0)-coalesce(p.installments_paid,0) as balance,
    timezone('America/Costa_Rica',now())::date as business_day
  from public.sales s left join paid p on p.sale_id = s.id
), schedule as (
  select a.*, case when balance > 0 then app_private.installment_date(
      first_due,cadence,(installments_paid/installment)::int) end as next_due,
    (
      case when balance > 0 then least(total-deposit,
        app_private.installments_through(first_due,cadence,business_day-1)::bigint*installment)
        - installments_paid else 0 end
    ) as overdue_amount_raw,
    (
      case when balance > 0 then least(total-deposit,
        app_private.installments_through(first_due,cadence,business_day)::bigint*installment)
        - installments_paid else 0 end
    ) as due_amount_raw
  from amounts a
)
select id,number,customer_id,sold_on,first_due,cadence,installment,total,imported,
  deposit,installments_paid,balance,next_due,business_day,
  greatest(0,overdue_amount_raw) as overdue_amount,greatest(0,due_amount_raw) as due_amount,
  case when balance=0 then 'paid' when overdue_amount_raw>0 then 'overdue' else 'current' end as status,
  case when balance=0 then 0 else least(balance, installment - installments_paid % installment) end as suggested
from schedule;

revoke all on public.card_status from public, anon, authenticated;
grant select on public.card_status to authenticated;

create function public.card_history(p_sale uuid) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(history) order by paid_on,recorded_at,id),'[]'::jsonb)
  from (
    select p.id,p.paid_on,p.recorded_at,p.kind,p.amount,p.voided_at,p.void_reason,
      greatest(0, s.total - sum(case when p.voided_at is null then p.amount else 0 end)
        over(order by p.paid_on,p.recorded_at,p.id rows unbounded preceding)) as balance_after
    from public.payments p join public.sales s on s.id=p.sale_id where p.sale_id=p_sale
  ) history
$$;

create function public.collection_summary() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with calendar as (select timezone('America/Costa_Rica',now())::date as business_day),
  cards as (select * from public.card_status),
  totals as (
    select coalesce(sum(balance),0) as outstanding,
      count(distinct customer_id) filter(where status='overdue') as late_customers,
      count(*) filter(where due_amount>0) as route_count,
      count(*) filter(where due_amount>0 and next_due=business_day) as today_count
    from cards
  ),
  collected as (
    select coalesce(sum(p.amount) filter(where p.paid_on=c.business_day),0) as paid_today,
      coalesce(sum(p.amount),0) as paid_month
    from public.payments p join public.sales s on s.id=p.sale_id cross join calendar c
    where p.voided_at is null and p.kind<>'opening' and (not s.imported or p.kind<>'deposit')
      and p.paid_on between date_trunc('month',c.business_day)::date and c.business_day
  ),
  preview as (
    select cards.id,cards.status,cards.due_amount,cards.next_due,cards.number,c.name,z.name as zone
    from cards join public.customers c on c.id=cards.customer_id join public.zones z on z.id=c.zone_id
    where cards.due_amount>0
    order by (cards.next_due=cards.business_day) desc,lower(z.name),lower(c.name),cards.number limit 5
  )
  select to_jsonb(totals)||to_jsonb(collected)||jsonb_build_object('preview',
    (select coalesce(jsonb_agg(to_jsonb(preview)),'[]'::jsonb) from preview))
  from totals cross join collected
$$;

create function public.collection_route(p_offset integer default 0, p_overdue boolean default false) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(route) order by lower(zone),lower(name),number),'[]'::jsonb)
  from (
    select s.id,s.status,s.due_amount,s.next_due,s.number,c.name,c.address,z.name as zone
    from public.card_status s join public.customers c on c.id=s.customer_id join public.zones z on z.id=c.zone_id
    where s.due_amount > 0 and (not p_overdue or s.overdue_amount>0)
    order by lower(z.name),lower(c.name),s.number limit 26 offset greatest(0,p_offset)
  ) route
$$;

create function public.business_report(p_from date, p_through date) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare report jsonb;
begin
  if not app_private.is_admin() then raise exception 'Solo administración puede consultar reportes'; end if;
  if p_from is null or p_through is null or p_from > p_through then raise exception 'Revisa el rango de fechas'; end if;

  with sold as (
    select s.id,s.number,s.sold_on,s.total,c.name as customer
    from public.sales s join public.customers c on c.id=s.customer_id
    where not s.imported and s.sold_on between p_from and p_through
  ), costs as (
    select i.sale_id,sum(i.quantity::bigint*k.unit_cost) as cost
    from sold s join public.sale_items i on i.sale_id=s.id
      join public.sale_costs k using(sale_id,perfume_id) group by i.sale_id
  ), sales_rows as (
    select s.number,s.sold_on,s.total,s.customer,s.total-k.cost as margin
    from sold s join costs k on k.sale_id=s.id
  ), collection_rows as (
    select s.number,p.paid_on,p.amount,p.kind,p.voided_at,p.void_reason,c.name as customer
    from public.payments p join public.sales s on s.id=p.sale_id join public.customers c on c.id=s.customer_id
    where p.kind<>'opening' and (not s.imported or p.kind<>'deposit') and p.paid_on between p_from and p_through
  ), top_perfumes as (
    select concat(p.name,' · ',p.brand,' · ',p.size_ml,' ml') as perfume,
      sum(i.quantity)::bigint as units,sum(i.quantity::bigint*i.unit_price) as gross
    from sold s join public.sale_items i on i.sale_id=s.id join public.perfumes p on p.id=i.perfume_id
    group by p.id
  ), late as (
    select s.number,c.name as customer,z.name as zone,s.next_due,s.balance,s.overdue_amount
    from public.card_status s join public.customers c on c.id=s.customer_id join public.zones z on z.id=c.zone_id
    where s.status='overdue'
  )
  select jsonb_build_object(
    'sales',coalesce((select jsonb_agg(to_jsonb(r) order by r.sold_on desc,r.number desc) from sales_rows r),'[]'::jsonb),
    'payments',coalesce((select jsonb_agg(to_jsonb(r) order by r.paid_on desc,r.number desc) from collection_rows r),'[]'::jsonb),
    'perfumes',coalesce((select jsonb_agg(to_jsonb(r) order by r.units desc,r.perfume) from top_perfumes r),'[]'::jsonb),
    'overdue',coalesce((select jsonb_agg(to_jsonb(r) order by r.next_due,r.number) from late r),'[]'::jsonb),
    'sold',coalesce((select sum(total) from sales_rows),0),
    'margin',coalesce((select sum(margin) from sales_rows),0),
    'collected',coalesce((select sum(amount) from collection_rows where voided_at is null),0),
    'late_total',coalesce((select sum(overdue_amount) from late),0)
  ) into report;
  return report;
end
$$;

revoke all on function public.card_history(uuid), public.collection_summary(), public.collection_route(integer,boolean),
  public.business_report(date,date) from public, anon;
grant execute on function public.card_history(uuid), public.collection_summary(), public.collection_route(integer,boolean),
  public.business_report(date,date) to authenticated;

create function public.customer_history(p_customer uuid, p_offset integer default 0) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(h) order by paid_on desc,recorded_at desc,id desc),'[]'::jsonb)
  from (
    select p.id,p.sale_id,p.amount,p.kind,p.paid_on,p.recorded_at,p.voided_at,p.void_reason,s.number
    from public.payments p join public.sales s on s.id=p.sale_id
    where s.customer_id=p_customer
    order by paid_on desc,recorded_at desc,id desc limit 16 offset greatest(0,p_offset)
  ) h
$$;
revoke all on function public.customer_history(uuid,integer) from public, anon;
grant execute on function public.customer_history(uuid,integer) to authenticated;
