-- 084 — RLS nas oito tabelas do RH (as últimas do Toledo sem proteção).
--
-- Achado em 14/09/2026 e reaberto pela suíte `qa/rls-nao-vaza` em 20/09: as
-- tabelas `toledo_rh_*` estavam com RLS DESLIGADA e sem política nenhuma. Com a
-- chave pública (a `anon`, que vai no bundle do navegador e qualquer um lê no
-- DevTools) elas respondiam HTTP 200 com dado.
--
-- Só a `toledo_rh_config` aparecia no teste — as outras estão vazias hoje, e o
-- teste só acusa tabela que DEVOLVE linha. É o pior tipo de buraco: fica mudo
-- até o dia em que alguém importa o primeiro funcionário, e aí passa a entregar
-- nome, CPF, salário, ponto e ocorrência para quem pedir.
--
-- ⚠️ SEM POLÍTICA, DE PROPÓSITO. RLS ligada e nenhuma política = ninguém lê
-- pela chave pública, e o service-role (que IGNORA RLS) continua lendo tudo. O
-- painel inteiro fala com o banco por service-role no servidor
-- (`src/lib/data.ts` → `db()`), e as telas de RH não fazem exceção — conferido
-- em `painel/rh/shared.ts` e nas actions de funcionários, jornadas, ponto e
-- encargos antes de escrever esta migration. Nenhuma tela perde acesso.
--
-- ✅ SEGURO: não altera dado, não cria coluna, não mexe em constraint.
--
-- ROLLBACK (não faça sem motivo — é voltar a vazar):
--   alter table public.toledo_rh_funcionarios disable row level security;
--   ... idem para as outras sete.

begin;

alter table public.toledo_rh_beneficios              enable row level security;
alter table public.toledo_rh_config                  enable row level security;
alter table public.toledo_rh_funcionario_beneficios  enable row level security;
alter table public.toledo_rh_funcionarios            enable row level security;
alter table public.toledo_rh_importacoes             enable row level security;
alter table public.toledo_rh_jornadas                enable row level security;
alter table public.toledo_rh_marcacoes               enable row level security;
alter table public.toledo_rh_ocorrencias             enable row level security;

commit;

-- Fica de fora, e não é esquecimento: `crm_followups` (2 linhas) é do PainelRT
-- (apps/dashboard), que a lê com a chave pública MAIS a sessão do usuário
-- (`lib/supabase/server.ts`, createServerClient + cookies). Ligar RLS sem
-- política ali derruba a tela de follow-ups daquele painel — o conserto é uma
-- política para `authenticated` por `org_id`, no repositório dele.
