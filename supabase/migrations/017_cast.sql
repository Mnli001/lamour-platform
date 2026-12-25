-- Allow optional `cast` ('mm' | 'ff'): two friends who are both men or both women. Without it: a man and a woman.
-- Mirrors matchesMuseumContract in src/lib/museum-contract.mjs and CONTRACT_KEYS in src/lib/db/core.ts.
begin;

create or replace function public.valid_museum_config(doc jsonb) returns boolean
language sql immutable strict set search_path = '' as $$
  select (
    jsonb_typeof(doc) = 'object' and doc->'v' = '2'::jsonb
    and doc ?& array['v','id','tier','slug','him','her','start','letter','creatorRole','giftMode','look','frames','sculpt']
    and doc - array['v','id','tier','slug','him','her','start','letter','creatorRole','giftMode','look','frames','sculpt','avatar','speechAudio','ytMusic','bgMusic','bgMusicName','bond','cast'] = '{}'::jsonb
    and doc->>'tier' in ('1d','2d','3d') and doc->>'creatorRole' in ('him','her')
    and not exists (
      select 1 from unnest(array['id','slug','him','her','start','letter']) k
      where jsonb_typeof(doc->k) is distinct from 'string'
    )
    and (not doc ? 'speechAudio' or jsonb_typeof(doc->'speechAudio') in ('string', 'null'))
    and (not doc ? 'ytMusic' or jsonb_typeof(doc->'ytMusic') in ('string', 'null'))
    and (not doc ? 'bgMusic' or jsonb_typeof(doc->'bgMusic') in ('string', 'null'))
    and (not doc ? 'bgMusicName' or jsonb_typeof(doc->'bgMusicName') in ('string', 'null'))
    and (not doc ? 'bond' or doc->'bond' in ('"couple"'::jsonb, '"friends"'::jsonb))
    and (not doc ? 'cast' or doc->'cast' in ('"mm"'::jsonb, '"ff"'::jsonb))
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

revoke all on function public.valid_museum_config(jsonb) from public, anon, authenticated;
grant execute on function public.valid_museum_config(jsonb) to service_role;

commit;
