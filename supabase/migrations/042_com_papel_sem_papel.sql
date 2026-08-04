-- COM PAPEL × SEM PAPEL — qual das duas tabelas da planilha o orçamento usa.
--
-- PEDIDO (Rodrigo, 04/08/2026): "campo de CHECK antes do PRODUTO — COM PAPEL e
-- SEM PAPEL (para identificar COM NF ou SEM NF). Se SEM NF → VALOR menor da
-- planilha. COM NF → Valor maior. Tem isso na planilha, tudo separadinho."
--
-- Os dois preços JÁ ESTAVAM no banco desde a importação da planilha, só que sob
-- nomes que escondiam o que eram (decisão dele em 27/07, revertida agora):
--   toledo_precos_matriz.preco_cheio_base = planilha `preco_nf`      (maior)
--   toledo_precos_matriz.preco_piso_base  = planilha `preco_sem_nf`  (menor)
-- Nenhum preço muda aqui. O que entra é o CAMPO QUE ESCOLHE a tabela.
--
-- ⚠️ O flag vive no NEGÓCIO, não no item: nota fiscal é do documento inteiro.
-- Metade do pedido com nota e metade sem é impossível de emitir, então o
-- sistema não deixa isso nem existir como estado.
--
-- No ITEM o campo é CÓPIA HISTÓRICA: registra em qual tabela aquele preço foi
-- puxado. Sem isso, virar o check do negócio depois deixaria itens com preço de
-- uma tabela e rótulo de outra, sem ninguém conseguir dizer o que aconteceu.

alter table toledo_negocios
  add column if not exists com_nf boolean not null default true;

alter table toledo_negocio_produtos
  add column if not exists com_nf boolean not null default true;

comment on column toledo_negocios.com_nf is
  'true = COM PAPEL (com nota, tabela de valor maior) · false = SEM PAPEL (sem nota, tabela menor). Padrão true: quem não escolheu vende com nota.';

comment on column toledo_negocio_produtos.com_nf is
  'Tabela em que ESTE item teve o preço puxado, no momento da gravação. Cópia histórica do negócio — não editar direto.';

-- O default true já reclassifica todo o histórico como "com papel", que é o
-- comportamento que estava no ar até hoje (o sistema só usava a coluna maior
-- como preço de tabela). Nenhuma linha antiga muda de valor.
