-- 020: Financeiro Onda 1 (FUNDACAO) — fecha o ciclo caixa-a-caixa.
-- Plano de contas, centro de custo, fornecedores, contas a pagar (+ baixas),
-- tesouraria (contas bancarias + movimentos), recebiveis previstos e config.
-- Padrao do repo: RLS LIGADO SEM policies -> acesso so service-role no servidor.
-- Colunas de dinheiro em numeric(14,2) / custo em numeric(12,4).

-- ── Plano de contas gerencial (arvore auto-relacionada) ──────────────────────
create table if not exists toledo_fin_plano_contas (
  id uuid primary key default gen_random_uuid(),
  codigo text,
  nome text not null,
  grupo text not null check (grupo in ('RECEITA','DEDUCAO','CMV','DESP_OPERACIONAL','DESP_FINANCEIRA')),
  parent_id uuid references toledo_fin_plano_contas(id) on delete set null,
  tipo text not null default 'ANALITICA' check (tipo in ('SINTETICA','ANALITICA')),
  ordem int not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);
alter table toledo_fin_plano_contas enable row level security;

-- ── Centro de custo ──────────────────────────────────────────────────────────
create table if not exists toledo_fin_centro_custo (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null check (tipo in ('PRODUCAO','COMERCIAL','ADMINISTRATIVO','LOGISTICA')),
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);
alter table toledo_fin_centro_custo enable row level security;

-- ── Fornecedores (espelho de toledo_clientes no lado credor) ─────────────────
create table if not exists toledo_fin_fornecedores (
  id uuid primary key default gen_random_uuid(),
  razao_social text not null,
  nome_fantasia text,
  cnpj text,
  contato jsonb not null default '{}'::jsonb,
  dados_bancarios jsonb not null default '{}'::jsonb,
  prazo_medio_dias int,
  categoria_compra text,
  observacoes text,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);
alter table toledo_fin_fornecedores enable row level security;

-- ── Contas bancarias / caixa ─────────────────────────────────────────────────
create table if not exists toledo_fin_contas_bancarias (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  banco text,
  tipo text not null default 'CORRENTE' check (tipo in ('CORRENTE','POUPANCA','CAIXA')),
  saldo_inicial numeric(14,2) not null default 0,
  data_saldo_inicial date,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);
alter table toledo_fin_contas_bancarias enable row level security;

-- ── Contas a pagar: titulos + baixas ─────────────────────────────────────────
-- status ABERTO|PARCIAL|PAGO|CANCELADO; VENCIDO e DERIVADO por vencimento (dominio).
create table if not exists toledo_fin_titulos_pagar (
  id uuid primary key default gen_random_uuid(),
  fornecedor_id uuid references toledo_fin_fornecedores(id) on delete set null,
  conta_id uuid references toledo_fin_plano_contas(id) on delete set null,
  centro_custo_id uuid references toledo_fin_centro_custo(id) on delete set null,
  descricao text not null,
  competencia date,
  vencimento date not null,
  valor numeric(14,2) not null check (valor > 0),
  status text not null default 'ABERTO' check (status in ('ABERTO','PARCIAL','PAGO','CANCELADO')),
  origem text not null default 'DESPESA' check (origem in ('NF','BOLETO','DESPESA','COMISSAO','IMPOSTO','OUTRO')),
  material_id uuid references toledo_materiais(id) on delete set null,
  anexo_url text,
  observacoes text,
  criado_por uuid,
  created_at timestamptz not null default now()
);
alter table toledo_fin_titulos_pagar enable row level security;
create index if not exists idx_fin_titulos_pagar_venc on toledo_fin_titulos_pagar(vencimento);
create index if not exists idx_fin_titulos_pagar_status on toledo_fin_titulos_pagar(status);
create index if not exists idx_fin_titulos_pagar_forn on toledo_fin_titulos_pagar(fornecedor_id);

create table if not exists toledo_fin_pagamentos (
  id uuid primary key default gen_random_uuid(),
  titulo_id uuid not null references toledo_fin_titulos_pagar(id) on delete cascade,
  valor numeric(14,2) not null check (valor > 0),
  data date not null,
  conta_bancaria_id uuid references toledo_fin_contas_bancarias(id) on delete set null,
  forma text check (forma in ('PIX','BOLETO','TRANSFERENCIA','DINHEIRO','CHEQUE')),
  observacoes text,
  usuario_id uuid,
  created_at timestamptz not null default now()
);
alter table toledo_fin_pagamentos enable row level security;
create index if not exists idx_fin_pagamentos_titulo on toledo_fin_pagamentos(titulo_id);

-- ── Tesouraria: razao de movimentos de caixa (destino das baixas AP/AR) ──────
create table if not exists toledo_fin_movimentos_caixa (
  id uuid primary key default gen_random_uuid(),
  conta_bancaria_id uuid not null references toledo_fin_contas_bancarias(id) on delete cascade,
  tipo text not null check (tipo in ('ENTRADA','SAIDA')),
  valor numeric(14,2) not null check (valor > 0),
  data date not null,
  origem_tipo text not null default 'AJUSTE' check (origem_tipo in ('AR','AP','AJUSTE','TRANSFERENCIA')),
  origem_id uuid,
  descricao text,
  usuario_id uuid,
  created_at timestamptz not null default now()
);
alter table toledo_fin_movimentos_caixa enable row level security;
create index if not exists idx_fin_movimentos_conta on toledo_fin_movimentos_caixa(conta_bancaria_id);
create index if not exists idx_fin_movimentos_data on toledo_fin_movimentos_caixa(data);

-- ── Recebiveis previstos (parcelas com vencimento; baixa fica no ledger de venda) ─
create table if not exists toledo_fin_recebiveis (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references toledo_pedidos(id) on delete cascade,
  parcela int not null default 1,
  vencimento_previsto date not null,
  valor_previsto numeric(14,2) not null check (valor_previsto > 0),
  status text not null default 'A_VENCER' check (status in ('A_VENCER','PARCIAL','LIQUIDADO','CANCELADO')),
  created_at timestamptz not null default now()
);
alter table toledo_fin_recebiveis enable row level security;
create index if not exists idx_fin_recebiveis_pedido on toledo_fin_recebiveis(pedido_id);
create index if not exists idx_fin_recebiveis_venc on toledo_fin_recebiveis(vencimento_previsto);

-- ── Config do financeiro (limiares do semaforo, status do plano de contas) ───
create table if not exists toledo_fin_config (
  chave text primary key,
  valor jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);
alter table toledo_fin_config enable row level security;

-- ── CMV: snapshot de custo unitario na baixa de consumo (evita drift do custo medio) ─
alter table toledo_movimentacao_estoque
  add column if not exists custo_unit_snapshot numeric(12,4);
