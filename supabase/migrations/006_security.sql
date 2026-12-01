-- Phase 4: admin sessions that expire and can be revoked, and rate limits shared by every app instance.
-- Run after 005. Both tables are for the server (service role) only.
begin;

-- The cookie holds a random token; only its SHA-256 is stored, so a database leak opens no session.
create table public.admin_sessions (
  id_hash text primary key check (id_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index admin_sessions_expires_idx on public.admin_sessions (expires_at);

-- Fixed-window counters: one row per key and window.
create table public.rate_limits (
  key text not null check (length(key) <= 200),
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, window_start)
);

/* Counts one request for `p_key` and says whether it went over `p_limit` in the current window.
   Old windows are cleared now and then, so the table stays small. */
create function public.rate_hit(p_key text, p_window_seconds integer, p_limit integer) returns boolean
language plpgsql set search_path = '' as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  n integer;
begin
  insert into public.rate_limits as r (key, window_start, hits) values (p_key, w, 1)
    on conflict (key, window_start) do update set hits = r.hits + 1
    returning hits into n;
  if random() < 0.01 then
    delete from public.rate_limits where window_start < now() - interval '2 days';
    delete from public.admin_sessions where expires_at < now() - interval '7 days';
  end if;
  return n > p_limit;
end;
$$;

/* An unpaid draft holds its gift link only while it is being worked on. When someone else wants the
   link and the holder has not been saved for `p_hold_days`, the holder's draft gives it up (its link
   becomes empty; nothing else changes). Published museums are never touched. Returns how many gave it up. */
create function public.release_stale_slug(p_slug text, p_museum_id text, p_hold_days integer) returns integer
language plpgsql set search_path = '' as $$
declare n integer;
begin
  update public.museums m
    set slug = null, draft = jsonb_set(m.draft, '{slug}', '""')
    where m.slug = p_slug and m.id <> p_museum_id
      and m.updated_at < now() - make_interval(days => p_hold_days)
      and not exists (select 1 from public.published_museums p where p.museum_id = m.id);
  get diagnostics n = row_count;
  return n;
end;
$$;

alter table public.admin_sessions enable row level security;
alter table public.rate_limits enable row level security;
revoke all on public.admin_sessions, public.rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.admin_sessions, public.rate_limits to service_role;
revoke all on function public.rate_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_hit(text, integer, integer) to service_role;
revoke all on function public.release_stale_slug(text, text, integer) from public, anon, authenticated;
grant execute on function public.release_stale_slug(text, text, integer) to service_role;

commit;
