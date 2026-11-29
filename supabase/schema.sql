-- Run once as a migration in a Supabase project. The transaction is all-or-nothing.
begin;

create type public.museum_tier as enum ('1d', '2d', '3d');
create type public.payment_state as enum ('pending', 'paid', 'cancelled');
create domain public.gift_slug as text check (
  length(value) between 1 and 64 and value ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
);

-- Only allow the shared gift payload in a public snapshot. Contact and payment
-- details have dedicated private columns and never form part of this document.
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
    and not exists (
      select 1 from (values ('skinHim',4),('skinHer',4),('hairHim',4),('hairHer',4),('dress',7),('suit',5)) as v(k,lim)
      where jsonb_typeof(doc->'look'->k) is distinct from 'number'
        or not ((doc->'look'->>k) ~ '^[0-9]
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
  recovery_phone text,
  recovery_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (draft->>'id' = id and draft->>'slug' = coalesce(slug::text, '')),
  unique (id, slug)
);

create table public.qpay_invoices (
  id uuid primary key default gen_random_uuid(),
  museum_id text not null references public.museums(id),
  provider_invoice_id text unique,
  provider_payment_id text unique,
  tier public.museum_tier not null,
  amount_mnt integer generated always as (case tier when '1d' then 4900 when '2d' then 9900 else 14900 end) stored,
  state public.payment_state not null default 'pending',
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  check ((state = 'paid') = (paid_at is not null)),
  check (state <> 'paid' or (provider_invoice_id is not null and provider_payment_id is not null)),
  unique (id, museum_id, tier, state)
);
create index qpay_invoices_museum_idx on public.qpay_invoices(museum_id);

-- Copy an explicitly approved draft to this relation after QPay verification.
-- The two composite keys bind the public link to its owner and a paid invoice of the same tier.
create table public.published_museums (
  slug public.gift_slug primary key,
  museum_id text not null unique,
  invoice_id uuid not null unique,
  tier public.museum_tier not null,
  payment_state public.payment_state not null default 'paid' check (payment_state = 'paid'),
  config jsonb not null check (public.valid_museum_config(config)),
  published_at timestamptz not null default now(),
  foreign key (museum_id,slug) references public.museums(id,slug),
  foreign key (invoice_id,museum_id,tier,payment_state) references public.qpay_invoices(id,museum_id,tier,state),
  check (config->>'id' = museum_id and config->>'slug' = slug and config->>'tier' = tier::text
    and config->'giftMode' = 'true'::jsonb)
);

create function public.touch_museum() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger museums_updated_at before update on public.museums
for each row execute function public.touch_museum();

alter table public.museums enable row level security;
alter table public.qpay_invoices enable row level security;
alter table public.published_museums enable row level security;
revoke all on public.museums, public.qpay_invoices, public.published_museums from public, anon, authenticated;
grant select, insert, update, delete on public.museums, public.qpay_invoices, public.published_museums to service_role;
grant select (slug, config, published_at) on public.published_museums to anon, authenticated;
create policy read_published_gifts on public.published_museums
for select to anon, authenticated using (true);
commit;
 and (doc->'look'->>k)::numeric between 0 and lim)
    )
    -- Optional avatar details (must match OPTIONAL_LOOK_LIMITS in src/lib/museum-contract.mjs)
    and not exists (
      select 1 from (values ('eyeHim',4),('eyeHer',4),('browHim',3),('browHer',3),('hairStyleHim',3),('hairStyleHer',3),('lipHer',3)) as v(k,lim)
      where (doc->'look') ? k and (jsonb_typeof(doc->'look'->k) is distinct from 'number'
        or not ((doc->'look'->>k) ~ '^[0-9]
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
  edit_token_hash text not null unique check (edit_token_hash ~ '^[0-9a-f]{64}$'),
  recovery_phone text,
  recovery_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (draft->>'id' = id and draft->>'slug' = coalesce(slug::text, '')),
  unique (id, slug)
);

create table public.qpay_invoices (
  id uuid primary key default gen_random_uuid(),
  museum_id text not null references public.museums(id),
  provider_invoice_id text unique,
  provider_payment_id text unique,
  tier public.museum_tier not null,
  amount_mnt integer generated always as (case tier when '1d' then 4900 when '2d' then 9900 else 14900 end) stored,
  state public.payment_state not null default 'pending',
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  check ((state = 'paid') = (paid_at is not null)),
  check (state <> 'paid' or (provider_invoice_id is not null and provider_payment_id is not null)),
  unique (id, museum_id, tier, state)
);
create index qpay_invoices_museum_idx on public.qpay_invoices(museum_id);

-- Copy an explicitly approved draft to this relation after QPay verification.
-- The two composite keys bind the public link to its owner and a paid invoice of the same tier.
create table public.published_museums (
  slug public.gift_slug primary key,
  museum_id text not null unique,
  invoice_id uuid not null unique,
  tier public.museum_tier not null,
  payment_state public.payment_state not null default 'paid' check (payment_state = 'paid'),
  config jsonb not null check (public.valid_museum_config(config)),
  published_at timestamptz not null default now(),
  foreign key (museum_id,slug) references public.museums(id,slug),
  foreign key (invoice_id,museum_id,tier,payment_state) references public.qpay_invoices(id,museum_id,tier,state),
  check (config->>'id' = museum_id and config->>'slug' = slug and config->>'tier' = tier::text
    and config->'giftMode' = 'true'::jsonb)
);

create function public.touch_museum() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger museums_updated_at before update on public.museums
for each row execute function public.touch_museum();

alter table public.museums enable row level security;
alter table public.qpay_invoices enable row level security;
alter table public.published_museums enable row level security;
revoke all on public.museums, public.qpay_invoices, public.published_museums from public, anon, authenticated;
grant select, insert, update, delete on public.museums, public.qpay_invoices, public.published_museums to service_role;
grant select (slug, config, published_at) on public.published_museums to anon, authenticated;
create policy read_published_gifts on public.published_museums
for select to anon, authenticated using (true);
commit;
 and (doc->'look'->>k)::numeric between 0 and lim))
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
  edit_token_hash text not null unique check (edit_token_hash ~ '^[0-9a-f]{64}$'),
  recovery_phone text,
  recovery_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (draft->>'id' = id and draft->>'slug' = coalesce(slug::text, '')),
  unique (id, slug)
);

