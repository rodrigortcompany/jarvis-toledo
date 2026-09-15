-- 081 — O GANHO JÁ SAI COM TUDO QUE O PEDIDO PRECISA (Rodrigo, 15/09/2026).
--
-- "No pedido, precisa estar como ficou acordado o pagamento, endereço completo
-- da entrega (com referência), e valor total, meios de pagamentos... assim que
-- arrastar pra dentro da etapa GANHO, precisa solicitar todas essas
-- informações, pq dali pra frente já tem que ter todos os dados."
--
-- Decisões dele: entrada e saldo com meios SEPARADOS, mais uma observação do
-- combinado; entrega com endereço completo e ponto de referência, OU cliente
-- retira na fábrica.
--
-- O meio do SALDO continua em `fechamento_forma_pagamento` (é ele que liga a
-- condição de cartão); o da entrada ganha coluna própria.
alter table toledo_negocios
  add column if not exists fechamento_entrada_forma text,
  add column if not exists fechamento_obs_pagamento text;
alter table toledo_negocios drop constraint if exists toledo_negocios_fechamento_entrada_forma_check;
alter table toledo_negocios add constraint toledo_negocios_fechamento_entrada_forma_check
  check (fechamento_entrada_forma is null or fechamento_entrada_forma in ('DINHEIRO', 'PIX', 'CARTAO'));
comment on column toledo_negocios.fechamento_entrada_forma is 'Meio de pagamento da ENTRADA combinada no Ganho. O do saldo fica em fechamento_forma_pagamento.';
comment on column toledo_negocios.fechamento_obs_pagamento is 'O combinado do pagamento em texto (ex.: saldo na entrega), dito no Ganho e impresso no pedido.';

-- O motorista precisa achar a obra: referência e complemento no endereço.
alter table toledo_enderecos
  add column if not exists complemento text,
  add column if not exists referencia text;
comment on column toledo_enderecos.referencia is 'Ponto de referência para a entrega (ex.: portão azul ao lado do mercado).';
