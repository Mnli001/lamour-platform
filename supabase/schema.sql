-- L'AMOUR database. Run once in a new Supabase project (SQL editor or psql); all-or-nothing.
-- Prices, the storage period and the shape of a museum live in the app (src/lib/museum-contract.mjs,
-- src/lib/site.ts); the database stores what the server computed and enforces the shape.
begin;

create type public.museum_tier as enum ('1d', '2d', '3d');
create type public.payment_state as enum ('pending', 'paid', 'cancelled');
create domain public.gift_slug as text check (
  length(value) between 1 and 64 and value ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
);

-- Mirrors matchesMuseumContract() in src/lib/museum-contract.mjs, and also rejects unknown keys.
create function public.valid_museum_config(doc jsonb) returns boolean
language sql immutable strict set search_path = '' as $$
  select (
    jsonb_typeof(doc) = 'object' and doc->'v' = '2'::jsonb
    and doc ?& array['v','id','tier','slug','him','her','start','letter','creatorRole','giftMode','look','frames','sculpt']
    and doc - array['v','id','tier','slug','him','her','start','letter','creatorRole','giftMode','look','frames','sculpt'] = '{}'::jsonb
    and doc->>'tier' in ('1d','2d','3d') and doc->>'creatorRole' in ('him','her')
    and not exists (
      select 1 from unnest(array['id','slug','him','her','start','letter']) k
      where jsonb_typeof(doc->k) is distinct from 'string'
    )
    and length(doc->>'id') > 0
    and jsonb_typeof(doc->'giftMode') = 'boolean'
    and jsonb_typeof(doc->'look') = 'object'
    and (doc->'look') - array['skinHim','skinHer','hairHim','hairHer','dress','suit',
      'eyeHim','eyeHer','browHim','browHer','hairStyleHim','hairStyleHer','lipHer'] = '{}'::jsonb
    -- required look fields: integers in [0, limit) — limits as in LOOK_LIMITS
    and not exists (
      select 1 from (values ('skinHim',5),('skinHer',5),('hairHim',5),('hairHer',5),('dress',8),('suit',6)) as v(k,lim)
      where jsonb_typeof(doc->'look'->k) is distinct from 'number'
        or not ((doc->'look'->>k) ~ '^[0-9]+$' and (doc->'look'->>k)::int < lim)
    )
    -- optional look fields — limits as in OPTIONAL_LOOK_LIMITS
    and not exists (
      select 1 from (values ('eyeHim',5),('eyeHer',5),('browHim',4),('browHer',4),('hairStyleHim',4),('hairStyleHer',4),('lipHer',4)) as v(k,lim)
      where (doc->'look') ? k and (jsonb_typeof(doc->'look'->k) is distinct from 'number'
        or not ((doc->'look'->>k) ~ '^[0-9]+$' and (doc->'look'->>k)::int < lim))
    )
    and jsonb_typeof(doc->'frames') = 'array' and jsonb_array_length(doc->'frames') = 12
    and not exists (
      select 1 from jsonb_array_elements(doc->'frames') f
      where not (jsonb_typeof(f) = 'object'
        and f ?& array['title','date','desc','mediaUrl','mediaType']
        and f - array['title','date','desc','mediaUrl','mediaType'] = '{}'::jsonb
        and jsonb_typeof(f->'title') = 'string' and jsonb_typeof(f->'date') = 'string' and jsonb_typeof(f->'desc') = 'string'
        and ((f->'mediaType' = 'null'::jsonb and f->'mediaUrl' in ('null'::jsonb,'""'::jsonb))
          or (f->>'mediaType' in ('image','video') and jsonb_typeof(f->'mediaUrl') = 'string' and length(f->>'mediaUrl') > 0))) is true
    )
    and jsonb_typeof(doc->'sculpt') = 'array' and jsonb_array_length(doc->'sculpt') = 3
    and not exists (
      select 1 from jsonb_array_elements(doc->'sculpt') s
      where not (jsonb_typeof(s) = 'object'
        and s - array['title','sub','desc'] = '{}'::jsonb
        and jsonb_typeof(s->'title') = 'string' and jsonb_typeof(s->'sub') = 'string' and jsonb_typeof(s->'desc') = 'string') is true
    )
  ) is true;
$$;

create table public.museums (
  id text primary key,
  slug public.gift_slug unique,
  draft jsonb not null check (public.valid_museum_config(draft)),
  edit_token_hash text not null check (edit_token_hash ~ '^[0-9a-f]{64}$'),
  recovery_phone text check (length(recovery_phone) <= 32),
  recovery_email text check (length(recovery_email) <= 254),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (draft->>'id' = id and draft->>'slug' = coalesce(slug::text, '')),
  unique (id, slug)
);
-- media permission lookups: which museums show a given file
create index museums_frames_idx on public.museums using gin ((draft->'frames') jsonb_path_ops);