create table public.qpay_invoices (
  id uuid primary key default gen_random_uuid(),
  museum_id text not null references public.museums(id),
  provider_invoice_id text unique,
  provider_payment_id text unique,
  tier public.museum_tier not null,
  amount_mnt integer generated always as (case tier when '1d' then 4900 when '2d' then 9900 else 14900 end) stored,
  state public.payment_state not null default 'pending',
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  check ((state = 'paid') = (paid_at is not null)),
  check (state <> 'paid' or (provider_invoice_id is not null and provider_payment_id is not null)),
  unique (id, museum_id, tier, state)
);
create index qpay_invoices_museum_idx on public.qpay_invoices(museum_id);

-- Copy an explicitly approved draft to this relation after QPay verification.
-- The two composite keys bind the public link to its owner and a paid invoice of the same tier.
create table public.published_museums (
  slug public.gift_slug primary key,
  museum_id text not null unique,
  invoice_id uuid not null unique,
  tier public.museum_tier not null,
  payment_state public.payment_state not null default 'paid' check (payment_state = 'paid'),
  config jsonb not null check (public.valid_museum_config(config)),
  published_at timestamptz not null default now(),
  foreign key (museum_id,slug) references public.museums(id,slug),
  foreign key (invoice_id,museum_id,tier,payment_state) references public.qpay_invoices(id,museum_id,tier,state),
  check (config->>'id' = museum_id and config->>'slug' = slug and config->>'tier' = tier::text
    and config->'giftMode' = 'true'::jsonb)
);

create function public.touch_museum() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger museums_updated_at before update on public.museums
for each row execute function public.touch_museum();

alter table public.museums enable row level security;
alter table public.qpay_invoices enable row level security;
alter table public.published_museums enable row level security;
revoke all on public.museums, public.qpay_invoices, public.published_museums from public, anon, authenticated;
grant select, insert, update, delete on public.museums, public.qpay_invoices, public.published_museums to service_role;
grant select (slug, config, published_at) on public.published_museums to anon, authenticated;
create policy read_published_gifts on public.published_museums
for select to anon, authenticated using (true);
commit;
