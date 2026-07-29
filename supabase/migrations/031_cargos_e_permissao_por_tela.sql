-- Aplicada em 29/07/2026 (toledo_031_cargos_e_permissao_por_tela).
-- Cópia versionada da migration; ver o SQL completo no histórico do Supabase.
--
-- PERMISSÃO POR TELA + CARGOS. Precedência (src/domain/permissoes.ts):
--   admin > telas do USUÁRIO > telas do CARGO > padrão do PAPEL (nav.ts)
-- NULL = não configurado (cai pra próxima fonte); [] = configurado pra nada.
-- As colunas nascem NULL de propósito: ninguém perde acesso no deploy.

create table if not exists public.toledo_cargos (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,
  descricao     text,
  telas         jsonb not null default '[]'::jsonb,
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists toledo_cargos_nome_uk on public.toledo_cargos (lower(nome));
alter table public.toledo_cargos enable row level security;

alter table public.toledo_profiles
  add column if not exists cargo_id uuid references public.toledo_cargos(id) on delete set null,
  add column if not exists telas jsonb;
create index if not exists toledo_profiles_cargo_idx on public.toledo_profiles (cargo_id);

-- Seed: Administrador, Gerente/Coordenador, Vendedora, PCP, Produção,
-- Logística, Financeiro, Motorista (espelham o padrão de cada papel).
