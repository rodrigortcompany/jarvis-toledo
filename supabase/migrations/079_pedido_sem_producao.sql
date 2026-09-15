-- 079 — PEDIDO QUE NÃO PASSA PELA FÁBRICA (revisão de 15/09/2026).
--
-- Um pedido só de parafusos (peça de revenda) não gera ordem de produção. A
-- logística decide "pronto para carregar" pelas OPs finalizadas — sem OP, o
-- pedido nunca entrava em carga nem na fila de retirada, e o estoque dos
-- parafusos nunca baixava. O PCP ainda o listaria para sempre como "liberado sem
-- produção".
--
-- `sem_producao` é carimbado por `gerarOrdensProducao` quando nada do pedido é
-- fabricado. Quem lê a carga trata esse pedido como produção pronta
-- (`domain/carga.comPedidosSemProducao`).
alter table toledo_pedidos add column if not exists sem_producao boolean not null default false;
comment on column toledo_pedidos.sem_producao is
  'Nada do pedido é fabricado (só peças de revenda): liberado direto para a expedição, sem ordem de produção.';
