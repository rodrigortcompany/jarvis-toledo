-- ============================================================
-- TOLEDO OS — Migration 009: Veículos + capacidade (ADENDO A3, Fase 3)
-- Frota de entrega: peso, comprimento útil e CAPACIDADE POR PRODUTO
-- (quantas peças de cada modelo cabem). Base para o romaneio e a IA de carga (A4).
-- RLS ligado sem policies (service-role only).
-- ============================================================

create table if not exists public.toledo_veiculos (
  id                  uuid primary key default gen_random_uuid(),
  identificacao       text not null,               -- apelido/nome do caminhão
  placa               text,
  tipo                text,                         -- Toco, Truck, Carreta, Bitrem, Outro
  capacidade_peso_kg  numeric(12,2),
  comprimento_util_m  numeric(6,2),
  motorista_id        uuid references public.toledo_profiles(user_id) on delete set null,
  ativo               boolean not null default true,
  observacoes         text,
  created_at          timestamptz not null default now()
);

-- Capacidade por produto (quantas peças do produto cabem neste veículo).
create table if not exists public.toledo_veiculo_capacidades (
  id             uuid primary key default gen_random_uuid(),
  veiculo_id     uuid not null references public.toledo_veiculos(id) on delete cascade,
  produto_id     uuid not null references public.toledo_produtos(id) on delete cascade,
  quantidade_max int  not null check (quantidade_max >= 0),
  unique (veiculo_id, produto_id)
);
create index if not exists idx_toledo_veic_cap on public.toledo_veiculo_capacidades (veiculo_id);

alter table public.toledo_veiculos enable row level security;
alter table public.toledo_veiculo_capacidades enable row level security;
