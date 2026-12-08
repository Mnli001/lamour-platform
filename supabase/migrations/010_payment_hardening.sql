-- Backend & payment hardening:
-- 1. Never strand a paid customer if draft.tier changed mid-checkout: always publish at the paid inv.tier.
-- 2. Enforce coupon max_uses atomically across concurrent pending invoices (prevents 1-99% coupon over-use).
-- 3. Single-query get_media_access() lookup for /api/media/[filename] (halves DB round-trips per media request).
-- Run once in Supabase SQL Editor after 009_coupons.sql.
begin;

-- 1 & 2. Update begin_payment_attempt to lock & check coupon max_uses including active pending invoices.
create or replace function public.begin_payment_attempt(
  p_museum_id text,
  p_tier public.museum_tier,
  p_kind text,
  p_amount integer,
  p_reuse_minutes integer,
  p_coupon_code text default null
) returns table (id text, provider_invoice_id text, checkout_url text, reused boolean)
language plpgsql set search_path = '' as $$
declare
  inv public.qpay_invoices;
  cpn public.coupons;
  active_pending integer := 0;
begin
  perform 1 from public.museums m where m.id = p_museum_id for update;
  if not found then raise exception 'museum_not_found' using errcode = 'P0002'; end if;

  select * into inv from public.qpay_invoices i
    where i.museum_id = p_museum_id
      and i.kind = p_kind
      and i.tier = p_tier
      and i.amount_mnt = p_amount
      and i.coupon_code is not distinct from p_coupon_code
      and i.state = 'pending'
      and i.created_at > now() - make_interval(mins => p_reuse_minutes)
    order by i.created_at desc limit 1;
  if found then
    return query select inv.id, inv.provider_invoice_id, inv.checkout_url, true;
    return;
  end if;

  if p_coupon_code is not null then
    select * into cpn from public.coupons c where c.code = p_coupon_code for update;
    if not found then raise exception 'coupon_not_found'; end if;
    if cpn.disabled then raise exception 'coupon_disabled'; end if;
    if cpn.expires_at is not null and cpn.expires_at <= now() then raise exception 'coupon_expired'; end if;
    if cpn.max_uses is not null then
      select count(*)::integer into active_pending
        from public.qpay_invoices i
        where i.coupon_code = p_coupon_code
          and i.state = 'pending'
          and i.museum_id <> p_museum_id
          and i.created_at > now() - make_interval(mins => p_reuse_minutes);
      if cpn.used_count + active_pending >= cpn.max_uses then
        raise exception 'coupon_used';
      end if;
    end if;
  end if;

  insert into public.qpay_invoices (museum_id, tier, kind, amount_mnt, coupon_code)
    values (p_museum_id, p_tier, p_kind, p_amount, p_coupon_code)
    returning * into inv;
  return query select inv.id, inv.provider_invoice_id, inv.checkout_url, false;
end;
$$;

-- 1. Update confirm_payment to always publish at the paid inv.tier (never stranding a paid customer if draft.tier changed).
create or replace function public.confirm_payment(
  p_provider_invoice_id text, p_provider_payment_id text, p_paid_amount integer, p_storage_days integer,
  p_invoice_id text default null
) returns table (slug text, museum_id text, tier public.museum_tier)
language plpgsql set search_path = '' as $$
declare
  inv public.qpay_invoices;
  mus public.museums;
  pub public.published_museums;
  period interval := make_interval(days => p_storage_days);
