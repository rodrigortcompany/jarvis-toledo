-- 023 — Cores e matriz de preço (planilha "Precificação 2026" do Kaique)
--
-- ORIGEM: docs/PRECIFICACAO_KAIQUE.md + docs/dados/precificacao_*.csv
--
-- MODELO DE PREÇO (decisão do Rodrigo, 27/07/2026):
--   "Não coloca sem NF escrito claramente. Coloca apenas o VALOR CHEIO, e depois o
--    máximo que as medidas conseguem abaixar o valor. Não consegue colocar MENOS
--    que aquilo."
--
--   preco_cheio_base = o preço de tabela (era a coluna "com NF" da planilha)
--   preco_piso_base  = o mínimo que a vendedora pode chegar (era a coluna "sem NF")
--
--   ⚠️ A origem "sem NF" NÃO aparece em nenhum rótulo de tela. Para o usuário são
--   só "Valor" e "Mínimo". O nome das colunas aqui já reflete isso de propósito —
--   quem ler o banco daqui a um ano não deve reconstruir a origem.
--
-- FAIXA DE METRAGEM (verificado nas 437 linhas, sem exceção):
--   acima de 100 m² → preço base          (fator 1,00)
--   acima de  50 m² → base × 1,15
--   abaixo de 50 m² → base × 1,30
--   O fator é regra de domínio (src/domain/precificacao.ts), não coluna.

-- ── Cores ────────────────────────────────────────────────────────────────
create table if not exists public.toledo_cores (
  id             uuid primary key default gen_random_uuid(),
  nome           text not null unique,
  -- PP = pré-pintada (bobina colorida de fábrica) · NATURAL = galvalume sem pintura
  tipo           text not null check (tipo in ('PP','NATURAL')),
  codigo_bobina  text,
  -- Espessura da BOBINA daquela cor. É o que cria a regra do 0,50:
  -- toda bobina PP é 0,43 mm; 0,50 só existe em galvalume natural.
  espessura_mm   numeric(4,2),
  ordem          int not null default 0,
  ativo          boolean not null default true,
  criado_em      timestamptz not null default now()
);

comment on table public.toledo_cores is
  'Cores disponíveis por face. Alimenta a cascata do orçamento e a regra do 0,50mm.';

-- ── Matriz de preço ──────────────────────────────────────────────────────
create table if not exists public.toledo_precos_matriz (
  id                 uuid primary key default gen_random_uuid(),
  tipo               text not null,          -- TELHA SIMPLES, TELHA TERMO, ...
  maquina            text not null,          -- TM25/1020, TM40/980, ... (já aparado)
  espessura_mm       int,                    -- EPS 30/50; null em TELHA SIMPLES
  cor_interna        text,
  cor_externa        text,
  produto_label      text not null,          -- descrição da planilha, p/ conferência
  custo_sem_imposto  numeric(12,4),
  custo_bruto        numeric(12,4),
  mult_cheio         numeric(6,3),
  mult_piso          numeric(6,3),
  preco_cheio_base   numeric(12,2) not null, -- preço de tabela (faixa +100 m²)
  preco_piso_base    numeric(12,2) not null, -- mínimo que a venda pode chegar
  ativo              boolean not null default true,
  criado_em          timestamptz not null default now()
);

comment on column public.toledo_precos_matriz.preco_cheio_base is
  'Preço de tabela por m² na faixa acima de 100 m². Faixas menores aplicam fator.';
comment on column public.toledo_precos_matriz.preco_piso_base is
  'Piso de negociação por m². A venda NUNCA pode fechar abaixo disto.';

-- Chave de busca do orçamento: nulls precisam casar, por isso coalesce.
create unique index if not exists uq_toledo_precos_matriz_chave
  on public.toledo_precos_matriz (
    tipo, maquina, coalesce(espessura_mm, -1),
    coalesce(cor_interna, ''), coalesce(cor_externa, '')
  );

create index if not exists idx_toledo_precos_matriz_tipo on public.toledo_precos_matriz (tipo, maquina);

alter table public.toledo_cores enable row level security;
alter table public.toledo_precos_matriz enable row level security;
