-- 047 — PRECIFICAÇÃO POR INSUMO
--
-- PEDIDO (Rodrigo, 07/08/2026): "vamos mudar o JEITO que vamos atualizar os
-- CUSTOS dos produtos da Toledo (…) o Kaique consiga atualizar apenas o custo
-- dos insumos, e o orçamento será mais fácil. Esqueça a planilha."
--
-- Até aqui o preço vinha de `toledo_precos_matriz` — 455 linhas geradas UMA vez
-- a partir da planilha, cada uma com o custo e o multiplicador congelados.
-- Mexer no preço exigia regerar a matriz inteira. Daqui pra frente o preço nasce
-- do custo do insumo mais a margem, e são dois cadastros.
--
-- ─── POR QUE NÃO TEM TABELA NOVA DE INSUMO ──────────────────────────────────
--
-- A calculadora do Kaique tem quatro grupos: BOBINAS, COLA, EPS e EPS FORRO.
-- Os dois primeiros já existem aqui, e criar um cadastro paralelo significaria
-- duas verdades para o custo da mesma bobina — que é como o custo de um insumo
-- passa a divergir sem ninguém notar. Então:
--
--   BOBINAS          → toledo_cores   (já tem nome, NATURAL/PP e peso por metro
--                                      batendo com a calculadora: 3,65 / 4,50 / 5,20)
--   COLA + ISOLANTES → toledo_materiais (já tem categoria e serve o estoque)
--   PINTURA          → toledo_cores tipo=ELETROSTATICA — já estava completo,
--                      com os 15 valores certos. Esta migration não toca nele.
--
-- O que faltava nos dois era só a estrutura FISCAL: sem ICMS/IPI/PIS/frete não
-- dá para separar custo com crédito de custo sem crédito — e é essa separação
-- que sustenta o par "com papel × sem papel".

-- ───────────────────────────────────────────────────────────────────────────
-- 1. BOBINAS — estrutura fiscal em toledo_cores
-- ───────────────────────────────────────────────────────────────────────────

alter table toledo_cores
  add column if not exists custo_bruto     numeric(12,4),
  add column if not exists icms_pct        numeric(6,3) not null default 0,
  add column if not exists ipi_pct         numeric(6,3) not null default 0,
  add column if not exists pis_cofins_pct  numeric(6,3) not null default 0,
  add column if not exists frete           numeric(12,4) not null default 0;

comment on column toledo_cores.custo_bruto is
  'Preço de compra do quilo, como está na nota. Só bobina (NATURAL/PP); nas cores de ELETROSTATICA o valor de venda fica em preco_adicional_m2.';
comment on column toledo_cores.frete is
  'Frete por quilo, já rateado. Entra no custo com e sem crédito.';

-- ───────────────────────────────────────────────────────────────────────────
-- 2. COLA E ISOLANTES — estrutura fiscal em toledo_materiais
-- ───────────────────────────────────────────────────────────────────────────

alter table toledo_materiais
  add column if not exists icms_pct        numeric(6,3) not null default 0,
  add column if not exists ipi_pct         numeric(6,3) not null default 0,
  add column if not exists pis_cofins_pct  numeric(6,3) not null default 0,
  add column if not exists frete           numeric(12,4) not null default 0,
  add column if not exists peso_kg_por_metro numeric(12,4),
  add column if not exists grupo_preco     text,
  add column if not exists chave_preco     text,
  add column if not exists rotulo_preco    text;

-- `usa_no_preco` é o que separa os dois papéis desta tabela: quem participa da
-- precificação e quem está aqui só para estoque. As 7 bobinas de toledo_materiais
-- ficam de fora — o custo de bobina que precifica vive em toledo_cores, e ter os
-- dois valendo ao mesmo tempo seria o split-brain que esta migration evita.
alter table toledo_materiais
  add column if not exists usa_no_preco boolean not null default false;

comment on column toledo_materiais.grupo_preco is
  'COLA | ISOLANTE | ISOLANTE_FORRO. Nulo = material não entra na precificação.';
comment on column toledo_materiais.chave_preco is
  'Como o item é escolhido no orçamento: espessura ("28", "48") ou "28T100" para o EPS trapezoidal do TM100/952.';
comment on column toledo_materiais.rotulo_preco is
  'Nome que aparece para a vendedora. Existe porque o estoque chama de "Trapézio de 30" o que a calculadora chama de "28 mm".';
comment on column toledo_materiais.peso_kg_por_metro is
  'Quantos kg entram em UM metro de telha. Só para insumo comprado por quilo (cola). EPS é por peça e não usa.';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'toledo_materiais_grupo_preco_ck') then
    alter table toledo_materiais add constraint toledo_materiais_grupo_preco_ck
      check (grupo_preco is null or grupo_preco in ('COLA','ISOLANTE','ISOLANTE_FORRO'));
  end if;
