-- 085 — `politicas_select_anon()`: a auditoria enxerga a POLÍTICA, não só o dado.
--
-- Por que existe (20/09/2026): a suíte `qa/rls-nao-vaza` confere o vazamento
-- LENDO as tabelas com a chave pública. Isso pega o buraco aberto, mas não pega
-- o buraco adormecido — hoje o site não tem nenhum produto desativado nem post
-- em rascunho, então "nenhuma linha inativa voltou" passa sem provar nada. No
-- dia em que o Kaique desativar um produto, a prova vira retroativa.
--
-- Esta função devolve a política de SELECT que vale para a chave pública em cada
-- tabela. Com ela o teste cobra a FORMA da proteção ("a política não pode ser
-- `true` numa tabela que tem rascunho") em vez de depender de existir rascunho.
--
-- ⚠️ SECURITY DEFINER + EXECUTE REVOGADO de anon/authenticated: definição de
-- política é mapa da fechadura. Quem lê é a auditoria, com a chave de serviço.
-- Função em `public` nasce chamável pela chave pública do PostgREST — por isso o
-- revoke explícito, o mesmo cuidado de `toledo_roleta_contato` (migration 076).
--
-- ✅ SEGURO: só cria função de leitura. Nenhuma tabela muda.
--
-- ROLLBACK:
--   drop function if exists public.politicas_select_anon();

begin;

create or replace function public.politicas_select_anon()
returns table (tabela text, politica text, usando text)
language sql
security definer
set search_path to 'public'
as $$
  select p.tablename::text, p.policyname::text, coalesce(p.qual, 'true')::text
    from pg_policies p
   where p.schemaname = 'public'
     and p.cmd = 'SELECT'
     and p.roles::text like '%anon%'
   order by p.tablename, p.policyname;
$$;

revoke execute on function public.politicas_select_anon() from public, anon, authenticated;
grant execute on function public.politicas_select_anon() to service_role;

commit;
