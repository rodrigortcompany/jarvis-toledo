-- O EVENTO "VENDA CONFIRMADA" NA RÉGUA DE COMUNICAÇÃO
--
-- Rodrigo, 31/08/2026: "assim que fechar a venda, disparar uma mensagem pro lead
-- e fazer todo o processo de venda... junto com essa mensagem de pedido aprovado,
-- já o link de assinatura dessa venda."
--
-- 🔴 A CONSTRAINT ENUMERA OS EVENTOS, e é por isso que esta migration existe.
-- Adicionar 'VENDA_FECHADA' só no TypeScript passava no typecheck, no build e em
-- todos os testes de unidade — e morreria no primeiro insert, em produção, com
-- o pedido já liberado. Banco antes do código.
--
-- ⚠️ AS DUAS TABELAS. `toledo_notif_envios` tem a mesma lista; esquecer dela
-- deixaria a mensagem sair e o LOG falhar, que é o pior dos dois mundos — o
-- cliente recebe e a empresa não sabe que enviou.
--
-- ⚠️ O TEMPLATE NASCE DESATIVADO (`ativo = false`), de propósito. Ativar é
-- mandar WhatsApp de verdade para o telefone cadastrado no pedido, e essa é
-- decisão de quem opera, não efeito colateral de uma migration. O texto já fica
-- pronto para revisão em Notificações → Templates.
--
-- ROLLBACK: voltar as duas constraints à lista de 6 e apagar a linha do template.

begin;

alter table public.toledo_notif_templates
  drop constraint if exists toledo_notif_templates_evento_check;
alter table public.toledo_notif_templates
  add constraint toledo_notif_templates_evento_check
  check (evento = any (array['VENDA_FECHADA','PRODUCAO','CARREGAMENTO','ROTA','PRE_ENTREGA','ENTREGUE','POS_ENTREGA_D7']));

alter table public.toledo_notif_envios
  drop constraint if exists toledo_notif_envios_evento_check;
alter table public.toledo_notif_envios
  add constraint toledo_notif_envios_evento_check
  check (evento = any (array['VENDA_FECHADA','PRODUCAO','CARREGAMENTO','ROTA','PRE_ENTREGA','ENTREGUE','POS_ENTREGA_D7']));

insert into public.toledo_notif_templates (evento, nome, corpo, ativo, midia, offset_dias)
values (
  'VENDA_FECHADA',
  'Venda confirmada',
  E'Compra confirmada, {cliente}! ✅\n\nSeu pedido {pedido} foi aprovado e ja entrou na nossa fila de producao.\n\nValor: {valor_total}\nAtendimento: {vendedor}\n\nPara concluir, confirme os termos da compra aqui:\n{link_assinatura}\n\nQualquer duvida e so chamar por aqui. Obrigado pela confianca!\nToledo Metais',
  false,
  '[]'::jsonb,
  0
)
on conflict (evento) do nothing;

commit;
