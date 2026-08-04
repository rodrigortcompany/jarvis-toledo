-- 036 — FORMA DE PAGAMENTO no recebimento
--
-- ORIGEM (Rodrigo, lista de ajustes de 31/07/2026):
--   "formas de pagamento: dinheiro, pix (com o banco) e cartão"
--
-- `tipo` já existia e responde OUTRA pergunta: ENTRADA ou PARCELA (o momento).
-- `forma` responde COMO o dinheiro entrou. São eixos independentes: existe
-- entrada em pix e parcela em dinheiro.
--
-- O "com o banco" do pix vira FK para a conta bancária que já existe no
-- financeiro (toledo_fin_contas_bancarias) — em vez de um campo de texto onde
-- cada pessoa escreve "Itau", "itaú" e "ITAU" e a conciliação não fecha.

alter table toledo_pedido_pagamentos
  add column if not exists forma             text,
  add column if not exists conta_bancaria_id uuid;

comment on column toledo_pedido_pagamentos.forma is
  'DINHEIRO | PIX | CARTAO. Null nos lançamentos anteriores a esta migration.';
comment on column toledo_pedido_pagamentos.conta_bancaria_id is
  'Conta que recebeu (o "banco" do pix). Obrigatório quando forma = PIX.';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'toledo_pedido_pagamentos_forma_chk') then
    alter table toledo_pedido_pagamentos
      add constraint toledo_pedido_pagamentos_forma_chk
      check (forma is null or forma in ('DINHEIRO', 'PIX', 'CARTAO'));
  end if;

  if not exists (select 1 from pg_constraint where conname = 'toledo_pedido_pagamentos_conta_fk') then
    alter table toledo_pedido_pagamentos
      add constraint toledo_pedido_pagamentos_conta_fk
      foreign key (conta_bancaria_id) references toledo_fin_contas_bancarias (id);
  end if;

  -- Pix sem banco não concilia. Lançamento antigo (forma null) continua válido.
  if not exists (select 1 from pg_constraint where conname = 'toledo_pedido_pagamentos_pix_banco_chk') then
    alter table toledo_pedido_pagamentos
      add constraint toledo_pedido_pagamentos_pix_banco_chk
      check (forma is distinct from 'PIX' or conta_bancaria_id is not null);
  end if;
end $$;

create index if not exists idx_toledo_pedido_pagamentos_conta
  on toledo_pedido_pagamentos (conta_bancaria_id)
  where conta_bancaria_id is not null;
