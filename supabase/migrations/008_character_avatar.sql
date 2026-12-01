-- Character Creator: optional versioned `avatar` in a museum config, and published appearance is locked.
-- Mirrors avatarWithLook / isAvatar / appearanceKey in src/lib/museum-contract.mjs.
begin;

create function public.valid_avatar_char(c jsonb, role text, look jsonb) returns boolean
language sql immutable strict set search_path = '' as $$
  select (
    jsonb_typeof(c) = 'object' and c ?& array['base','asset','preset','skin','hairStyle','hairColor','eye','lid','brow','lip','beard','blush','outfit','morph'] and c - array['base','asset','preset','skin','hairStyle','hairColor','eye','lid','brow','lip','beard','blush','outfit','morph'] = '{}'::jsonb
    and c->>'base' = case role when 'him' then 'm1' else 'f1' end
    and c->'asset' = '1'::jsonb
    and not exists (
      select 1 from (values ('preset',12),('skin',5),('hairStyle',4),('hairColor',5),('eye',5),('lid',3),('brow',4),('lip',4),
        ('beard',4),('blush',4),('outfit', case role when 'him' then 6 else 8 end)) as v(k,lim)
      where jsonb_typeof(c->k) is distinct from 'number' or not ((c->>k) ~ '^[0-9]+$' and (c->>k)::int < lim)
    )
    and (role = 'him' or c->'beard' = '0'::jsonb)
    -- fields shared with `look` must mirror it (a missing optional look field means 0)
    and not exists (
      select 1 from (values ('skin','skinHim','skinHer'),('hairColor','hairHim','hairHer'),('hairStyle','hairStyleHim','hairStyleHer'),
        ('eye','eyeHim','eyeHer'),('brow','browHim','browHer'),('outfit','suit','dress'),('lip',null,'lipHer')) as m(a,h,f)
      where (case role when 'him' then h else f end) is not null
        and c->a is distinct from coalesce(look->(case role when 'him' then h else f end), '0'::jsonb)
    )
    and jsonb_typeof(c->'morph') = 'object' and (c->'morph') ?& array['height','build','head','faceWidth','jaw','cheek','eyeSize','eyeTilt','eyeGap','noseWidth','noseLength','lipFull','browHeight'] and (c->'morph') - array['height','build','head','faceWidth','jaw','cheek','eyeSize','eyeTilt','eyeGap','noseWidth','noseLength','lipFull','browHeight'] = '{}'::jsonb
    and not exists (
      select 1 from jsonb_each(c->'morph') e
      where jsonb_typeof(e.value) <> 'number' or (e.value #>> '{}')::numeric not between -1 and 1
    )
  ) is true;
$$;

create function public.valid_avatar(av jsonb, look jsonb) returns boolean
language sql immutable strict set search_path = '' as $$
  select (jsonb_typeof(av) = 'object' and av - array['v','him','her'] = '{}'::jsonb and av->'v' = '1'::jsonb
    and public.valid_avatar_char(av->'him', 'him', look) and public.valid_avatar_char(av->'her', 'her', look)) is true;
$$;

create or replace function public.valid_museum_config(doc jsonb) returns boolean
language sql immutable strict set search_path = '' as $$
  select (
    jsonb_typeof(doc) = 'object' and doc->'v' = '2'::jsonb
    and doc ?& array['v','id','tier','slug','him','her','start','letter','creatorRole','giftMode','look','frames','sculpt']
    and doc - array['v','id','tier','slug','him','her','start','letter','creatorRole','giftMode','look','frames','sculpt','avatar'] = '{}'::jsonb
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
    and (not doc ? 'avatar' or public.valid_avatar(doc->'avatar', doc->'look'))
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

-- The avatar a config shows: its own, or the one its `look` describes (gifts made before the creator).
create function public.avatar_of(doc jsonb) returns jsonb
language sql immutable strict set search_path = '' as $$
  select coalesce(doc->'avatar', jsonb_build_object('v', 1,
    'him', jsonb_build_object('base','m1','asset',1,'preset',0,'skin',l->'skinHim','hairStyle',coalesce(l->'hairStyleHim','0'),
      'hairColor',l->'hairHim','eye',coalesce(l->'eyeHim','0'),'lid',1,'brow',coalesce(l->'browHim','0'),'lip',0,'beard',0,'blush',0,
      'outfit',l->'suit','morph',z),
    'her', jsonb_build_object('base','f1','asset',1,'preset',0,'skin',l->'skinHer','hairStyle',coalesce(l->'hairStyleHer','0'),
      'hairColor',l->'hairHer','eye',coalesce(l->'eyeHer','0'),'lid',1,'brow',coalesce(l->'browHer','0'),'lip',coalesce(l->'lipHer','0'),
      'beard',0,'blush',0,'outfit',l->'dress','morph',z)))
  from (select doc->'look' as l, (select jsonb_object_agg(k, 0) from unnest(array['height','build','head','faceWidth','jaw','cheek','eyeSize','eyeTilt','eyeGap','noseWidth','noseLength','lipFull','browHeight']) k) as z) s;
$$;

-- A paid gift keeps the characters it was bought with. An operator may override one change deliberately:
--   set local lamour.appearance_override = 'on';
create function public.keep_published_appearance() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.avatar_of(new.config) is distinct from public.avatar_of(old.config)
     and current_setting('lamour.appearance_override', true) is distinct from 'on' then
    raise exception 'appearance_locked' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger published_museums_appearance before update on public.published_museums
for each row execute function public.keep_published_appearance();

revoke all on function public.valid_avatar_char(jsonb, text, jsonb), public.valid_avatar(jsonb, jsonb),
  public.avatar_of(jsonb), public.keep_published_appearance() from public, anon, authenticated;
grant execute on function public.valid_avatar_char(jsonb, text, jsonb), public.valid_avatar(jsonb, jsonb),
  public.avatar_of(jsonb) to service_role;

commit;
