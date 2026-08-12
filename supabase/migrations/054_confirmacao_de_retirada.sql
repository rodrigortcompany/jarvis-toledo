-- CLIENTE RETIRA — a fila de quem busca na fábrica, e o desfecho.
--
-- Rodrigo (12/08/2026): "deixa em Romaneio (Cliente Retira) e uma confirmação
-- se retirou ou não".
--
-- O pedido de retirada não passa pela régua do caminhão (MONTANDO →
-- CARREGANDO → EM_ROTA → ENTREGUE): ele não sai de carro, não tem endereço e
-- não tem frete. Em 11/08 ele era jogado num romaneio automático assim mesmo e
-- ficava preso lá para sempre; a correção o tirou da carga — e então passou a
-- não ter desfecho NENHUM, que é o outro extremo do mesmo problema: a fábrica
-- sem como registrar que o cliente veio buscar.
--
-- Régua própria: aguardando → retirado, ou não retirou (volta para a fila
-- quando ele aparecer).

alter table toledo_pedidos
  add column if not exists retirada_status text,
  add column if not exists retirado_em     timestamptz,
  add column if not exists retirado_por    uuid,
  add column if not exists retirada_obs    text;

comment on column toledo_pedidos.retirada_status is
  'AGUARDANDO (implícito por NULL) | RETIRADO | NAO_RETIRADO.';
comment on column toledo_pedidos.retirado_em is
  'Quando o cliente levou. RETIRADO sem esta data conta como AGUARDANDO: errar para "ainda está aqui" custa uma conferência no galpão; errar para "levou" faz procurar mercadoria que nunca saiu.';
comment on column toledo_pedidos.retirado_por is
  'Quem da fábrica entregou. Confirmar duas vezes reescreveria este campo, por isso RETIRADO é terminal.';
comment on column toledo_pedidos.retirada_obs is
  'Quem veio buscar, placa, observação da entrega no balcão.';
