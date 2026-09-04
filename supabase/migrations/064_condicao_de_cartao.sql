-- A CONDIÇÃO DE CARTÃO FICA GRAVADA NA VENDA, COM A TAXA CONGELADA
--
-- Kaique, 18/08/2026 (call, 35:16): "para cartão a regra é: sempre quando é
-- fiscal, quando tem que tirar nota. Então já puxa o preço COM NOTA, e aí mais a
-- porcentagem. Sempre 40% de entrada, e o saldo em 3 ou 5 vezes. A entrada ele
-- faz PIX na conta nossa, e o saldo vai no cartão pelo link. Ela tem que pegar
-- então o SALDO e fazer vezes a taxa do cartão."
--
-- `toledo_negocios` já guardava `fechamento_forma_pagamento` (migration 052) e
-- `entrada_valor` (051). O que faltava era o resto do acordo quando a forma é
-- CARTÃO: em quantas vezes, com qual taxa, e quanto disso é acréscimo.
--
-- 🔴 A TAXA É CONGELADA, NÃO CONSULTADA. É a mesma lei da migration 063 para o
-- custo: a proposta Pagar.me D2 valia até 20/08/2026 e o próprio PDF prevê
-- repreciificação se o faturamento no cartão ficar abaixo de 85% dos R$ 45.000
-- acordados. No dia em que a taxa mudar, uma venda de agosto que lesse a tabela
-- de hoje mostraria um acréscimo que nunca foi cobrado do cliente — e o
-- financeiro cobraria valor diferente do que está no link já enviado.
--
-- ⚠️ NULO É DE PROPÓSITO em venda antiga e em venda que não é no cartão. Zero
-- diria "cartão sem taxa", que é uma afirmação; nulo diz "não se aplica".
--
-- ⚠️ O TOTAL DO PEDIDO NÃO MUDA. O acréscimo é condição de PAGAMENTO, não preço
-- de produto: mexer em `toledo_pedidos.valor_total` mudaria receita, CMV, margem
-- e a base da nota — e a nota, o Kaique foi explícito, é 100% do valor da venda.
-- O acréscimo vive aqui, ao lado do acordo que o gerou.
--
-- ROLLBACK: colunas aditivas e nulas em linha antiga; basta dropá-las.

begin;

alter table public.toledo_negocios
  add column if not exists cartao_parcelas      smallint,
  add column if not exists cartao_taxa_pct      numeric(6,3),
  add column if not exists cartao_acrescimo     numeric(12,2),
  add column if not exists cartao_saldo_no_link numeric(12,2);

comment on column public.toledo_negocios.cartao_parcelas is
  'Em quantas vezes o SALDO foi parcelado no link. Nulo quando a venda não é no cartão.';
comment on column public.toledo_negocios.cartao_taxa_pct is
  'CET da operadora aplicado NESTA venda, congelado no fechamento. Nunca recalcular a partir da tabela vigente — ver domain/taxa-cartao.ts.';
comment on column public.toledo_negocios.cartao_acrescimo is
  'A taxa em reais, calculada sobre o SALDO (nunca sobre o total — a entrada é PIX e não passa pela operadora).';
comment on column public.toledo_negocios.cartao_saldo_no_link is
  'O que foi cobrado no link do cartão: saldo + acréscimo. O que o cliente parcela.';

-- Parcelamento fora da tabela da operadora é digitação, não negócio.
alter table public.toledo_negocios
  drop constraint if exists toledo_negocios_cartao_parcelas_valido;
alter table public.toledo_negocios
  add constraint toledo_negocios_cartao_parcelas_valido
  check (cartao_parcelas is null or (cartao_parcelas between 1 and 12));

commit;
