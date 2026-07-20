-- TOLEDO OS — Migration 003: status CANCELADO na Ordem de Produção (spec-kanban §7.3).
-- O cancelarOP() já grava 'CANCELADO'; o check original só aceitava PENDENTE/EM_PRODUCAO/FINALIZADO.
alter table public.toledo_ordens_producao
  drop constraint if exists toledo_ordens_producao_status_check;

alter table public.toledo_ordens_producao
  add constraint toledo_ordens_producao_status_check
  check (status in ('PENDENTE','EM_PRODUCAO','FINALIZADO','CANCELADO'));

alter table public.toledo_ordens_producao
  add column if not exists cancelado_ts timestamptz,
  add column if not exists cancelamento_motivo text;
