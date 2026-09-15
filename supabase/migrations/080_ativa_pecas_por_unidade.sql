-- 080 — ATIVA os parafusos e a Cumieira criados na 078.
--
-- Separada de propósito: rodar só DEPOIS do deploy do código que vende por peça.
-- Ativos antes disso, eles apareceriam no orçamento como telha em metro.
update toledo_produtos set ativo = true
where unidade_venda = 'UN' and (tipo in ('PARAFUSO', 'CUMIEIRA')) and ativo = false;
