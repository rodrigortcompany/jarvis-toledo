-- 014_crm_produtos.sql — CRM completo (Onda 1): produtos anexados ao negócio.
-- O valor estimado do negócio passa a ser composto pelos produtos do CATÁLOGO
-- (com preço vigente), estilo Pipedrive. + previsão de fechamento (forecast).
create table if not exists public.toledo_negocio_produtos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.toledo_negocios(id) on delete cascade,
  produto_id uuid references public.toledo_produtos(id) on delete set null,
  descricao text,                       -- specs livres quando não é produto do catálogo
  quantidade_m2 numeric not null default 0,
  preco_m2 numeric,
  desconto_pct numeric not null default 0,
  subtotal numeric not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_negocio_produtos_negocio on public.toledo_negocio_produtos (negocio_id);

alter table public.toledo_negocios add column if not exists previsao_fechamento date;
