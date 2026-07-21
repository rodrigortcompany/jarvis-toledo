-- 017_pedido_pagamentos.sql — ledger de pagamentos do pedido (entrada + parcelas).
-- O % pago / saldo / status_pagamento são DERIVADOS da soma (domain/pagamento.ts).
create table if not exists public.toledo_pedido_pagamentos (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.toledo_pedidos(id) on delete cascade,
  valor numeric not null,
  tipo text not null default 'PARCELA',
  data date,
  observacoes text,
  usuario_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists idx_pedido_pagamentos_pedido on public.toledo_pedido_pagamentos (pedido_id);
