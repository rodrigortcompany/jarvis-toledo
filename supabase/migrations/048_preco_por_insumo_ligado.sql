-- 048 — VIRA A CHAVE E TIRA O PIR DE CIRCULAÇÃO
--
-- Três decisões do Rodrigo em 07/08/2026, depois de ver a comparação:
--
--   1. "confirma"                          → as margens da calculadora valem.
--   2. "faz tudo com insumos + margem       → pintura virou item da composição
--       de cada coisa"                        e recebe markup (feito no código).
--   3. "eles nao fazem mais PIR por         → TERMOPIR sai da venda.
--       enquanto"
--
-- ⚠️ ESTA MIGRATION MUDA O PREÇO DE VENDA DE TODO O CATÁLOGO. Medido nos 371
-- produtos antes de aplicar: preço de tabela cai 20,7% (termo), 24,8%
-- (termoforro), 26,6% (simples) e 28,2% (semitermo). Foi exatamente esse número
-- que o Rodrigo confirmou. Orçamento já fechado NÃO muda — o preço do item é
-- congelado em `toledo_negocio_produtos` no momento em que entra no negócio.
--
-- Para voltar atrás: `update toledo_precificacao_config set origem_preco='MATRIZ'`.
-- As 455 linhas da planilha continuam no banco, intactas.

-- ───────────────────────────────────────────────────────────────────────────
-- 1. TERMOPIR sai da venda
-- ───────────────────────────────────────────────────────────────────────────
--
-- DESATIVA, não apaga. "Por enquanto" quer dizer que volta: apagar as 84 linhas
-- jogaria fora o preço histórico do produto, e recompor isso depois — com os
-- custos de hoje — daria outro número. `ativo = false` já é respeitado por
-- `matrizPrecoCRM()` e pela comparação da tela de Margens, então o tipo some da
-- cascata sozinho.
--
-- Pedidos e orçamentos antigos com TERMOPIR seguem inteiros: eles não leem a
-- matriz, leem o preço que gravaram.
update toledo_precos_matriz set ativo = false where tipo = 'TELHA TERMOPIR';

-- O insumo PIR continua cadastrado no estoque (movimentação e CMV históricos
-- dependem dele), só não participa de preço — já estava assim desde a 047.
update toledo_materiais set ativo = false where nome = 'PIR Trapézio de 30';

-- ───────────────────────────────────────────────────────────────────────────
-- 2. O preço passa a nascer do insumo
-- ───────────────────────────────────────────────────────────────────────────
update toledo_precificacao_config
   set origem_preco = 'INSUMOS',
       atualizado_em = now()
 where id = 1;
