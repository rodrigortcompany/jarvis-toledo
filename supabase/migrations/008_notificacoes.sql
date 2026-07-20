-- ============================================================
-- TOLEDO OS — Migration 008: Notificações automáticas ao CLIENTE FINAL
-- Régua de comunicação por WhatsApp (uazapi) disparada pelo status do pedido.
-- SÓ ENVIO DE STATUS (outbound). Templates personalizáveis + mídia. Admin-only.
-- RLS ligado sem policies (service-role only). Token do canal fica protegido.
-- ============================================================

-- Config do canal (singleton id=1). uazapi: base_url + instância + token.
create table if not exists public.toledo_notif_config (
  id               int primary key default 1 check (id = 1),
  canal            text not null default 'uazapi',
  base_url         text,             -- ex.: https://sua-instancia.uazapi.com
  instancia        text,
  token            text,             -- token da instância (service-role only)
  numero_remetente text,             -- número da Toledo (informativo)
  ativo            boolean not null default false,
  atualizado_em    timestamptz not null default now()
);

-- Um template por EVENTO do ciclo do pedido.
create table if not exists public.toledo_notif_templates (
  id          uuid primary key default gen_random_uuid(),
  evento      text not null unique
                check (evento in ('PRODUCAO','CARREGAMENTO','ROTA','PRE_ENTREGA','ENTREGUE','POS_ENTREGA_D7')),
  nome        text not null,
  ativo       boolean not null default true,
  corpo       text not null,                       -- com {variaveis}
  midia       jsonb not null default '[]'::jsonb,  -- [{tipo:'imagem'|'documento'|'video', url, nome}]
  offset_dias int  not null default 0,             -- POS_ENTREGA_D7 = 7
  created_at  timestamptz not null default now()
);

-- Log/fila de cada disparo.
create table if not exists public.toledo_notif_envios (
  id            uuid primary key default gen_random_uuid(),
  pedido_id     uuid references public.toledo_pedidos(id) on delete set null,
  cliente_id    uuid references public.toledo_clientes(id) on delete set null,
  evento        text not null,
  telefone      text,
  corpo         text,                                -- renderizado
  midia         jsonb not null default '[]'::jsonb,
  status        text not null default 'PENDENTE'
                  check (status in ('PENDENTE','AGENDADO','ENVIADO','ERRO','CANCELADO','SEM_CANAL')),
  erro          text,
  agendado_para timestamptz,                         -- p/ POS_ENTREGA_D7
  enviado_em    timestamptz,
  ref_externa   text,                                -- id da msg no uazapi
  teste         boolean not null default false,
  usuario_id    uuid,                                -- quem disparou (null = automático)
  created_at    timestamptz not null default now()
);
create index if not exists idx_toledo_notif_env_pedido   on public.toledo_notif_envios (pedido_id);
create index if not exists idx_toledo_notif_env_status   on public.toledo_notif_envios (status);
create index if not exists idx_toledo_notif_env_agendado on public.toledo_notif_envios (agendado_para) where status = 'AGENDADO';
create index if not exists idx_toledo_notif_env_criado   on public.toledo_notif_envios (created_at desc);

alter table public.toledo_notif_config enable row level security;
alter table public.toledo_notif_templates enable row level security;
alter table public.toledo_notif_envios enable row level security;

-- Seed: config singleton (desligada até conectar o número) + 6 templates padrão.
insert into public.toledo_notif_config (id, ativo) values (1, false) on conflict (id) do nothing;

insert into public.toledo_notif_templates (evento, nome, corpo, offset_dias) values
 ('PRODUCAO', 'Entrou em produção',
  'Olá {cliente}! 🏭 Seu pedido {pedido} entrou em PRODUÇÃO aqui na Toledo Metais. Assim que estiver pronto a gente te avisa. Qualquer dúvida é só chamar!', 0),
 ('CARREGAMENTO', 'Em carregamento',
  'Boas notícias, {cliente}! 📦 Seu pedido {pedido} está sendo CARREGADO e logo entra em rota de entrega. 🚚', 0),
 ('ROTA', 'Saiu para entrega',
  'Oi {cliente}! 🚚 Seu pedido {pedido} SAIU PARA ENTREGA. Pode se preparar para receber suas telhas! Previsão de chegada: {previsao_entrega}.', 0),
 ('PRE_ENTREGA', 'Se prepare para receber',
  'Olá {cliente}! Está chegando a entrega do seu pedido {pedido}. 🏠 Deixe o local de descarga livre e alguém disponível para receber. Até já!', 0),
 ('ENTREGUE', 'Pedido entregue',
  'Pedido {pedido} ENTREGUE! ✅ Obrigado pela confiança, {cliente}. Ótima obra! 🧡 — Toledo Metais', 0),
 ('POS_ENTREGA_D7', 'Pós-entrega (7 dias)',
  'Oi {cliente}! Já faz uma semana da entrega do pedido {pedido}. Suas telhas Toledo chegaram bem e está tudo certo com a instalação? Conta pra gente! 🙏', 7)
on conflict (evento) do nothing;