begin
  select * into inv from public.qpay_invoices i where i.provider_invoice_id = p_provider_invoice_id for update;
  if not found and p_invoice_id is not null then
    select * into inv from public.qpay_invoices i where i.id = p_invoice_id for update;
    if found then
      if inv.provider_invoice_id is null then
        update public.qpay_invoices set provider_invoice_id = p_provider_invoice_id where id = inv.id;
        inv.provider_invoice_id := p_provider_invoice_id;
      elsif inv.provider_invoice_id <> p_provider_invoice_id then
        raise exception 'invoice_mismatch';
      end if;
    end if;
  end if;
  if not found then raise exception 'invoice_not_found' using errcode = 'P0002'; end if;
  if p_invoice_id is not null and inv.id <> p_invoice_id then raise exception 'invoice_mismatch'; end if;
  if inv.state = 'cancelled' then raise exception 'invoice_cancelled'; end if;
  if p_paid_amount is null and p_provider_invoice_id not like 'local\_%' then raise exception 'amount_missing'; end if;

  if inv.kind = 'renew' then
    select * into pub from public.published_museums p where p.museum_id = inv.museum_id for update;
    if not found then raise exception 'museum_not_found' using errcode = 'P0002'; end if;
    if inv.state = 'pending' then
      if p_paid_amount is not null and p_paid_amount <> inv.amount_mnt then raise exception 'amount_mismatch'; end if;
      update public.qpay_invoices set state = 'paid', provider_payment_id = p_provider_payment_id, paid_at = now() where id = inv.id;
      update public.published_museums p
        set paid_until = greatest(now(), coalesce(pub.paid_until, pub.published_at + period)) + period
        where p.slug = pub.slug;
      if inv.coupon_code is not null then
        update public.coupons
          set used_count = used_count + 1, last_used_at = now(), last_museum_slug = pub.slug::text
          where code = inv.coupon_code;
      end if;
    end if;
    return query select pub.slug::text, inv.museum_id, inv.tier;
    return;
  end if;

  if inv.state = 'paid' then
    select * into pub from public.published_museums p where p.invoice_id = inv.id;
    if found then return query select pub.slug::text, inv.museum_id, inv.tier; return; end if;
  end if;

  select * into mus from public.museums m where m.id = inv.museum_id for update;
  if not found or mus.slug is null then raise exception 'museum_not_ready'; end if;
  if p_paid_amount is not null and p_paid_amount <> inv.amount_mnt then raise exception 'amount_mismatch'; end if;

  if inv.state = 'pending' then
    update public.qpay_invoices set state = 'paid', provider_payment_id = p_provider_payment_id, paid_at = now() where id = inv.id;
    if inv.coupon_code is not null then
      update public.coupons
        set used_count = used_count + 1, last_used_at = now(), last_museum_slug = mus.slug::text
        where code = inv.coupon_code;
    end if;
  end if;

  insert into public.published_museums as p (slug, museum_id, invoice_id, tier, payment_state, config, published_at)
  values (
    mus.slug, mus.id, inv.id, inv.tier, 'paid',
    jsonb_set(
      jsonb_set(
        jsonb_set(mus.draft, '{giftMode}', 'true'),
        '{slug}', to_jsonb(mus.slug::text)
      ),
      '{tier}', to_jsonb(inv.tier::text)
    ),
    now()
  )
  on conflict on constraint published_museums_pkey do update
    set invoice_id = excluded.invoice_id, tier = excluded.tier, config = excluded.config,
        published_at = excluded.published_at, paid_until = null
    where p.museum_id = excluded.museum_id;
  if not found then raise exception 'slug_taken'; end if;
  return query select mus.slug::text, mus.id, inv.tier;
end;
$$;

-- 3. Single-query media ownership & closed-status lookup for /api/media/[filename].
create or replace function public.get_media_access(p_name text)
returns table (museum_id text, published_at timestamptz, paid_until timestamptz)
language sql stable set search_path = '' as $$
  select m.museum_id, p.published_at, p.paid_until
    from public.media m
    left join public.published_museums p on p.museum_id = m.museum_id
    where m.name = p_name
    limit 1;
$$;

revoke all on function
  public.begin_payment_attempt(text, public.museum_tier, text, integer, integer, text),
  public.confirm_payment(text, text, integer, integer, text),
  public.get_media_access(text)
from public, anon, authenticated;

grant execute on function
  public.begin_payment_attempt(text, public.museum_tier, text, integer, integer, text),
  public.confirm_payment(text, text, integer, integer, text),
  public.get_media_access(text)
to service_role;

commit;
