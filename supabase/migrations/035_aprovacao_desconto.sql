-- 035 — APROVAÇÃO DE DESCONTO ABAIXO DO MÍNIMO
--
-- ORIGEM (Rodrigo, lista de ajustes de 31/07/2026):
--   "quando a vendedora quiser dar desconto abaixo do mínimo, tem que pedir
--    aprovação do Kaique ou do Jefferson, e eles precisam ser notificados"
--
-- ANTES: src/domain/alcada.ts fazia BLOQUEIO DURO — estourou a alçada, o orçamento
-- não salvava e a venda parava ali. Agora estourar a alçada não impede salvar:
-- marca o orçamento como PENDENTE e trava a LIBERAÇÃO (que é o que vira pedido).
--
-- QUEM APROVA: `aprova_desconto` no perfil, e admin sempre. Kaique já é admin;
-- Jefferson entra marcando a flag, sem precisar de migration nova.

alter table toledo_pedidos
  add column if not exists desconto_aprovacao        text not null default 'NAO_REQUER',
  add column if not exists desconto_solicitado_pct   numeric,
  add column if not exists desconto_teto_pct         numeric,
  add column if not exists desconto_solicitado_em    timestamptz,
  add column if not exists desconto_solicitado_por   uuid,
  add column if not exists desconto_decidido_em      timestamptz,
  add column if not exists desconto_decidido_por     uuid,
  add column if not exists desconto_decisao_obs      text;

comment on column toledo_pedidos.desconto_aprovacao is
  'NAO_REQUER | PENDENTE | APROVADO | RECUSADO. PENDENTE bloqueia a liberação do pedido.';
comment on column toledo_pedidos.desconto_solicitado_pct is
  'Maior desconto pedido no orçamento (%), o que estourou a alçada.';
comment on column toledo_pedidos.desconto_teto_pct is
  'Alçada de quem lançou, no momento do pedido — congelada para a decisão não mudar de base.';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'toledo_pedidos_desconto_aprovacao_chk') then
    alter table toledo_pedidos
      add constraint toledo_pedidos_desconto_aprovacao_chk
      check (desconto_aprovacao in ('NAO_REQUER', 'PENDENTE', 'APROVADO', 'RECUSADO'));
  end if;
end $$;

-- Fila de aprovação: índice parcial, porque só o PENDENTE é consultado.
create index if not exists idx_toledo_pedidos_desconto_pendente
  on toledo_pedidos (desconto_solicitado_em)
  where desconto_aprovacao = 'PENDENTE';

-- Quem tem o poder de aprovar (além de admin).
alter table toledo_profiles
  add column if not exists aprova_desconto boolean not null default false;

comment on column toledo_profiles.aprova_desconto is
  'Pode aprovar desconto acima da alçada da vendedora (Kaique, Jefferson). Admin sempre pode.';
