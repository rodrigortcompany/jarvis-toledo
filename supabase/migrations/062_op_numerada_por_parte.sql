-- A OP GANHA NÚMERO DE PARTE DENTRO DO PEDIDO: 10076/1, 10076/2.
--
-- Rodrigo, 19/08/2026: "quando o pedido tem mais de um modelo de telha ele cai
-- em várias produções. Seria interessante colocar barra 1 e barra 2 pra não
-- confundir, e também não liberar meio pedido. E que no romaneio apareça, para
-- ter uma segunda conferência — evitar que o pessoal carregue apenas um dos
-- pedidos. Acontece muito isso hoje."
--
-- O problema é de PÁTIO, não de tela: o pedido 10076 tem Telha Simples e Telha
-- Termo, virou duas OPs, e as duas apareciam como "Pedido 10076". Quem carrega
-- via o número que procurava, conferia e fechava o caminhão — metade da obra
-- ficava para trás, e a segunda viagem saía do bolso da fábrica.
--
-- `parte` é a ordem dentro do pedido; `partes_total` é quantas nasceram junto.
-- Guardar as DUAS é de propósito: o total permite dizer "1 de 2" no chão de
-- fábrica e no romaneio sem uma segunda consulta, e continua verdadeiro mesmo
-- que uma OP seja cancelada depois — o pedido continua tendo tido duas partes.
--
-- ROLLBACK: as colunas são aditivas e nulas em OP antiga; o rótulo cai no número
-- puro (`rotuloParte` em src/domain/parte-do-pedido.ts). Basta dropar as duas.

alter table public.toledo_ordens_producao
  add column if not exists parte smallint,
  add column if not exists partes_total smallint;

comment on column public.toledo_ordens_producao.parte is
  'Ordem desta OP dentro do pedido (1, 2, 3...). Forma o rótulo 10076/1.';
comment on column public.toledo_ordens_producao.partes_total is
  'Quantas OPs o pedido gerou. Serve para "parte 1 de 2" na folha e no romaneio.';

-- Backfill: ordena por criação, que é a ordem em que a geração as inseriu.
with numeradas as (
  select id,
         row_number() over (partition by pedido_id order by created_at, id) as n,
         count(*)    over (partition by pedido_id)                          as total
    from public.toledo_ordens_producao
)
update public.toledo_ordens_producao o
   set parte = n.n, partes_total = n.total
  from numeradas n
 where n.id = o.id
   and o.parte is null;

-- Duas OPs do mesmo pedido não podem disputar o mesmo número: é justamente a
-- confusão que a numeração existe para acabar.
create unique index if not exists toledo_op_parte_unica
  on public.toledo_ordens_producao (pedido_id, parte)
  where parte is not null;
