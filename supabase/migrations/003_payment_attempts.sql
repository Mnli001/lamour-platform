-- Phase 2: payment attempts. Run once after supabase/schema.sql (new database: schema.sql, then this file).
--
-- A payment attempt is written to the database BEFORE Wire.mn is called, and its id is the Wire
-- Idempotency-Key and metadata.invoice_id. So a double click, a retry, a refresh or a lost response
-- reuses one Wire payment instead of opening a second one, and a Wire payment whose local record
-- could not be saved can always be matched back to its invoice.
begin;

-- provider id is filled in after Wire answers; until then the attempt is "being opened"
alter table public.qpay_invoices alter column provider_invoice_id drop not null;
alter table public.qpay_invoices add column checkout_url text check (checkout_url ~ '^https://');
alter table public.qpay_invoices add constraint qpay_invoices_paid_has_provider check (state <> 'paid' or provider_invoice_id is not null);
create index qpay_invoices_open_idx on public.qpay_invoices (museum_id, kind, tier, created_at) where state = 'pending';

/* Returns the open attempt for this museum, tier and kind, or opens one. Locks the museum row, so
   concurrent clicks for the same museum line up and all get the same attempt. */
create function public.begin_payment_attempt(
  p_museum_id text, p_tier public.museum_tier, p_kind text, p_amount integer, p_reuse_minutes integer
) returns table (id text, provider_invoice_id text, checkout_url text, reused boolean)
language plpgsql set search_path = '' as $$
declare
  inv public.qpay_invoices;
begin
  perform 1 from public.museums m where m.id = p_museum_id for update;
  if not found then raise exception 'museum_not_found' using errcode = 'P0002'; end if;
  select * into inv from public.qpay_invoices i
    where i.museum_id = p_museum_id and i.kind = p_kind and i.tier = p_tier and i.amount_mnt = p_amount
      and i.state = 'pending' and i.created_at > now() - make_interval(mins => p_reuse_minutes)
    order by i.created_at desc limit 1;
  if found then
    return query select inv.id, inv.provider_invoice_id, inv.checkout_url, true;
    return;
  end if;
  insert into public.qpay_invoices (museum_id, tier, kind, amount_mnt) values (p_museum_id, p_tier, p_kind, p_amount)
    returning * into inv;
  return query select inv.id, inv.provider_invoice_id, inv.checkout_url, false;
end;
$$;

/* Same as before, plus: the amount is required for real payments, and a Wire payment whose provider
   id was never saved is matched by its metadata invoice id (p_invoice_id) and attached first. */
drop function public.confirm_payment(text, text, integer, integer);
create function public.confirm_payment(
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
    select * into inv from public.qpay_invoices i where i.id = p_invoice_id and i.provider_invoice_id is null for update;
    if found then
      update public.qpay_invoices set provider_invoice_id = p_provider_invoice_id where id = inv.id;
      inv.provider_invoice_id := p_provider_invoice_id;
    end if;
  end if;
  if not found then raise exception 'invoice_not_found' using errcode = 'P0002'; end if;
  -- the Wire payment was opened for a different invoice than the one it points at here
  if p_invoice_id is not null and inv.id <> p_invoice_id then raise exception 'invoice_mismatch'; end if;
  if inv.state = 'cancelled' then raise exception 'invoice_cancelled'; end if;
  -- only the development simulator (provider ids local_…) may confirm without a provider-reported amount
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
  if mus.draft->>'tier' <> inv.tier::text then raise exception 'tier_changed'; end if;

  if inv.state = 'pending' then
    update public.qpay_invoices set state = 'paid', provider_payment_id = p_provider_payment_id, paid_at = now() where id = inv.id;
  end if;
  insert into public.published_museums as p (slug, museum_id, invoice_id, tier, payment_state, config, published_at)
  values (mus.slug, mus.id, inv.id, inv.tier, 'paid',
          jsonb_set(jsonb_set(mus.draft, '{giftMode}', 'true'), '{slug}', to_jsonb(mus.slug::text)), now())
  on conflict on constraint published_museums_pkey do update
    set invoice_id = excluded.invoice_id, tier = excluded.tier, config = excluded.config,
        published_at = excluded.published_at, paid_until = null
    where p.museum_id = excluded.museum_id;
  if not found then raise exception 'slug_taken'; end if;
  return query select mus.slug::text, mus.id, inv.tier;
end;
$$;

revoke all on function public.confirm_payment(text, text, integer, integer, text), public.begin_payment_attempt(text, public.museum_tier, text, integer, integer) from public, anon, authenticated;
grant execute on function public.confirm_payment(text, text, integer, integer, text), public.begin_payment_attempt(text, public.museum_tier, text, integer, integer) to service_role;

commit;
