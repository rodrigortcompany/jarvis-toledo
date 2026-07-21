-- 016_negocio_produto_medidas.sql — orçamento por MEDIDAS (spec da telha).
-- Cada produto do negócio guarda suas medidas (quantidade × comprimento, pingadeira
-- + tamanho) e o acabamento; o m² (quantidade_m2) é calculado a partir delas
-- (área = Σ qtd × comprimento × largura útil do produto). Assim o orçamento carrega
-- a especificação real e pode virar pedido sem redigitar.
alter table public.toledo_negocio_produtos add column if not exists medidas jsonb not null default '[]'::jsonb;
alter table public.toledo_negocio_produtos add column if not exists acabamento text;
