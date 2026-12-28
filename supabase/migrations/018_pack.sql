-- A 3D gift is sold in two ways: for the two of them ('two'), or with a room for five friends (null).
-- Every payment made before this has null, so each palace already sold keeps its room.
-- Safe to run before or after the site is updated, and more than once.
begin;
alter table public.qpay_invoices add column if not exists pack text check (pack = 'two');
commit;
-- the API reads the new column at once
notify pgrst, 'reload schema';
