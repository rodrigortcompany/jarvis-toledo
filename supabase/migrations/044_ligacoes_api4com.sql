-- LIGAÇÕES VIA API4COM.
--
-- Rodrigo (05/08/2026): "teria como incluir um ícone da API4COM? Precisamos
-- integrar API4COM para ligações dentro do sistema, e ainda ficar registrado
-- (ligações, quem ligou, quem desligou, etc)."
--
-- COMO A API4COM FUNCIONA (docs developers.api4com.com):
--   1. POST /api/v1/dialer {extension, phone, metadata} → devolve um `id`
--   2. a central toca PRIMEIRO no ramal da vendedora; quando ela atende,
--      disca para o lead
--   3. webhook `channel-answer` e `channel-hangup` chegam com o MESMO `id`,
--      mais duração, hangupCause e a URL da gravação
--
-- ⚠️ `chamada_id` é UNIQUE porque é a única costura entre o que o sistema
-- pediu e o que a central conta depois. Webhook duplicado (a operadora
-- reenvia quando não recebe 200) precisa cair no mesmo registro em vez de
-- criar uma segunda ligação fantasma no histórico do lead.

create table if not exists toledo_ligacoes (
  id uuid primary key default gen_random_uuid(),
  chamada_id text unique,
  negocio_id uuid references toledo_negocios(id) on delete set null,
  cliente_id uuid references toledo_clientes(id) on delete set null,
  usuario_id uuid not null,
  ramal text,
  telefone text not null,
  direcao text not null default 'SAIDA' check (direcao in ('SAIDA','ENTRADA')),
  status text not null default 'DISCANDO' check (status in ('DISCANDO','ATENDIDA','ENCERRADA','FALHOU')),
  iniciada_em timestamptz not null default now(),
  atendida_em timestamptz,
  encerrada_em timestamptz,
  duracao_seg int,
  hangup_causa text,
  hangup_codigo text,
  gravacao_url text,
  erro text,
  criado_em timestamptz not null default now()
);

create index if not exists idx_ligacoes_negocio on toledo_ligacoes(negocio_id, iniciada_em desc);
create index if not exists idx_ligacoes_usuario on toledo_ligacoes(usuario_id, iniciada_em desc);

-- A central toca no RAMAL da vendedora antes de discar para o lead, então sem
-- ramal cadastrado não há ligação — é por pessoa, não por empresa.
alter table toledo_vendedores add column if not exists ramal_api4com text;

comment on table toledo_ligacoes is 'Ligações via API4COM: quem ligou, quem atendeu, quem desligou, duração e gravação.';
comment on column toledo_ligacoes.chamada_id is 'id do POST /dialer — casa com o campo id do webhook.';