end $$;

-- Um insumo por (grupo, chave): se existirem dois EPS de 28 mm, o orçamento
-- escolheria um deles sem critério e o preço mudaria conforme a ordem da query.
create unique index if not exists toledo_materiais_grupo_chave_uidx
  on toledo_materiais (grupo_preco, chave_preco)
  where usa_no_preco and grupo_preco is not null and chave_preco is not null;

-- ───────────────────────────────────────────────────────────────────────────
-- 3. MARGENS E ORIGEM DO PREÇO
-- ───────────────────────────────────────────────────────────────────────────

create table if not exists toledo_precificacao_config (
  id int primary key default 1 check (id = 1),

  -- Markup em % sobre o custo LÍQUIDO (com crédito de imposto).
  markup_com_papel_acima_100 numeric(6,3) not null default 50,
  markup_com_papel_acima_50  numeric(6,3) not null default 60,
  markup_com_papel_abaixo_50 numeric(6,3) not null default 70,

  -- Markup em % sobre o custo BRUTO (sem crédito).
  markup_sem_papel_acima_100 numeric(6,3) not null default 25,
  markup_sem_papel_acima_50  numeric(6,3) not null default 32,
  markup_sem_papel_abaixo_50 numeric(6,3) not null default 40,

  -- R$/m cobrados quando uma Telha Simples é pintada nos dois lados: a chapa
  -- precisa ser desengraxada e virada entre as demãos.
  adicional_limpeza numeric(12,4) not null default 12,

  -- ⚠️ MATRIZ = as 455 linhas da planilha, que é o que está no ar hoje.
  --    INSUMOS = calculado na hora.
  --
  -- Nasce em MATRIZ DE PROPÓSITO. As margens acima são as que o Kaique deixou na
  -- calculadora, e com elas o preço de tabela da telha termo cai de R$ 142,82
  -- para R$ 108,09 — 24% a menos — enquanto o espaço de negociação da vendedora
  -- encolhe de ~22% para ~3%. Pode ser exatamente o que ele quer, mas trocar o
  -- preço de um catálogo inteiro é decisão dele, tomada olhando o número, e não
  -- efeito colateral de um deploy. A tela de Margens mostra a comparação e vira
  -- a chave em um clique.
  origem_preco text not null default 'MATRIZ' check (origem_preco in ('MATRIZ','INSUMOS')),

  atualizado_em timestamptz not null default now(),
  atualizado_por uuid
);

insert into toledo_precificacao_config (id) values (1) on conflict (id) do nothing;

-- ───────────────────────────────────────────────────────────────────────────
-- 4. SEED — os valores da calculadora do Kaique (07/08/2026)
-- ───────────────────────────────────────────────────────────────────────────
--
-- Conferência: com estes números a fórmula reproduz o custo já gravado em
-- toledo_precos_matriz na QUARTA casa decimal para Branco (25,9433 / 29,4692),
-- Preto (27,5596 / 31,3158), Cerâmica, Grafite (29,3078 / 33,3132) e Amadeirado
-- (34,0246 / 38,7023). Ver src/domain/custo-insumo.test.ts.

update toledo_cores set custo_bruto = 8.10, icms_pct = 18, ipi_pct = 3.25, pis_cofins_pct = 9.25, frete = 0.00
  where nome = 'Natural 0,40' and tipo = 'NATURAL';
update toledo_cores set custo_bruto = 7.10, icms_pct = 4,  ipi_pct = 3.25, pis_cofins_pct = 9.25, frete = 0.30
  where nome = 'Natural 0,50' and tipo = 'NATURAL';
-- Natural 0,65 é a única bobina sem IPI. Está assim na calculadora; não é falta de dado.
update toledo_cores set custo_bruto = 8.50, icms_pct = 4,  ipi_pct = 0.00, pis_cofins_pct = 9.25, frete = 0.00
  where nome = 'Natural 0,65' and tipo = 'NATURAL';

update toledo_cores set custo_bruto = 7.50, icms_pct = 4, ipi_pct = 3.25, pis_cofins_pct = 9.25, frete = 0.33
  where nome = 'Branco' and tipo = 'PP';
update toledo_cores set custo_bruto = 7.99, icms_pct = 4, ipi_pct = 3.25, pis_cofins_pct = 9.25, frete = 0.33
  where nome = 'Preto' and tipo = 'PP';
