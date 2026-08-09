-- 050 — A COR SABE QUAL MATERIAL DÁ BAIXA
--
-- 🔴 Achado na auditoria de 08/08/2026: o custo que faz o PREÇO vive em
-- `toledo_cores`; o que dá BAIXA DE ESTOQUE vive em `toledo_materiais`. Os dois
-- descrevem a mesma bobina e não se falam — os nomes nem correspondem:
--
--   Natural 0,40  R$ 8,10/kg   ×   Bobina aço galvalume  R$ 7,06/kg   (14,7%)
--   Natural 0,65  R$ 8,50/kg   ×   Bobina aço galvalume  R$ 7,06/kg   (20,4%)
--   Grafite       R$ 8,52/kg   ×   (não existe)
--
-- Sem essa ponte, o consumo não consegue sair da mesma escolha que fez o preço,
-- e o CMV lança um custo diferente do que gerou a venda. Numa produção de
-- 5.000 m/mês de Natural 0,40 são ~R$ 19 mil/mês de diferença.
--
-- Impacto hoje: R$ 0 — `toledo_movimentacao_estoque` está vazia. É o momento
-- barato de arrumar.

alter table toledo_cores
  add column if not exists material_id uuid references toledo_materiais(id);

comment on column toledo_cores.material_id is
  'Material de estoque desta bobina — a ponte entre o custo que precifica e o que dá baixa. Nulo = a cor vende mas não consome, e o CMV daquela telha fica em branco.';

-- ─── Mapeamento SEM AMBIGUIDADE ─────────────────────────────────────────────
-- Só o que tem UM candidato óbvio. As três Naturais apontam para o mesmo
-- galvalume de propósito: é a mesma bobina física, o que muda é a espessura.

update toledo_cores c set material_id = m.id
  from toledo_materiais m
 where c.tipo = 'NATURAL' and m.nome = 'Bobina aço galvalume' and c.material_id is null;

update toledo_cores c set material_id = m.id
  from toledo_materiais m
 where c.nome = 'Branco' and c.tipo = 'PP' and m.nome = 'Bobina aço pintado branco' and c.material_id is null;

update toledo_cores c set material_id = m.id
  from toledo_materiais m
 where c.nome = 'Preto' and c.tipo = 'PP' and m.nome = 'Bobina aço pintado preto' and c.material_id is null;

update toledo_cores c set material_id = m.id
  from toledo_materiais m
 where c.nome = 'Cerâmica' and c.tipo = 'PP' and m.nome = 'Bobina Cerâmica' and c.material_id is null;

-- ─── FICAM NULOS, E É DE PROPÓSITO ──────────────────────────────────────────
--
-- AMADEIRADO — o estoque tem TRÊS: claro, escuro 3D e rústico. A cor de venda é
--   uma só. Escolher por mim seria decidir qual madeira a Toledo vende, o que é
--   informação que não está no sistema. Já há 3 telhas vendidas nessa cor.
--
-- GRAFITE — não existe material nenhum. Vende, precifica, e não tem o que
--   consumir.
--
-- Constitution Art. IV: não inventar dado. A tela de Insumos passa a listar as
-- cores sem material, para o Kaique resolver em dois cliques.