-- Ids are text so invoices migrated from the JSON store keep their original ids.
create table public.qpay_invoices (
  id text primary key default gen_random_uuid()::text,
  museum_id text not null references public.museums(id),
  provider_invoice_id text not null unique,
  provider_payment_id text unique,
  tier public.museum_tier not null,
  kind text not null default 'publish' check (kind in ('publish', 'renew')),
  amount_mnt integer not null check (amount_mnt > 0),
  state public.payment_state not null default 'pending',
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  check ((state = 'paid') = (paid_at is not null)),
  check (state <> 'paid' or provider_payment_id is not null),
  unique (id, museum_id, tier, state)
);
create index qpay_invoices_museum_idx on public.qpay_invoices(museum_id);
create index qpay_invoices_pending_idx on public.qpay_invoices(created_at) where state = 'pending';

-- The public gift. Composite keys bind it to its owner and to a paid invoice of the same tier.
create table public.published_museums (
  slug public.gift_slug primary key,
  museum_id text not null unique,
  invoice_id text not null unique,
  tier public.museum_tier not null,
  payment_state public.payment_state not null default 'paid' check (payment_state = 'paid'),
  config jsonb not null check (public.valid_museum_config(config)),
  published_at timestamptz not null default now(),
  -- set by renewals; null means "published_at + storage period"
  paid_until timestamptz check (paid_until > published_at),
  foreign key (museum_id, slug) references public.museums(id, slug),
  foreign key (invoice_id, museum_id, tier, payment_state) references public.qpay_invoices(id, museum_id, tier, state),
  check (config->>'id' = museum_id and config->>'slug' = slug and config->>'tier' = tier::text
    and config->'giftMode' = 'true'::jsonb)
);

create function public.touch_museum() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- the JSON migration restores recorded history (set local lamour.migrating = 'on'); everything else is stamped now
  if current_setting('lamour.migrating', true) is distinct from 'on' then new.updated_at := now(); end if;
  return new;
end;
$$;
create trigger museums_updated_at before update on public.museums
for each row execute function public.touch_museum();

/* Confirms a verified payment in one transaction. Rows are locked, so concurrent calls for the same
   payment (return page, polling, webhook) serialise and every call after the first changes nothing.
   publish: marks the invoice paid and copies the draft to the public gift.
   renew:   marks the invoice paid and adds one storage period, from the old end date or from now. */
create function public.confirm_payment(
  p_provider_invoice_id text, p_provider_payment_id text, p_paid_amount integer, p_storage_days integer
) returns table (slug text, museum_id text, tier public.museum_tier)
language plpgsql set search_path = '' as $$
declare
  inv public.qpay_invoices;
  mus public.museums;
  pub public.published_museums;
  period interval := make_interval(days => p_storage_days);
begin
  select * into inv from public.qpay_invoices i where i.provider_invoice_id = p_provider_invoice_id for update;
  if not found then raise exception 'invoice_not_found' using errcode = 'P0002'; end if;
  if inv.state = 'cancelled' then raise exception 'invoice_cancelled'; end if;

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

/* false only when every museum that shows this file has closed (mirrors isMediaOpen in the app). */
create function public.media_is_open(p_url text, p_storage_days integer) returns boolean
language sql stable set search_path = '' as $$
  with users as (
    select m.id from public.museums m
    where m.draft->'frames' @> jsonb_build_array(jsonb_build_object('mediaUrl', p_url))
  )
  select not exists (select 1 from users)
      or exists (
        select 1 from users u left join public.published_museums p on p.museum_id = u.id
        where p.slug is null
           or coalesce(p.paid_until, p.published_at + make_interval(days => p_storage_days)) >= now()
      );
$$;

-- The app talks to the database only from the server, with the service role. Nobody else may read
-- or write: a public read policy would let anyone holding the anon key list every private gift.
alter table public.museums enable row level security;
alter table public.qpay_invoices enable row level security;
alter table public.published_museums enable row level security;
revoke all on public.museums, public.qpay_invoices, public.published_museums from public, anon, authenticated;
grant select, insert, update, delete on public.museums, public.qpay_invoices, public.published_museums to service_role;
revoke all on function public.confirm_payment(text, text, integer, integer), public.media_is_open(text, integer) from public, anon, authenticated;
grant execute on function public.confirm_payment(text, text, integer, integer), public.media_is_open(text, integer) to service_role;

commit;
