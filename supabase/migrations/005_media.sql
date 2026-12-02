-- Phase 3: every uploaded file is recorded with its owner, size and checksum.
-- Run after 004. Quotas are checked and the row written in one locked step, so parallel uploads
-- cannot exceed them; files are soft-deleted first and only purged after a grace period.
begin;

create table public.media (
  name text primary key check (name ~ '^[0-9]{10,16}-[0-9a-f]{16}\.(webp|jpg|png|gif|avif|mp4|webm|mov)$'),
  museum_id text not null,
  -- the edit token that uploaded it, for museums not saved yet (ownership is proven again on first save)
  owner_token_hash text not null check (owner_token_hash ~ '^[0-9a-f]{64}$'),
  mime text not null,
  bytes bigint not null check (bytes > 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index media_museum_idx on public.media (museum_id) where deleted_at is null;

/* Records an upload if the museum stays within its quota. One museum at a time (advisory lock on its
   id, which also covers museums not saved yet). Returns false when the quota would be exceeded. */
create function public.reserve_media(
  p_name text, p_museum_id text, p_token_hash text, p_mime text, p_bytes bigint, p_sha256 text,
  p_max_files integer, p_max_bytes bigint
) returns boolean
language plpgsql set search_path = '' as $$
declare
  used_files integer; used_bytes bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('lamour-media:' || p_museum_id, 0));
  -- a museum that exists only accepts files from its own edit token
  if exists (select 1 from public.museums m where m.id = p_museum_id and m.edit_token_hash <> p_token_hash) then
    raise exception 'not_owner';
  end if;
  select count(*), coalesce(sum(bytes), 0) into used_files, used_bytes
    from public.media where museum_id = p_museum_id and deleted_at is null;
  if used_files + 1 > p_max_files or used_bytes + p_bytes > p_max_bytes then return false; end if;
  insert into public.media (name, museum_id, owner_token_hash, mime, bytes, sha256)
    values (p_name, p_museum_id, p_token_hash, p_mime, p_bytes, p_sha256);
  return true;
end;
$$;

alter table public.media enable row level security;
revoke all on public.media from public, anon, authenticated;
grant select, insert, update, delete on public.media to service_role;
revoke all on function public.reserve_media(text, text, text, text, bigint, text, integer, bigint) from public, anon, authenticated;
grant execute on function public.reserve_media(text, text, text, text, bigint, text, integer, bigint) to service_role;

commit;
