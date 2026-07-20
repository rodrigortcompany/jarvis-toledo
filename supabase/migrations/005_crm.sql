-- ============================================================
-- TOLEDO OS — Migration 005: CRM Comercial (Fase 2, PLANO Parte 2)
-- Funil por vendedora, atividades/tarefas, e a ponte VENDIDO → PEDIDO → PCP.
-- Vendedoras = toledo_profiles (papel='vendedor'). Cliente já tem vendedor_dono_id
-- (carteira). RLS ligado sem policies (acesso só service role, padrão da casa).
-- ============================================================

-- ── NEGÓCIO (deal do funil) ──────────────────────────────────
create table if not exists public.toledo_negocios (
  id                uuid primary key default gen_random_uuid(),
  cliente_id        uuid references public.toledo_clientes(id) on delete set null,
  -- lead avulso (antes de virar cliente): nome/telefone soltos
  contato_nome      text,
  contato_telefone  text,
  vendedor_id       uuid references public.toledo_profiles(user_id),
  etapa             text not null default 'LEAD'
                      check (etapa in ('LEAD','ATENDIMENTO','ORCAMENTO','NEGOCIACAO','VENDIDO','PERDIDO')),
  -- dois funis (PLANO 2.1): lead novo x cliente de recorrência
  tipo_funil        text not null default 'NOVO' check (tipo_funil in ('NOVO','RECORRENCIA')),
  origem            text,
  cidade            text,
  -- valor só aparece após 1º orçamento (PLANO 2.1) — preenchido na conversão/orçamento
  valor_estimado    numeric(12,2),
  -- obrigatório ao mover para PERDIDO (validado no domínio)
  motivo_perda      text check (motivo_perda in ('PRECO','PRAZO','CONCORRENTE','SUMIU','OUTRO')),
  motivo_perda_obs  text,
  -- ponte comercial → produção: setado quando VENDIDO vira pedido
  pedido_id         uuid references public.toledo_pedidos(id) on delete set null,
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now(),  -- = ts_ultima_atividade
  ganho_em          timestamptz,
  perdido_em        timestamptz
);

-- ── ATIVIDADE / TAREFA (nota, ligação, tarefa com prazo) ─────
create table if not exists public.toledo_atividades_crm (
  id           uuid primary key default gen_random_uuid(),
  negocio_id   uuid not null references public.toledo_negocios(id) on delete cascade,
  tipo         text not null default 'NOTA'
                 check (tipo in ('NOTA','LIGACAO','TAREFA','ORCAMENTO_ENVIADO','WHATSAPP','VISITA','OUTRO')),
  texto        text,
  -- TAREFA: prazo + conclusão (alimenta a fila "PARA HOJE" por vendedora)
  data_tarefa  date,
  concluida    boolean not null default false,
  concluida_em timestamptz,
  usuario_id   uuid references public.toledo_profiles(user_id),
  ts           timestamptz not null default now()
);

-- ── Índices ──────────────────────────────────────────────────
create index if not exists idx_toledo_negocios_vendedor  on public.toledo_negocios (vendedor_id);
create index if not exists idx_toledo_negocios_etapa      on public.toledo_negocios (etapa);
create index if not exists idx_toledo_negocios_atualizado on public.toledo_negocios (atualizado_em desc);
create index if not exists idx_toledo_negocios_cliente    on public.toledo_negocios (cliente_id);
create index if not exists idx_toledo_negocios_pedido     on public.toledo_negocios (pedido_id);
create index if not exists idx_toledo_ativ_negocio        on public.toledo_atividades_crm (negocio_id);
create index if not exists idx_toledo_ativ_tarefa         on public.toledo_atividades_crm (data_tarefa) where concluida = false and data_tarefa is not null;

-- ── RLS: liga sem policies (service-role only) ───────────────
alter table public.toledo_negocios enable row level security;
alter table public.toledo_atividades_crm enable row level security;
