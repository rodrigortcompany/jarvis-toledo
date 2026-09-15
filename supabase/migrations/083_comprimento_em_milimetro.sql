-- 083 — Comprimento da telha com precisão de MILÍMETRO.
--
-- Rodrigo, 15/09/2026: "TODAS AS MEDIDAS DA PRODUÇÃO DEVEM VIR EM MM — deixar
-- todas as medidas para milímetros do orçamento e pedido também". A vendedora
-- passa a digitar em mm (4.855), e `numeric(6,2)` guardava só o centímetro:
-- 4,855 m virava 4,86 m, e a folha de produção imprimia 4.860 mm — uma medida
-- que ninguém digitou.
--
-- A UNIDADE CONTINUA METRO (preço, área, peso e carga fazem conta em metro); só
-- ganha a terceira casa. O negócio (`toledo_negocio_produtos.medidas`) é jsonb e
-- já guarda qualquer precisão.
--
-- ✅ SEGURO: alargar numeric não perde valor (as 7 medidas de hoje têm 2 casas) e
-- nenhuma view depende da coluna (conferido em pg_depend antes).
--
-- ROLLBACK (só se nenhuma medida tiver a 3ª casa):
--   alter table public.toledo_medidas alter column comprimento_m type numeric(6,2);

alter table public.toledo_medidas alter column comprimento_m type numeric(7,3);
