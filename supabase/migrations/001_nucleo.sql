-- ============================================================
-- TOLEDO OS — Migration 001: núcleo (Fase 1)
-- Banco COMPARTILHADO (awudvnsmgnhuzdwksnhi) → prefixo toledo_.
-- Migração futura p/ projeto dedicado: tabelas 1:1, drop do prefixo.
-- RLS: ligado em TUDO, SEM policies → anon/authenticated não acessam nada
-- via PostgREST; todo acesso é server-side com service role.
-- ============================================================

create extension if not exists pgcrypto;

-- ── Perfis / RBAC ────────────────────────────────────────────
create table if not exists public.toledo_profiles (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  nome        text not null,
  papel       text not null check (papel in ('admin','vendedor','pcp','producao','logistica','motorista','financeiro')),
  ativo       boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ── Clientes ─────────────────────────────────────────────────
create table if not exists public.toledo_clientes (
  id               uuid primary key default gen_random_uuid(),
  tipo             text not null default 'PF' check (tipo in ('PF','PJ')),
  nome             text not null,
  cpf_cnpj         text,
  telefones        text[] not null default '{}',
  email            text,
  vendedor_dono_id uuid references public.toledo_profiles(user_id),
  created_at       timestamptz not null default now()
);

create table if not exists public.toledo_enderecos (
  id                 uuid primary key default gen_random_uuid(),
  cliente_id         uuid not null references public.toledo_clientes(id) on delete cascade,
  rotulo             text,
  logradouro         text, numero text, bairro text, cidade text, uf text, cep text,
  lat                double precision, lng double precision,
  geocode_status     text not null default 'PENDENTE' check (geocode_status in ('AUTO','MANUAL','PENDENTE')),
  janela_descarga    text,
  condicoes_descarga text,
  created_at         timestamptz not null default now()
);

-- ── Catálogo ─────────────────────────────────────────────────
create table if not exists public.toledo_produtos (
  id                    uuid primary key default gen_random_uuid(),
  nome                  text not null,
  tipo                  text not null check (tipo in ('TRAPEZIO_100','TRAPEZIO_25','TRAPEZIO_40','SANDUICHE','FORRO','OUTRO')),
  largura_util_m        numeric(6,3) not null,
  comprimento_max_m     numeric(6,2) not null,
  peso_extra_fixo_kg_m2 numeric(8,3),
  atributos             jsonb not null default '{}'::jsonb,   -- cores, isolantes, espessuras válidas
  regras_destaque       jsonb not null default '[]'::jsonb,   -- tags coloridas configuráveis (0.3)
  ativo                 boolean not null default true,
  created_at            timestamptz not null default now()
);

create table if not exists public.toledo_tabela_preco (
  id              uuid primary key default gen_random_uuid(),
  produto_id      uuid not null references public.toledo_produtos(id) on delete cascade,
  preco_m2        numeric(10,2) not null,
  vigencia_inicio date not null default current_date,
  vigencia_fim    date
);

-- ── Materiais / Estoque MP ───────────────────────────────────
create table if not exists public.toledo_materiais (
  id                  uuid primary key default gen_random_uuid(),
  nome                text not null,
  categoria           text not null check (categoria in ('BOBINA','ISOLANTE','COLA','FILME','OUTRO')),
  unidade             text not null default 'un',
  peso_kg_por_unidade numeric(10,4),        -- SEM ISSO O PESO DA CARGA NÃO FECHA
  custo_medio         numeric(12,4),
  custo_referencia    numeric(12,4),
  estoque_atual       numeric(14,3) not null default 0,
  min_bobinas         numeric(10,2),
  min_kg              numeric(12,2),
  ativo               boolean not null default true,
  created_at          timestamptz not null default now()
);

create table if not exists public.toledo_movimentacao_estoque (
  id          uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.toledo_materiais(id),
  tipo        text not null check (tipo in ('ENTRADA','CONSUMO','AJUSTE')),
  qtd         numeric(14,3) not null,
  ref         text,
  usuario_id  uuid references public.toledo_profiles(user_id),
  ts          timestamptz not null default now()
);

-- ── Receitas (BOM) ───────────────────────────────────────────
create table if not exists public.toledo_receitas (
  id         uuid primary key default gen_random_uuid(),
  produto_id uuid not null unique references public.toledo_produtos(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.toledo_receita_base_itens (
  id          uuid primary key default gen_random_uuid(),
  receita_id  uuid not null references public.toledo_receitas(id) on delete cascade,
  material_id uuid not null references public.toledo_materiais(id),
  qtd_por_m2  numeric(10,4) not null,
  papel       text check (papel in ('FACE_SUPERIOR','FACE_INFERIOR'))
);

create table if not exists public.toledo_receita_variantes (
  id            uuid primary key default gen_random_uuid(),
  receita_id    uuid not null references public.toledo_receitas(id) on delete cascade,
  nome          text not null,
  tipo_isolante text,
  espessura_mm  numeric(6,1)
);

create table if not exists public.toledo_receita_variante_itens (
  id          uuid primary key default gen_random_uuid(),
  variante_id uuid not null references public.toledo_receita_variantes(id) on delete cascade,
  material_id uuid not null references public.toledo_materiais(id),
  qtd_por_m2  numeric(10,4) not null
);

-- Mapa cor→bobina p/ substituição de pintura (PINTURA SUPERIOR/INFERIOR <cor>)
create table if not exists public.toledo_materiais_pintura (
  id          uuid primary key default gen_random_uuid(),
  cor         text not null,
  face        text not null check (face in ('FACE_SUPERIOR','FACE_INFERIOR')),
  material_id uuid not null references public.toledo_materiais(id),
  unique (cor, face)
);

-- ── Máquinas ─────────────────────────────────────────────────
create table if not exists public.toledo_maquinas (
  id                     uuid primary key default gen_random_uuid(),
  nome                   text not null,
  tipos_produto          text[] not null default '{}',
  largura_bobina_aceita  numeric(6,3),
  capacidade_m2_dia      numeric(10,2),
  ativo                  boolean not null default true
);

-- ── Pedidos ──────────────────────────────────────────────────
create sequence if not exists public.toledo_pedido_numero_seq start 10000;

create table if not exists public.toledo_pedidos (
  id                  uuid primary key default gen_random_uuid(),
  numero              bigint not null unique default nextval('public.toledo_pedido_numero_seq'),
  cliente_id          uuid references public.toledo_clientes(id),
  endereco_entrega_id uuid references public.toledo_enderecos(id),
  cliente_retira      boolean not null default false,
  vendedor_id         uuid references public.toledo_profiles(user_id),
  origem              text not null default 'MANUAL' check (origem in ('CRM','MANUAL','IMPORTADO_PDF')),
  valor_produtos      numeric(12,2) not null default 0,
  valor_frete         numeric(12,2) not null default 0,
  valor_total         numeric(12,2) not null default 0,
  status_pagamento    text not null default 'PENDENTE' check (status_pagamento in ('PENDENTE','PARCIAL','PAGO')),
  prioridade          boolean not null default false,
  criado_em           timestamptz not null default now(),
  vendido_em          timestamptz,
  previsao_producao   date,
  previsao_entrega    date,
  observacoes         text
);

create table if not exists public.toledo_itens_pedido (
  id                    uuid primary key default gen_random_uuid(),
  pedido_id             uuid not null references public.toledo_pedidos(id) on delete cascade,
  produto_id            uuid not null references public.toledo_produtos(id),
  cor                   text,
  isolante_tipo         text,                        -- UM isolante por item (mata o EPS 50/30)
  isolante_espessura_mm numeric(6,1),
  pintura_face          text check (pintura_face in ('SUPERIOR','INFERIOR','ELETROSTATICA')),
  pintura_cor           text,
  com_filme             boolean not null default false,
  complementos          jsonb not null default '[]'::jsonb,
  observacoes           text,
  preco_m2              numeric(10,2),
  desconto_pct          numeric(5,2) not null default 0,
  area_m2               numeric(12,2) not null default 0,   -- calculada (domain)
  peso_kg               numeric(12,2) not null default 0    -- calculada (domain)
);

create table if not exists public.toledo_medidas (
  id                  uuid primary key default gen_random_uuid(),
  item_id             uuid not null references public.toledo_itens_pedido(id) on delete cascade,
  quantidade          int not null check (quantidade > 0),
  comprimento_m       numeric(6,2) not null check (comprimento_m > 0),
  largura_especial_cm numeric(6,1),
  pingadeira          boolean not null default false,      -- POR MEDIDA (PDF original)
  ordem               int not null default 0
);

-- ── Produção (OP) ────────────────────────────────────────────
create table if not exists public.toledo_ordens_producao (
  id                uuid primary key default gen_random_uuid(),
  pedido_id         uuid not null references public.toledo_pedidos(id) on delete cascade,
  maquina_id        uuid references public.toledo_maquinas(id),
  status            text not null default 'PENDENTE' check (status in ('PENDENTE','EM_PRODUCAO','FINALIZADO')),
  entrada_ts        timestamptz,
  finalizado_ts     timestamptz,
  consumo_calculado jsonb,
  consumo_real      jsonb,
  created_at        timestamptz not null default now()
);

create table if not exists public.toledo_op_itens (
  op_id   uuid not null references public.toledo_ordens_producao(id) on delete cascade,
  item_id uuid not null references public.toledo_itens_pedido(id) on delete cascade,
  primary key (op_id, item_id)
);

-- ── Eventos / Auditoria ──────────────────────────────────────
create table if not exists public.toledo_eventos_status (
  id                 uuid primary key default gen_random_uuid(),
  entidade           text not null,
  entidade_id        uuid not null,
  de                 text,
  para               text not null,
  usuario_id         uuid references public.toledo_profiles(user_id),
  motivo             text,
  override_validacao boolean not null default false,
  ts                 timestamptz not null default now()
);

create table if not exists public.toledo_auditoria (
  id          uuid primary key default gen_random_uuid(),
  usuario_id  uuid,
  acao        text not null,
  entidade    text not null,
  entidade_id uuid,
  antes       jsonb,
  depois      jsonb,
  ts          timestamptz not null default now()
);

-- ── Índices ──────────────────────────────────────────────────
create index if not exists idx_toledo_pedidos_status_pag on public.toledo_pedidos (status_pagamento);
create index if not exists idx_toledo_pedidos_criado     on public.toledo_pedidos (criado_em desc);
create index if not exists idx_toledo_op_status          on public.toledo_ordens_producao (status);
create index if not exists idx_toledo_op_pedido          on public.toledo_ordens_producao (pedido_id);
create index if not exists idx_toledo_eventos_entidade   on public.toledo_eventos_status (entidade, entidade_id);
create index if not exists idx_toledo_clientes_telefones on public.toledo_clientes using gin (telefones);
create index if not exists idx_toledo_medidas_item       on public.toledo_medidas (item_id);

-- ── RLS: liga em tudo, SEM policies (service-role only) ──────
do $$
declare t text;
begin
  for t in
    select tablename from pg_tables
    where schemaname = 'public' and tablename like 'toledo\_%' escape '\'
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
