-- ============================================================
-- TOLEDO OS — Migration 006: Luís IA (ADENDO A5)
-- Assistente interno (chat) que responde com os DADOS do sistema.
-- Aqui só o LOG de conversas p/ auditoria (requisito do ADENDO).
-- v1 é READ-ONLY: o Luís não grava nada além deste log.
-- RLS ligado sem policies (service-role only, padrão da casa).
-- ============================================================

create table if not exists public.toledo_luis_conversas (
  id          uuid primary key default gen_random_uuid(),
  usuario_id  uuid references public.toledo_profiles(user_id),
  papel       text,
  pergunta    text not null,
  resposta    text,
  ferramentas jsonb not null default '[]'::jsonb,  -- nomes das tools consultadas
  iteracoes   int  not null default 0,
  tokens_in   int,
  tokens_out  int,
  erro        text,                                -- sem_chave | api | limite | null
  ts          timestamptz not null default now()
);

create index if not exists idx_toledo_luis_ts       on public.toledo_luis_conversas (ts desc);
create index if not exists idx_toledo_luis_usuario   on public.toledo_luis_conversas (usuario_id);

alter table public.toledo_luis_conversas enable row level security;
