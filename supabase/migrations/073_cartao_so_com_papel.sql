-- CARTÃO É SEMPRE COM PAPEL
--
-- Kaique, call de 18/08/2026 (35:16): "para cartão, a regra é, ela sempre vai
-- ser quando é com papel, quando é fiscal, quando tem que tirar nota". Rodrigo,
-- 10/09/2026: "cartão é sempre com NF".
--
-- A regra estava escrita no código desde 31/08 e nada a conferia: a condição
-- de cartão aparecia em orçamento sem papel, e o juro saía calculado sobre o
-- preço sem nota. O código agora barra na tela, nas duas portas do Ganho, na
-- action da condição e na troca de tabela. Ela desce para o banco pela mesma
-- razão do teto de 5 (migration 066): tela e action podem ser contornadas por
-- import, script ou correção manual.
--
-- ─── COMO A TABELA É LIDA ─────────────────────────────────────────────────
--
-- Espelha `tabelaDe` (src/domain/tabela-preco.ts): `tabela_preco` manda — a
-- constraint da 068 garante que só existem COM_NF, SEM_NF e REVENDA — e o
-- registro anterior à 068, com `tabela_preco` nulo, cai no boolean `com_nf`.
-- REVENDA passa: é com papel.
--
-- ⚠️ SÓ TRAVA `cartao_parcelas`, e não o texto `fechamento_forma_pagamento`.
-- No código novo, Ganho no cartão sempre grava as parcelas (`validarFechamento`
-- exige), então esta trava cobre o fechamento também. Travar o texto agora faria
-- o Ganho do deploy de 25/08, que ainda está no ar, estourar com erro de banco
-- numa venda sem papel marcada como cartão — antes de existir a tela que explica
-- a regra. O código de 25/08 não conhece `cartao_parcelas` e nunca o grava, então
-- esta constraint não alcança nada dele.
--
-- ✅ SEGURO: conferido antes de rodar — 2 negócios, nenhum com condição de
-- cartão, nenhum sem papel.
--
-- ROLLBACK:
--   alter table public.toledo_negocios drop constraint toledo_negocios_cartao_so_com_papel;

begin;

alter table public.toledo_negocios
  drop constraint if exists toledo_negocios_cartao_so_com_papel;
alter table public.toledo_negocios
  add constraint toledo_negocios_cartao_so_com_papel
  check (
    cartao_parcelas is null
    or coalesce(tabela_preco, case when com_nf is false then 'SEM_NF' else 'COM_NF' end) <> 'SEM_NF'
  );

commit;
