-- 012_indices_fk.sql — índices nas FKs de caminho quente (achado da revisão de dados).
-- Sem índice, o join mais consultado do sistema (itens por pedido) e os lookups de
-- endereço/preço/op-item viram seq scan que cresce com o volume. IF NOT EXISTS = idempotente.
create index if not exists idx_toledo_itens_pedido_pedido_id on public.toledo_itens_pedido (pedido_id);
create index if not exists idx_toledo_op_itens_item_id on public.toledo_op_itens (item_id);
create index if not exists idx_toledo_enderecos_cliente_id on public.toledo_enderecos (cliente_id);
create index if not exists idx_toledo_tabela_preco_produto_id on public.toledo_tabela_preco (produto_id);
