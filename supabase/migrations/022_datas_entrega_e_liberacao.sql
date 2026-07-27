-- 022 — Datas de entrega (comercial × PCP) + liberação financeira
--
-- ORIGEM: mapa mental + apresentação da Toledo (24–27/07/2026).
--   · 1.4 / 5.8 "Adicionar um campo: DATA MÁXIMA DE ENTREGA" (aparece em DOIS ramos:
--     Pedidos e PCP — é o mesmo campo, que o comercial preenche e o PCP enxerga)
--   · 5.4 "Quando passar de Pendente para Em Produção: quem é do PCP tem que colocar
--     QUAL DATA PREVISTA DE ENTREGA, E QUAL CAMINHÃO VAI CARREGAR"
--   · 1.2 "Após chegar em VENDIDO, ir para Financeiro e aguardar LIBERAÇÃO"
--
-- MODELO DE DATAS (decisão registrada — Kaique na call):
--   data_maxima_entrega  = PROMESSA do comercial. "Você não pode passar do dia 15."
--   data_prevista_pcp    = REALIDADE do PCP, lançada ao mandar para produção.
--                          É esta que vira mensagem ao cliente ("entrega dia 27") —
--                          Kaique: "não pode ser previsto, tem que ser a data real".
--   previsao_entrega     = coluna LEGADA, mantida intacta. Segue sendo escrita junto
--                          com a data máxima para não quebrar recebíveis/PDF/romaneio
--                          que já leem dela.

alter table public.toledo_pedidos
  add column if not exists data_maxima_entrega date,
  add column if not exists data_prevista_pcp   date,
  add column if not exists veiculo_previsto_id uuid references public.toledo_veiculos(id),
  add column if not exists retirada_cliente    boolean not null default false,
  add column if not exists liberado_em         timestamptz,
  add column if not exists liberado_por        uuid;

comment on column public.toledo_pedidos.data_maxima_entrega is
  'Teto prometido pelo comercial na venda. O PCP não pode estourar sem alertar.';
comment on column public.toledo_pedidos.data_prevista_pcp is
  'Data real lançada pelo PCP ao mandar para produção. Alimenta o aviso ao cliente.';
comment on column public.toledo_pedidos.veiculo_previsto_id is
  'Caminhão escolhido pelo PCP na transição PENDENTE→EM PRODUÇÃO. Null quando retirada_cliente.';
comment on column public.toledo_pedidos.retirada_cliente is
  'Cliente retira na fábrica — dispensa caminhão (mapa mental 5.5).';
comment on column public.toledo_pedidos.liberado_em is
  'Liberação do financeiro. Enquanto NULL, o pedido não entra na fila do PCP.';

-- BACKFILL DE SEGURANÇA — o gate de liberação passa a valer só para pedidos NOVOS.
-- Sem isto, todo pedido já pago e ainda não produzido travaria no primeiro deploy.
update public.toledo_pedidos
   set liberado_em = coalesce(producao_gerada_em, criado_em)
 where liberado_em is null
   and (producao_gerada_em is not null or status_pagamento = 'PAGO');

create index if not exists idx_toledo_pedidos_liberado
  on public.toledo_pedidos (liberado_em)
  where liberado_em is null;

create index if not exists idx_toledo_pedidos_prevista_pcp
  on public.toledo_pedidos (data_prevista_pcp);
