-- A FORMA DE PAGAMENTO DO FECHAMENTO TEM CAMPO PRÓPRIO.
--
-- 🔴 Correção de uma decisão errada minha na migration 051, pega no code-review
-- antes de gravar o primeiro registro.
--
-- Ali eu escrevi que reusar `orc_forma_pagamento` era o certo, "porque é a mesma
-- pergunta". Não é. `orc_forma_pagamento` (migration 043) é TEXTO LIVRE com as
-- CONDIÇÕES comerciais que saem impressas na proposta do cliente — coisas como
-- "50% de entrada, saldo em 30/60 dias". O Ganho grava um enum curto (PIX,
-- Dinheiro, Cartão). Gravar "PIX" naquele campo apagaria, sem volta, o que a
-- vendedora negociou e mandou por escrito para o cliente.
--
-- São duas perguntas diferentes: COMO ele paga, e EM QUE CONDIÇÕES foi acordado.

alter table toledo_negocios
  add column if not exists fechamento_forma_pagamento text;

comment on column toledo_negocios.fechamento_forma_pagamento is
  'COMO o cliente paga (PIX/Dinheiro/Cartão), informado ao marcar Ganho. NÃO confundir com orc_forma_pagamento, que é o texto livre das CONDIÇÕES comerciais impresso na proposta.';
