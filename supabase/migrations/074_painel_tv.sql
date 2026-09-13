-- PAINEL TV — a parede da fábrica que qualquer um lê, sem login
--
-- Rodrigo, 13/09/2026: "quero um módulo PAINEL TV, pro Kaique poder
-- configurar o que vai aparecer na tela". A tela fica pendurada na fábrica
-- (uma TV comum, ligada por HDMI ou navegador em modo quiosque) e gira sozinha
-- entre os painéis que o dono escolheu — sem senha, só um código de 6
-- caracteres sorteado pelo sistema, que o dono decide se está ATIVO
-- (`publico`).
--
-- Duas tabelas:
--
-- - `toledo_painel_tv`: UMA linha (id=1, mesmo molde de `toledo_rh_config` na
--   071) com o código atual, se ele está liberado ao público e quais painéis
--   giram. Nasce VAZIA — quem semeia é a primeira leitura do admin
--   (`lerConfigTv`, Task 2), porque semear pede sorteio de código
--   (`gerarCodigoTv`/`randomInt`), e migration não sorteia. O caminho público
--   (`resolverCodigoTv`) NUNCA semeia — se semeasse, a parede ligaria sozinha
--   sem ninguém ter passado pela tela de configuração.
--
-- - `toledo_tv_rate`: rate limit de tentativa de código, por IP e por minuto
--   (`janelaDoRate` em src/domain/painel-tv.ts).
--
-- 🔴 O RATE LIMIT MORA NO BANCO, não em memória do processo: em serverless
-- cada instância tem a própria memória, e um contador local não segura
-- varredura de código feita por requisições espalhadas entre instâncias
-- diferentes. E o incremento é uma FUNÇÃO (`toledo_tv_rate_incrementar`), não
-- um select-depois-update pelo PostgREST — duas requisições do mesmo IP no
-- mesmo instante leriam o mesmo valor antigo e uma pisaria na outra,
-- perdendo tentativa contada.
--
-- RLS ligada nas duas tabelas SEM política, de propósito (ver
-- isolamento-entre-inquilinos.md): nenhuma delas tem `org_id` — não são dado
-- de cliente, são configuração/infra da própria fábrica — e a única porta de
-- entrada é o service-role (`db()` em `@/lib/data`), que ignora RLS de
-- qualquer forma. RLS sem política aqui não é o cadeado real; é a rede que
-- pega se algum dia uma rota trocar de service-role para o cliente de sessão.
--
-- O QUE ESTA MIGRATION NÃO FAZ: não semeia a linha id=1 (ver acima), não cria
-- política de RLS (não há sessão que precise passar por ela) e não mexe em
-- nenhuma tabela existente.
--
-- ✅ SEGURO: duas tabelas novas e uma função nova, nada tocando o que já
-- existe. Nenhum dado para migrar.
--
-- ROLLBACK:
--   drop function if exists public.toledo_tv_rate_incrementar(text, bigint);
--   drop table if exists public.toledo_tv_rate;
--   drop table if exists public.toledo_painel_tv;

begin;

create table if not exists public.toledo_painel_tv (
  id smallint primary key default 1 check (id = 1),
  codigo text not null unique,
  publico boolean not null default false,
  segundos_por_tela integer not null default 45,
  paineis jsonb not null default '["VENDAS_MES","PRODUCAO","ENTREGAS"]'::jsonb,
  codigo_trocado_em timestamptz,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid
);
alter table public.toledo_painel_tv enable row level security;
comment on table public.toledo_painel_tv is
  'Configuração única (id=1) da parede pública do Painel TV. Nasce vazia — semeada só na 1ª leitura do admin (lerConfigTv), nunca pelo caminho público (resolverCodigoTv). RLS ligada sem política: só service-role alcança.';

-- 🔴 O RATE LIMIT MORA NO BANCO. Em serverless cada instância tem a própria
-- memória: um contador em processo não segura varredura de código.
create table if not exists public.toledo_tv_rate (
  ip text not null,
  janela bigint not null,
  tentativas integer not null default 1,
  primary key (ip, janela)
);
alter table public.toledo_tv_rate enable row level security;
comment on table public.toledo_tv_rate is
  'Tentativas de código da parede TV, por IP e por janela de 1 minuto (janelaDoRate, MAX_POR_JANELA=10). Janela vencida (mais de 1h) é varrida pela própria toledo_tv_rate_incrementar — não existe cron de limpeza porque cada chamada já limpa.';

-- Incrementa o contador do IP na janela atual e devolve o total já somado,
-- tudo numa operação atômica do Postgres: ler e depois gravar pelo PostgREST
-- (select, +1, update) perde tentativa quando duas requisições do mesmo IP
-- chegam juntas — as duas leem o mesmo valor antigo e a segunda escrita apaga
-- o incremento da primeira. `insert ... on conflict ... do update` deixa o
-- Postgres serializar a corrida sozinho.
--
-- 🔴 SECURITY INVOKER (o padrão, por não declarar `security definer`) é
-- proposital: a função roda com o papel de quem chama. Como `toledo_tv_rate`
-- tem RLS ligada sem política, chamar esta função como `anon`/`authenticated`
-- esbarra na RLS e falha — só o service-role (que ignora RLS) consegue
-- gravar. Se um dia isto virar `security definer`, a função passa a rodar
-- com o dono (bypassa RLS por dentro) e qualquer papel com EXECUTE — que no
-- Postgres é concedido a PUBLIC por padrão — ganha escrita na tabela.
create or replace function public.toledo_tv_rate_incrementar(p_ip text, p_janela bigint)
returns integer language plpgsql as $$
declare v integer;
begin
  insert into public.toledo_tv_rate (ip, janela, tentativas) values (p_ip, p_janela, 1)
  on conflict (ip, janela) do update set tentativas = public.toledo_tv_rate.tentativas + 1
  returning tentativas into v;
  -- janelas com mais de 1h não servem para nada e só crescem a tabela
  delete from public.toledo_tv_rate where janela < p_janela - 60;
  return v;
end $$;

commit;
