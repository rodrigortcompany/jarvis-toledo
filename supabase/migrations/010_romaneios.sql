-- ============================================================
-- TOLEDO OS — Migration 010: Romaneios (Fase 3) — a carga de um caminhão.
-- Fluxo: MONTANDO → CARREGANDO → EM_ROTA → ENTREGUE (cada status dispara a
-- notificação do cliente). Um pedido só entra num romaneio ativo por vez.
-- RLS ligado sem policies (service-role only).
-- ============================================================

create table if not exists public.toledo_romaneios (
  id            uuid primary key default gen_random_uuid(),
  veiculo_id    uuid references public.toledo_veiculos(id) on delete set null,
  motorista_id  uuid references public.toledo_profiles(user_id) on delete set null,
  status        text not null default 'MONTANDO'
                  check (status in ('MONTANDO','CARREGANDO','EM_ROTA','ENTREGUE','CANCELADO')),
  data_prevista date,
  observacoes   text,
  criado_por    uuid references public.toledo_profiles(user_id),
  carregado_em  timestamptz,
  em_rota_em    timestamptz,
  entregue_em   timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists idx_toledo_romaneios_status on public.toledo_romaneios (status);
create index if not exists idx_toledo_romaneios_criado on public.toledo_romaneios (created_at desc);

create table if not exists public.toledo_romaneio_pedidos (
  id          uuid primary key default gen_random_uuid(),
  romaneio_id uuid not null references public.toledo_romaneios(id) on delete cascade,
  pedido_id   uuid not null references public.toledo_pedidos(id) on delete cascade,
  ordem       int  not null default 0,
  entregue    boolean not null default false,
  unique (romaneio_id, pedido_id)
);
create index if not exists idx_toledo_rom_ped_rom on public.toledo_romaneio_pedidos (romaneio_id);
create index if not exists idx_toledo_rom_ped_ped on public.toledo_romaneio_pedidos (pedido_id);

alter table public.toledo_romaneios enable row level security;
alter table public.toledo_romaneio_pedidos enable row level security;
