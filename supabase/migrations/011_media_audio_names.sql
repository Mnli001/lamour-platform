begin;

alter table public.media
  drop constraint if exists media_name_check,
  add constraint media_name_check
    check (name ~ '^[0-9]{10,16}-[0-9a-f]{16}\.(webp|jpg|png|gif|avif|mp4|webm|mov|mp3|m4a|ogg|wav|weba)$');

commit;
