-- A TAXA DO CARTÃO É CUSTO DA TOLEDO, NÃO ACRÉSCIMO NO PREÇO DO CLIENTE
--
-- Rodrigo, 31/08/2026: "a Toledo parcela, com taxa para Toledo Metais. Não
-- repassa taxas para o cliente final."
--
-- A migration 064 nasceu com a regra da call de 18/08, em que o Kaique mandava
-- somar a taxa ao saldo ("o preço com nota, e aí mais a porcentagem"). A decisão
-- mudou: o cliente paga o preço da venda e nada além dele, e a taxa sai da
-- margem.
--
-- 🔴 O NOME DA COLUNA PASSOU A MENTIR, e é por isso que esta migration existe.
-- `cartao_acrescimo` descreve algo somado ao que o cliente paga. O valor que
-- guardamos agora é o oposto: algo SUBTRAÍDO do que a Toledo recebe. Manter o
-- nome antigo faria alguém, daqui a três meses, somá-lo à receita — e o número
-- entraria no lugar errado do DRE sem nada dar erro.
--
--   cartao_acrescimo     → cartao_custo_taxa      (o que a operadora retém)
--   cartao_saldo_no_link → cartao_saldo_parcelado (o saldo PURO, sem acréscimo)
--
-- ✅ SEGURO: nenhuma venda usa estas colunas ainda. Conferido antes de rodar —
-- `select count(*) from toledo_negocios where cartao_parcelas is not null` = 0.
-- Se algum dia houver dado, um rename NÃO o converte: os valores gravados sob a
-- regra antiga seriam acréscimos cobrados do cliente, e virariam custo da
-- empresa por engano.
--
-- ROLLBACK: renomear de volta. Nenhuma coluna é criada nem destruída.

begin;

alter table public.toledo_negocios rename column cartao_acrescimo     to cartao_custo_taxa;
alter table public.toledo_negocios rename column cartao_saldo_no_link to cartao_saldo_parcelado;

comment on column public.toledo_negocios.cartao_custo_taxa is
  'O que a operadora RETÉM da Toledo nesta venda, em reais, calculado sobre o saldo parcelado. É CUSTO, não receita: nunca somar ao valor da venda.';
comment on column public.toledo_negocios.cartao_saldo_parcelado is
  'O saldo cobrado no link do cartão — o valor da venda menos a entrada, SEM acréscimo. É o que o cliente parcela.';
comment on column public.toledo_negocios.cartao_taxa_pct is
  'CET da operadora aplicado NESTA venda, congelado no fechamento. Nunca recalcular a partir da tabela vigente — ver domain/taxa-cartao.ts.';

commit;
