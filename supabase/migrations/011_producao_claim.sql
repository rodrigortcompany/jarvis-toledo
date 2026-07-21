-- TOLEDO OS — Migration 011: claim atômico de geração de produção.
-- Fecha a corrida (TOCTOU) que criava OPs duplicadas: a geração "reivindica"
-- o pedido com um UPDATE ... WHERE producao_gerada_em IS NULL (só um vence).
alter table public.toledo_pedidos
  add column if not exists producao_gerada_em timestamptz;
