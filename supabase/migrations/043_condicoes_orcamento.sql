-- CONDIÇÕES DO ORÇAMENTO: padrão editável + override por venda.
--
-- Rodrigo (05/08/2026): "precisava de um campo OBS pra vendedora adicionar
-- informações. E essas condições podem ficar padrão pra todas, porém com
-- possibilidade de alteração pela vendedora."
--
-- ⚠️ POR QUE PADRÃO **E** OVERRIDE, E NÃO SÓ TEXTO LIVRE EM CADA ORÇAMENTO:
-- as condições são compromisso da empresa, não da vendedora. Deixar cada uma
-- escrever do zero faz o prazo de entrega variar de proposta para proposta e
-- vira promessa que a fábrica não assinou. O padrão é a palavra da Toledo; o
-- override é a exceção negociada, e fica registrado como exceção.
--
-- ⚠️ Cada condição tem coluna PRÓPRIA (e não um texto único) para dar pra mudar
-- só o frete de um orçamento sem recopiar as outras duas — que é o caso comum,
-- e é onde o copiar-e-colar introduz erro.

create table if not exists toledo_config_orcamento (
  id int primary key default 1 check (id = 1),   -- linha única
  forma_pagamento text not null default 'A combinar com o vendedor (à vista, entrada + saldo, ou parcelado).',
  prazo_entrega   text not null default 'Confirmado na aprovação do pedido, conforme a programação da produção.',
  frete           text not null default 'A combinar conforme o local de entrega.',
  dias_validade   int  not null default 15 check (dias_validade between 1 and 365),
  observacao_padrao text,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid
);

insert into toledo_config_orcamento (id) values (1) on conflict (id) do nothing;

alter table toledo_negocios
  add column if not exists orc_obs             text,
  add column if not exists orc_forma_pagamento text,
  add column if not exists orc_prazo_entrega   text,
  add column if not exists orc_frete           text;

comment on table toledo_config_orcamento is
  'Condições padrão do orçamento. Linha única (id=1).';
comment on column toledo_negocios.orc_obs is
  'Observações que a VENDEDORA escreve neste orçamento. Sai no impresso do cliente.';
comment on column toledo_negocios.orc_forma_pagamento is
  'Override SÓ deste orçamento. NULL = usa o padrão de toledo_config_orcamento.';
