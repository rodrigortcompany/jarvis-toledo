-- FECHAMENTO DA VENDA — o que a vendedora informa ao mover para "Ganho".
--
-- Regra do Rodrigo (11/08/2026): "quando mover para a parte de Ganho vai pedir
-- qual é a forma de pagamento, quanto que é o valor de entrada, e daí sim vai
-- ficar em amarelo, vai passar pela aprovação... após aprovado vai entrar para
-- o PCP na produção."
--
-- A FORMA DE PAGAMENTO já existe em `toledo_negocios.orc_forma_pagamento`
-- (migration 043) — é a condição negociada no orçamento, e é a mesma que fecha
-- a venda. Não se cria um segundo campo para a mesma pergunta: dois lugares
-- guardando "como o cliente paga" divergem no dia em que alguém editar um só.
--
-- Falta a ENTRADA, que só existe no fechamento: no orçamento ainda não há
-- acordo sobre quanto entra agora.

alter table toledo_negocios
  add column if not exists entrada_valor    numeric(12,2),
  add column if not exists fechado_em       timestamptz,
  add column if not exists fechado_por      uuid;

comment on column toledo_negocios.entrada_valor is
  'Valor de entrada acordado no fechamento. NULL = venda ainda não fechada, ou sem entrada.';
comment on column toledo_negocios.fechado_em is
  'Quando a vendedora marcou GANHO informando pagamento e entrada. Diferente de `ganho_em`, que é a data da etapa: os dois nascem juntos hoje, mas o fechamento é o ATO da vendedora e o ganho é o ESTADO do funil — separá-los evita que corrigir a etapa reescreva o histórico de quem fechou.';
comment on column toledo_negocios.fechado_por is
  'Quem registrou o fechamento. A aprovação é de outra pessoa (ver toledo_profiles.aprova_desconto).';
