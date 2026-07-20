-- TOLEDO OS — Migration 002: status operacional das máquinas (ADENDO A1)
-- Aplicada em 20/07/2026 via MCP.
alter table public.toledo_maquinas
  add column if not exists status_operacional text not null default 'OPERANDO'
    check (status_operacional in ('OPERANDO','PARADA','MANUTENCAO','QUEBRADA')),
  add column if not exists status_motivo text,
  add column if not exists status_desde timestamptz not null default now();
