-- CONGELAR O CUSTO NA VENDA E MARCAR A ORIGEM FISCAL DA COMPRA
--
-- Kaique, 18/08/2026: "ele tem que considerar sempre o custo de acordo com a
-- data que foi fechada. Se alterar, o sistema tem que manter o que foi para trás
-- — senão distorce todo o período para trás."
--
-- E: "quando eu fizer a compra da bobina, eu tenho que mencionar com nota ou sem
-- nota, para eu saber dois estoques."
--
-- `toledo_movimentacao_estoque` já tem `custo_unit_snapshot` — o estoque já
-- congela custo por movimentação. O conceito não é novo nesta casa; o que
-- faltava era o equivalente no ITEM DE VENDA, que é o que o DRE lê. Esta
-- migration estende o mesmo padrão para `toledo_negocio_produtos` e
-- `toledo_itens_pedido`, e completa o lado da compra com a origem fiscal.
--
-- ⚠️ NULO É DE PROPÓSITO nas linhas antigas. Preencher com o custo de hoje seria
-- inventar história: aquela venda foi fechada com outro custo, e ninguém sabe
-- qual. `custo-historico.ts` trata o nulo como estimativa e MARCA a linha.
--
-- ROLLBACK: todas as colunas são aditivas e nulas em linha antiga; basta
-- dropar as colunas (e o tipo `toledo_origem_fiscal`, se nada mais o usar).

begin;

-- ── Custo congelado no item do orçamento ───────────────────────────────────
alter table public.toledo_negocio_produtos
  add column if not exists custo_liquido_m numeric(12,4),
  add column if not exists custo_bruto_m   numeric(12,4),
  add column if not exists custo_congelado_em timestamptz;

comment on column public.toledo_negocio_produtos.custo_liquido_m is
  'Custo por metro COM crédito de imposto, na data em que o item foi salvo. Nunca recalcular.';
comment on column public.toledo_negocio_produtos.custo_bruto_m is
  'Custo por metro SEM crédito, na data em que o item foi salvo. Nunca recalcular.';
comment on column public.toledo_negocio_produtos.custo_congelado_em is
  'Quando o custo foi congelado. Nulo = item anterior à migration 063.';

-- ── O mesmo no item do pedido, que é o que o DRE lê ────────────────────────
alter table public.toledo_itens_pedido
  add column if not exists custo_liquido_m numeric(12,4),
  add column if not exists custo_bruto_m   numeric(12,4);

comment on column public.toledo_itens_pedido.custo_liquido_m is
  'Copiado do item do orçamento na geração do pedido. Fonte do DRE.';
comment on column public.toledo_itens_pedido.custo_bruto_m is
  'Copiado do item do orçamento na geração do pedido. Fonte do DRE.';

-- ── Origem fiscal da entrada de estoque ────────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_type where typname = 'toledo_origem_fiscal') then
    create type toledo_origem_fiscal as enum ('COM_NOTA', 'SEM_NOTA');
  end if;
end $$;

alter table public.toledo_movimentacao_estoque
  add column if not exists origem_fiscal toledo_origem_fiscal;

comment on column public.toledo_movimentacao_estoque.origem_fiscal is
  'Como a mercadoria ENTROU. Sem nota não tem crédito de imposto — é o que separa os dois estoques do DRE. Nulo em movimento anterior à 063.';

commit;
