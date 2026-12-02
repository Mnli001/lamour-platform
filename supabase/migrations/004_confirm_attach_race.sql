-- Phase 2 fix found on staging: concurrent confirmations of a Wire payment whose provider id was never
-- saved. The first call attaches the provider id; the others, waiting on the row lock, re-read the row
-- after it changed and no longer matched "provider_invoice_id is null", so they failed with
-- invoice_not_found. Now the invoice is locked by its id, and a provider id already attached by the
-- first call is accepted when it is the same payment (a different one is refused).
begin;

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

commit;
