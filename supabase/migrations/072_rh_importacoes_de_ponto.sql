-- IMPORTAÇÃO DE PONTO (AFD) — histórico de cargas e trava de duplicata
--
-- Rodrigo, 07/09/2026: o relógio de ponto da fábrica exporta um arquivo AFD
-- (Portaria 671 ou 1510), e a tela de importação (próxima task) precisa de
-- dois pedaços que ainda não existiam: onde fica o HISTÓRICO de cada carga
-- feita, e o que impede a mesma carga de entrar duas vezes.
--
-- ─── POR QUE O ÍNDICE ÚNICO EXISTE ──────────────────────────────────────────
--
-- 🔴 Subir o mesmo arquivo AFD duas vezes é o erro mais provável desta tela —
-- baixar de novo do relógio sem lembrar que já importou, ou reprocessar depois
-- de uma falha que na verdade só travou na metade. Sem uma trava no BANCO, a
-- segunda importação duplica cada marcação, e marcação duplicada vira HORA
-- EXTRA que ninguém trabalhou — o erro não aparece na tela de importação,
-- aparece semanas depois na folha, difícil de rastrear até a causa.
--
-- `toledo_rh_marc_unica` fecha isso: (funcionario_id, dia, minuto) só pode
-- existir uma vez. É a definição de "mesma batida" — o relógio não registra o
-- mesmo funcionário no mesmo minuto do mesmo dia mais de uma vez. A segunda
-- tentativa de INSERT falha na constraint, e cabe ao importador (task
-- seguinte) decidir se ignora a duplicata ou avisa quem subiu o arquivo.
--
-- ─── POR QUE `importacao_id` É OPCIONAL ─────────────────────────────────────
--
-- Marcação já existia antes desta tarefa (071 criou `toledo_rh_marcacoes` com
-- origem MANUAL/APP/RELOGIO/IMPORTADA) e continua podendo nascer sem vir de
-- arquivo nenhum — lançamento manual do RH corrigindo um esquecimento, por
-- exemplo. `importacao_id` fica NULO nesses casos; só marcação de origem
-- IMPORTADA carrega o id da importação que a trouxe, e é por ele que dá pra
-- apagar ou auditar tudo que uma carga específica gravou.
--
-- ROLLBACK: dropar `toledo_rh_marc_unica`, a coluna `importacao_id` e a
-- tabela `toledo_rh_importacoes`, nesta ordem.

begin;

create table if not exists public.toledo_rh_importacoes (
  id uuid primary key default gen_random_uuid(),
  arquivo_nome text not null,
  leiaute text,
  primeiro_dia date,
  ultimo_dia date,
  marcacoes_lidas integer not null default 0,
  marcacoes_gravadas integer not null default 0,
  marcacoes_orfas integer not null default 0,
  problemas jsonb not null default '[]'::jsonb,
  importado_por uuid references public.toledo_profiles(user_id) on delete set null,
  importado_em timestamptz not null default now(),
  constraint toledo_rh_imp_leiaute_ck check (leiaute is null or leiaute in ('P671','P1510'))
);

alter table public.toledo_rh_marcacoes
  add column if not exists importacao_id uuid references public.toledo_rh_importacoes(id) on delete set null;

create unique index if not exists toledo_rh_marc_unica
  on public.toledo_rh_marcacoes (funcionario_id, dia, minuto);

comment on table public.toledo_rh_importacoes is
  'Uma linha por arquivo AFD importado. Guarda o que a leitura achou (lidas/gravadas/orfas/problemas) para auditar depois quem importou o que e quando.';
comment on column public.toledo_rh_marcacoes.importacao_id is
  'Aponta para a importacao que gravou esta marcacao. NULO em marcacao lancada a mao ou vinda do app - so marcacao IMPORTADA carrega este id.';

commit;