update toledo_cores set custo_bruto = 7.99, icms_pct = 4, ipi_pct = 3.25, pis_cofins_pct = 9.25, frete = 0.33
  where nome = 'Cerâmica' and tipo = 'PP';
update toledo_cores set custo_bruto = 9.95, icms_pct = 4, ipi_pct = 3.25, pis_cofins_pct = 9.25, frete = 0.33
  where nome = 'Amadeirado' and tipo = 'PP';
update toledo_cores set custo_bruto = 8.52, icms_pct = 4, ipi_pct = 3.25, pis_cofins_pct = 9.25, frete = 0.33
  where nome = 'Grafite' and tipo = 'PP';

-- Cola. O nome de fábrica ("Cola PU") fica como está — receitas e estoque
-- apontam para ele, e renomear cadastro que a produção conhece por outro nome é
-- confusão de graça. O rótulo do orçamento vem de rotulo_preco.
update toledo_materiais set
  usa_no_preco = true, grupo_preco = 'COLA', chave_preco = 'flexx', rotulo_preco = 'Cola Flexx',
  custo_referencia = 23.30, icms_pct = 12, ipi_pct = 3.25, pis_cofins_pct = 9.25, frete = 0,
  peso_kg_por_metro = 0.15
  where nome = 'Cola PU';

-- EPS comum (telha termo e semitermo). "Trapézio" no estoque = o EPS padrão.
update toledo_materiais set
  usa_no_preco = true, grupo_preco = 'ISOLANTE', chave_preco = '28', rotulo_preco = '28 mm',
  custo_referencia = 8.73, icms_pct = 18, ipi_pct = 3.25, pis_cofins_pct = 9.25, frete = 0
  where nome = 'EPS (isopor) Trapézio de 30';
update toledo_materiais set
  usa_no_preco = true, grupo_preco = 'ISOLANTE', chave_preco = '48', rotulo_preco = '48 mm',
  custo_referencia = 14.40, icms_pct = 18, ipi_pct = 3.25, pis_cofins_pct = 9.25, frete = 0
  where nome = 'EPS (isopor) Trapézio de 50';

-- EPS Forro (telha termoforro). "Bandeja" no estoque = o forro acabado.
update toledo_materiais set
  usa_no_preco = true, grupo_preco = 'ISOLANTE_FORRO', chave_preco = '28', rotulo_preco = '28 mm',
  custo_referencia = 15.90, icms_pct = 18, ipi_pct = 3.25, pis_cofins_pct = 9.25, frete = 0
  where nome = 'EPS (isopor) Bandeja de 30';
update toledo_materiais set
  usa_no_preco = true, grupo_preco = 'ISOLANTE_FORRO', chave_preco = '48', rotulo_preco = '48 mm',
  custo_referencia = 22.71, icms_pct = 18, ipi_pct = 3.25, pis_cofins_pct = 9.25, frete = 0
  where nome = 'EPS (isopor) Bandeja de 50';

-- ⚠️ EPS trapezoidal do TM100/952 — insumo NOVO, não existia no estoque.
-- O perfil trapezoidal do TM100 leva uma bandeja diferente, R$ 2,48 mais cara
-- por peça. Sem esta linha, toda telha termo de TM100 sairia subfaturada.
insert into toledo_materiais (nome, categoria, unidade, peso_kg_por_unidade, custo_referencia, ativo,
                              usa_no_preco, grupo_preco, chave_preco, rotulo_preco,
                              icms_pct, ipi_pct, pis_cofins_pct, frete)
select 'EPS (isopor) Trapézio de 30 — TM100', 'ISOLANTE', 'un', 0.40, 11.21, true,
       true, 'ISOLANTE', '28T100', '28 mm (trapezoidal TM100)',
       18, 3.25, 9.25, 0
where not exists (select 1 from toledo_materiais where nome = 'EPS (isopor) Trapézio de 30 — TM100');

-- ⚠️ FICAM DE FORA DA PRECIFICAÇÃO, e cada um por um motivo:
--   · as 7 bobinas de toledo_materiais → o custo que precifica está em toledo_cores;
--   · Filme plástico                   → embalagem, não compõe a telha;
--   · PIR Trapézio de 30               → a calculadora do Kaique não trouxe o PIR.
--     Sem ICMS/IPI/PIS/frete não dá para calcular, e chutar imposto para fechar
--     conta é inventar dado (Constitution Art. IV). Enquanto isso, TELHA TERMOPIR
--     continua saindo pela matriz antiga — as 84 linhas seguem lá, intactas.
update toledo_materiais set usa_no_preco = false
  where categoria = 'BOBINA' or nome in ('Filme plástico', 'PIR Trapézio de 30');
