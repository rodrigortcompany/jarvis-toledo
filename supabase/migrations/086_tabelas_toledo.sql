-- Lista as tabelas toledo_ (usada pelo teste qa/rls-nao-vaza.test.ts).
-- Existia só no banco antigo, sem migration. Fechada para anon e authenticated.
create or replace function public.tabelas_toledo()
returns setof text language sql security definer set search_path to 'public' as $f$
  select tablename::text from pg_tables
  where schemaname = 'public' and tablename like 'toledo\_%'
  order by tablename;
$f$;
revoke execute on function public.tabelas_toledo() from public, anon, authenticated;
grant execute on function public.tabelas_toledo() to service_role;
