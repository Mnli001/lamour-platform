-- Phase 6: saving a museum is one locked step. Before this, the app checked the edit token and then
-- upserted the row in a second call, so two people creating the same new museum at the same moment
-- could both pass the check, and the later write replaced the first owner's token hash. Now the
-- ownership check, the gift-link rules, the write and the live update of a paid gift happen in one
-- transaction under the museum's row lock. Run after 006.
begin;

create function public.save_museum(
  p_id text, p_draft jsonb, p_token_hash text, p_phone text, p_email text, p_hold_days integer, p_live boolean
) returns table (created boolean, live boolean)
language plpgsql set search_path = '' as $$
declare
  mus public.museums;
  pub public.published_museums;
  v_slug text := nullif(p_draft->>'slug', '');
  was_new boolean := false;
  went_live boolean := false;
begin
  if p_draft->>'id' is distinct from p_id then raise exception 'id_mismatch'; end if;

  select * into mus from public.museums m where m.id = p_id for update;
  if found and mus.edit_token_hash <> p_token_hash then raise exception 'not_owner'; end if;

  -- a paid gift's link is printed on its QR card: it never moves
  select * into pub from public.published_museums p where p.museum_id = p_id;
  if pub.slug is not null and v_slug is distinct from pub.slug::text then raise exception 'slug_locked'; end if;

  if v_slug is not null then
    if exists (select 1 from public.published_museums p where p.slug = v_slug and p.museum_id <> p_id) then
      raise exception 'slug_taken';
    end if;
    -- an unpaid draft holds a link only while it is being worked on
    update public.museums m
      set slug = null, draft = jsonb_set(m.draft, '{slug}', '""')
      where m.slug = v_slug and m.id <> p_id
        and m.updated_at < now() - make_interval(days => p_hold_days)
        and not exists (select 1 from public.published_museums p where p.museum_id = m.id);
    if exists (select 1 from public.museums m where m.slug = v_slug and m.id <> p_id) then raise exception 'slug_taken'; end if;
  end if;

  if mus.id is null then
    insert into public.museums (id, slug, draft, edit_token_hash, recovery_phone, recovery_email)
      values (p_id, v_slug, p_draft, p_token_hash, p_phone, p_email)
      on conflict (id) do nothing;
    -- created by someone else a moment ago (their transaction committed first): never overwrite it
    if not found then raise exception 'not_owner'; end if;
    was_new := true;
  else
    update public.museums
      set slug = v_slug, draft = p_draft,
          recovery_phone = coalesce(p_phone, recovery_phone), recovery_email = coalesce(p_email, recovery_email),
          updated_at = now()
      where id = p_id;
  end if;

  -- edits to a paid gift go live in the same transaction, as long as the paid tier is unchanged
  if p_live and pub.slug is not null and pub.tier::text = p_draft->>'tier' then
    update public.published_museums set config = jsonb_set(p_draft, '{giftMode}', 'true') where slug = pub.slug;
    went_live := true;
  end if;

  return query select was_new, went_live;
end;
$$;

revoke all on function public.save_museum(text, jsonb, text, text, text, integer, boolean) from public, anon, authenticated;
grant execute on function public.save_museum(text, jsonb, text, text, text, integer, boolean) to service_role;

commit;
