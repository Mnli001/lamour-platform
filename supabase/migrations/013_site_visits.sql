-- First-party lightweight site visit analytics for /admin dashboard.
create table if not exists public.site_visits (
  id bigint generated always as identity primary key,
  path text not null,
  visitor_id text not null,
  source text not null default 'direct',
  device text not null default 'mobile',
  created_at timestamptz not null default now()
);

create index if not exists site_visits_created_at_idx on public.site_visits (created_at desc);
create index if not exists site_visits_path_idx on public.site_visits (path);

alter table public.site_visits enable row level security;
