-- ALINHA O PREÇO COM A CALCULADORA DO KAIQUE
-- (`Calculadora_Precificacao_Telhas.html`, recebida em 18/08/2026)
--
-- Decisão do Rodrigo, 18/08/2026: "precisa ficar idêntico os preços do HTML que
-- o Kaique criou... usar esse HTML para pegar a base, a ideia e o cálculo, para
-- não errar mais nisso. A gente não pode se dar o luxo de errar nisso."
--
-- ⚠️ A LÓGICA DO SISTEMA JÁ ERA IDÊNTICA — conferida linha a linha contra o HTML:
--   · fórmula do custo     custo-insumo.ts:116  ×  derived() do HTML   → igual
--   · composição por tipo  1 ou 2 bobinas + EPS + cola                 → igual
--   · TM100/952 + EPS 28   troca para o trapezoidal 28-T100            → igual
--   · limpeza              só na Simples, só com as DUAS faces pintadas → igual
--   · EPS, cola, 15 tintas já batiam centavo a centavo                 → igual
-- O que divergia era DADO. Esta migration só mexe em dado.
--
-- ROLLBACK (valores de antes):
--   Natural 0,40 6.50/icms 4/frete 0    + alternativa BOB-IMP-040 (7.00, frete 0.30)
--   Natural 0,50 8.10/icms 4/frete 0    + alternativa BOB-IMP-050 (8.00, frete 0.00)
--   Branco 7.65 · Preto 7.80 · Cerâmica 7.85 · Amadeirado 9.45
--   markup com papel 89 / 117.35 / 145.7  ·  sem papel 40 / 61 / 82  ·  limpeza 0
--   margens por tipo: TERMO 89/117.35/145.7 · TERMOFORRO 99.5/129.425/159.35
--                     SIMPLES 104.75/135.463/166.175 · SEMI TERMO 110/141.5/173

begin;

-- ── 1. Custo das bobinas, exatamente como no HTML ──────────────────────────
-- bruto · icms · ipi · pis/cofins · frete · peso por metro
update public.toledo_cores set custo_bruto=8.10, icms_pct=18, ipi_pct=3.25, pis_cofins_pct=9.25, frete=0.00, peso_kg_por_metro=3.65 where nome='Natural 0,40';
update public.toledo_cores set custo_bruto=7.10, icms_pct=4,  ipi_pct=3.25, pis_cofins_pct=9.25, frete=0.30, peso_kg_por_metro=4.50 where nome='Natural 0,50';
update public.toledo_cores set custo_bruto=8.50, icms_pct=4,  ipi_pct=0.00, pis_cofins_pct=9.25, frete=0.00, peso_kg_por_metro=5.20 where nome='Natural 0,65';
update public.toledo_cores set custo_bruto=7.50, icms_pct=4,  ipi_pct=3.25, pis_cofins_pct=9.25, frete=0.33, peso_kg_por_metro=3.65 where nome='Branco';
update public.toledo_cores set custo_bruto=7.99, icms_pct=4,  ipi_pct=3.25, pis_cofins_pct=9.25, frete=0.33, peso_kg_por_metro=3.65 where nome='Preto';
update public.toledo_cores set custo_bruto=7.99, icms_pct=4,  ipi_pct=3.25, pis_cofins_pct=9.25, frete=0.33, peso_kg_por_metro=3.65 where nome='Cerâmica';
update public.toledo_cores set custo_bruto=9.95, icms_pct=4,  ipi_pct=3.25, pis_cofins_pct=9.25, frete=0.33, peso_kg_por_metro=3.65 where nome='Amadeirado';
update public.toledo_cores set custo_bruto=8.52, icms_pct=4,  ipi_pct=3.25, pis_cofins_pct=9.25, frete=0.33, peso_kg_por_metro=3.65 where nome='Grafite';

-- ── 2. A BOBINA ALTERNATIVA SEM NOTA DEIXA DE EXISTIR ──────────────────────
--
-- 🔴 Isto é o que mais mexe no preço sem nota, e é a diferença conceitual entre
-- as duas fontes. A migration 057 tinha ensinado o sistema a trocar de bobina na
-- tabela sem nota (Natural 0,40 comprava a BOB-IMP-040 a 7,00 + frete 0,30).
--
-- No HTML do Kaique NÃO EXISTE segunda bobina. As duas modalidades saem da MESMA
-- compra; o que muda é só o que se faz com o imposto:
--     modalidade A (faturado)     custo LÍQUIDO — abate ICMS e PIS/COFINS
--     modalidade B (não faturado) custo BRUTO   — não abate nada
--
-- Enquanto a alternativa existir, a Natural 0,40 sem nota custa R$ 27,48/m
-- (bobina de 7,00) em vez dos R$ 30,53/m do HTML — R$ 3,05 por metro de
-- diferença que não vem de regra nenhuma, vem de uma bobina que só o sistema
-- conhece.
update public.toledo_cores
   set codigo_bobina_sem_nf=null, custo_bruto_sem_nf=null, icms_pct_sem_nf=null,
       ipi_pct_sem_nf=null, pis_cofins_pct_sem_nf=null, frete_sem_nf=null
 where codigo_bobina_sem_nf is not null;

-- ── 3. O markup: UM SÓ, para todas as telhas ───────────────────────────────
--
-- ⚠️ A tabela POR TIPO tinha vindo da planilha Excel, que usa multiplicador
-- diferente em cada telha (1,89 / 1,995 / 2,0475 / 2,10). O HTML do Kaique é
-- mais novo e tem UMA tabela só:
--     modalidade A (com nota)  ≥100m 50%  ·  ≥50m 60%  ·  <50m 70%
--     modalidade B (sem nota)  ≥100m 25%  ·  ≥50m 32%  ·  <50m 40%
-- É a resposta à pergunta do Rodrigo ("antes era um só, por que virou quatro?"):
-- volta a ser um só, porque é o que a fonte nova manda.
update public.toledo_precificacao_config
   set markup_com_papel_acima_100=50, markup_com_papel_acima_50=60, markup_com_papel_abaixo_50=70,
       markup_sem_papel_acima_100=25, markup_sem_papel_acima_50=32, markup_sem_papel_abaixo_50=40,
       adicional_limpeza=12.00
 where id=1;

-- As linhas por tipo recebem os MESMOS números. Ficam na tabela para o dia em
-- que o Kaique quiser markup diferente por telha — hoje ele não quer, e linha
-- com valor divergente aqui passaria por cima da config acima sem avisar.
update public.toledo_margens_tipo
   set markup_com_papel_acima_100=50, markup_com_papel_acima_50=60, markup_com_papel_abaixo_50=70,
       markup_sem_papel_acima_100=25, markup_sem_papel_acima_50=32, markup_sem_papel_abaixo_50=40;

commit;
