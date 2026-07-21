-- 013_consumo_unico.sql — backstop determinístico contra dupla-baixa de estoque.
-- O consumo teórico de uma OP é idempotente por ref='OP:<id>' em app-level (SELECT→INSERT),
-- mas duas finalizações concorrentes da mesma OP poderiam inserir CONSUMO em dobro antes do
-- guard app-level ver. Este índice único (ref, material_id) por CONSUMO faz o 2º INSERT falhar
-- no banco (o try/catch de moverUmaOP absorve). Uma OP tem material_id único por linha de
-- consumo (consumo é agregado por material), então o INSERT legítimo não colide.
create unique index if not exists idx_mov_consumo_ref_material
  on public.toledo_movimentacao_estoque (ref, material_id)
  where tipo = 'CONSUMO';
