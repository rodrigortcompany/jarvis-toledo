-- A ROLETA DO WHATSAPP DENTRO DO TOLEDO OS
--
-- Rodrigo, 14/09/2026: "Integração de WhatsApp para roleta ... Vamos precisar
-- ter a MESMA ROLETA, porém, o CRM será dentro do sistema deles". A roleta de
-- hoje são dois fluxos do n8n de um terceiro que criam o negócio no Pipedrive.
-- As decisões estão em src/domain/roleta-whatsapp.ts, testadas ramo a ramo.
--
-- ─── 1. toledo_roleta_whatsapp — a configuração (linha única) ─────────────────
--
-- Nasce DESLIGADA: aplicar esta migration não muda nada até alguém apontar o
-- webhook da uazapi para o Toledo OS e escolher o modo em Configurações.
--
--   * participantes: quem entra no revezamento, na ordem. Começa com as
--     vendedoras ativas (5 hoje — a roleta do n8n também tinha 5: vendas1, 2, 4,
--     5 e 6). O Kaique ajusta na tela.
--   * ultima_vendedora_id: a última que recebeu. Guardar a ÚLTIMA, e não a
--     posição, é o que impede tirar uma vendedora do meio de pular a vez da
--     seguinte (bug do índice do n8n).
--   * numeros_ignorados: os seis números que o nó "If13" do n8n descarta
--     (internos da Toledo), já sem máscara.
--   * webhook_segredo / uazapi_token: segredos. Tabela com RLS e SEM política —
--     só o service-role (servidor) lê.
--
-- ─── 2. toledo_roleta_eventos — cada mensagem e o que a roleta decidiu ─────────
--
-- `mensagem_id` UNIQUE é a trava contra reenvio: a uazapi repete o webhook
-- quando não recebe 200, e a segunda entrega não pode rodar a roleta de novo.
-- É também o registro do MODO TESTE (quem receberia cada lead) e a lista
-- "conversa com contato que o CRM não conhece" para o gestor.
--
-- ─── 3. toledo_roleta_contato(variantes) — o CRM conhece este telefone? ────────
--
-- `toledo_clientes.telefones` guarda o que foi digitado ("(19) 99220-8392"), e o
-- PostgREST não compara normalizado. A função normaliza dos dois lados.
-- ⚠️ Devolve dado de cliente: EXECUTE revogado de anon/authenticated. Função em
-- `public` nasce chamável pela chave pública do PostgREST.
--
-- ✅ SEGURO: só cria. Nenhuma tabela existente muda.
--
-- ROLLBACK:
--   drop function if exists public.toledo_roleta_contato(text[]);
--   drop function if exists public.toledo_tel_norm(text);
--   drop table if exists public.toledo_roleta_eventos;
--   drop table if exists public.toledo_roleta_whatsapp;

begin;

create table if not exists public.toledo_roleta_whatsapp (
  id int primary key default 1 check (id = 1),
  modo text not null default 'DESLIGADA' check (modo in ('DESLIGADA', 'TESTE', 'LIGADA')),
  participantes uuid[] not null default '{}',
  ultima_vendedora_id uuid,
  numeros_ignorados text[] not null default '{}',
  webhook_segredo text,
  uazapi_url text,
  uazapi_token text,
  numero_central text,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid
);
alter table public.toledo_roleta_whatsapp enable row level security;

insert into public.toledo_roleta_whatsapp (id, modo, participantes, numeros_ignorados, uazapi_url, numero_central)
select
  1,
  'DESLIGADA',
  coalesce((select array_agg(p.user_id order by p.nome) from public.toledo_profiles p where p.papel = 'vendedor' and p.ativo), '{}'),
  array['19974152899', '19995526674', '19978142784', '19974088616', '19974112971', '19981665081'],
  'https://toledometais.uazapi.com',
  '551938432616'
on conflict (id) do nothing;

create table if not exists public.toledo_roleta_eventos (
  id uuid primary key default gen_random_uuid(),
  recebido_em timestamptz not null default now(),
  mensagem_id text not null unique,
  telefone text not null,
  nome text,
  origem text not null check (origem in ('ANUNCIO', 'ORGANICO')),
  decisao text not null check (decisao in ('PROCESSANDO', 'IGNORADO', 'ROLETA', 'MESMA_VENDEDORA', 'SEM_DONA', 'ERRO')),
  motivo text not null default '',
  modo text not null check (modo in ('TESTE', 'LIGADA')),
  vendedor_id uuid,
  negocio_id uuid references public.toledo_negocios (id) on delete set null
);
create index if not exists toledo_roleta_eventos_recebido_idx on public.toledo_roleta_eventos (recebido_em desc);
create index if not exists toledo_roleta_eventos_telefone_idx on public.toledo_roleta_eventos (telefone);
alter table public.toledo_roleta_eventos enable row level security;

-- DDD + número, só dígitos, sem o 55 — o mesmo que normalizarTelefone (domain/contato-obrigatorio).
create or replace function public.toledo_tel_norm(t text)
returns text
language sql
immutable
as $$
  select case
    when length(d) in (12, 13) and left(d, 2) = '55' then substr(d, 3)
    else d
  end
  from (select regexp_replace(coalesce(t, ''), '\D', '', 'g') as d) x
$$;

create or replace function public.toledo_roleta_contato(p_variantes text[])
returns jsonb
language sql
stable
as $$
  with cli as (
    select c.id, c.vendedor_dono_id
    from public.toledo_clientes c
    where exists (select 1 from unnest(c.telefones) t where public.toledo_tel_norm(t) = any (p_variantes))
  )
  select jsonb_build_object(
    'clientes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'vendedor_id', vendedor_dono_id)) from cli), '[]'::jsonb),
    'negocios', coalesce((
      select jsonb_agg(jsonb_build_object('id', n.id, 'vendedor_id', n.vendedor_id, 'etapa', n.etapa, 'cliente_id', n.cliente_id) order by n.criado_em desc)
      from public.toledo_negocios n
      where public.toledo_tel_norm(n.contato_telefone) = any (p_variantes)
         or n.cliente_id in (select id from cli)
    ), '[]'::jsonb)
  )
$$;

revoke all on function public.toledo_roleta_contato(text[]) from public, anon, authenticated;
grant execute on function public.toledo_roleta_contato(text[]) to service_role;

commit;
