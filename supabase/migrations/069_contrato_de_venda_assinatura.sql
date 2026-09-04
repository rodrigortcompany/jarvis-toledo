-- O CONTRATO DA VENDA, PARA O CLIENTE ACEITAR OS TERMOS
--
-- Rodrigo, 31/08/2026: "assim que confirmar a venda, enviar junto com a mensagem
-- de pedido aprovado o link de assinatura dessa venda... pra ele dar um aceite
-- ali nos termos. Assim que receber a mercadoria faça isso, sobre garantia —
-- então ele está assinando e vale judicialmente."
--
-- Estas quatro colunas são o GANCHO da assinatura eletrônica, e nascem vazias:
-- a integração (ZapSign é a recomendação — assinatura por WhatsApp nativa)
-- depende de conta contratada e do TEXTO DO CONTRATO, que é jurídico e não sai
-- daqui.
--
-- 🔴 VAZIO NÃO QUEBRA NADA. `{link_assinatura}` renderiza string vazia enquanto
-- `contrato_url` for nulo, então a mensagem de venda confirmada já funciona hoje
-- sem o link — e passa a incluí-lo no dia em que a integração entrar, sem tocar
-- no template que o admin escreveu.
--
-- `contrato_ref` guarda o id do documento no provedor. Sem ele, o webhook de
-- "assinado" chega e não há como saber a qual pedido ele pertence — casar por
-- nome de cliente ou valor é o tipo de heurística que erra no pior momento.
--
-- ROLLBACK: dropar as quatro colunas.

begin;

alter table public.toledo_pedidos
  add column if not exists contrato_url        text,
  add column if not exists contrato_enviado_em timestamptz,
  add column if not exists contrato_assinado_em timestamptz,
  add column if not exists contrato_ref        text;

comment on column public.toledo_pedidos.contrato_url is
  'Link do contrato para o cliente assinar. Preenchido pela integracao de assinatura eletronica; NULO enquanto ela nao estiver ligada, e a mensagem sai sem o link em vez de sair com a variavel crua.';
comment on column public.toledo_pedidos.contrato_assinado_em is
  'Quando o cliente assinou. NULO = pendente de assinatura. E o que a tag da tela le.';
comment on column public.toledo_pedidos.contrato_ref is
  'Identificador do documento no provedor (ZapSign/Autentique), para consultar status e casar o webhook de assinatura com o pedido.';

commit;
