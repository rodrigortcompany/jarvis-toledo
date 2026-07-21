-- 019: cores por face (superior/inferior) + acabamento forro no item;
-- tamanho da pingadeira na medida. A largura da telha é definida pela máquina/
-- modelo (largura_util do produto), não é mais digitada por medida.
-- Colunas antigas (cor, largura_especial_cm) ficam por compatibilidade — o form
-- novo preenche `cor` com a cor superior.
alter table toledo_itens_pedido
  add column if not exists cor_superior text,
  add column if not exists cor_inferior text,
  add column if not exists acabamento_forro text;

alter table toledo_medidas
  add column if not exists pingadeira_tamanho_cm numeric;
