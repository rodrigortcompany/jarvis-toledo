-- 049 — O ITEM DO PEDIDO GUARDA O PERFIL VENDIDO
--
-- 🔴 Encontrado no passo a passo de ponta a ponta (08/08/2026).
--
-- A vendedora escolhe o perfil no orçamento (TM40/980, TM100/952…), mas
-- `toledo_itens_pedido` não tinha onde guardar isso. Ao virar pedido, a
-- informação sumia — e a ordem de produção passava a escolher a perfiladeira
-- pelo TIPO do produto do cadastro. Como "Telha Termo" está cadastrada como
-- TRAPEZIO_25, TODA telha termo ia para o TM25/1020, mesmo vendida em TM40/980.
--
-- A fábrica rodaria o perfil errado e o cliente receberia uma telha que não é a
-- do orçamento. Nenhum alerta em lugar nenhum: os dois lados estavam coerentes
-- sozinhos.
--
-- Os 4 produtos ativos têm `matriz_maquina` NULO, então o perfil só existe no
-- item — é por isso que ele precisa viajar junto.

alter table toledo_itens_pedido
  add column if not exists maquina text;

comment on column toledo_itens_pedido.maquina is
  'Perfil vendido (TM40/980…), copiado do item do negócio. Manda na escolha da perfiladeira da OP; nulo cai no tipo do produto (item livre e pedido antigo).';

-- Preenche o que dá dos pedidos já existentes, casando pelo negócio de origem.
-- Item sem correspondência fica nulo e segue pelo comportamento antigo.
update toledo_itens_pedido i
   set maquina = np.maquina
  from toledo_negocios n
  join toledo_negocio_produtos np on np.negocio_id = n.id
 where i.pedido_id = n.pedido_id
   and i.produto_id = np.produto_id
   and i.maquina is null
   and np.maquina is not null;
