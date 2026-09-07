-- SETOR DE RH — pessoal, jornada, ponto, ocorrências e benefícios
--
-- Rodrigo, 07/09/2026: "criar um SETOR DE RH completo — ponto, falta,
-- benefícios, controle de horários".
--
-- ─── A DECISÃO DE MODELAGEM QUE MANDA NO RESTO ─────────────────────────────
--
-- 🔴 FUNCIONÁRIO NÃO É USUÁRIO DO SISTEMA. `toledo_profiles` tem 13 linhas e
-- são quem LOGA — vendedoras, financeiro, admin. O operário da perfiladeira
-- trabalha oito horas por dia e nunca abre o sistema. Pendurar o RH em
-- `toledo_profiles` obrigaria a criar login para gente que não usa, e o RH
-- nasceria conhecendo metade da fábrica.
--
-- `profile_id` é opcional e liga os dois quando a mesma pessoa é as duas coisas.
--
-- ─── O QUE ESTE MÓDULO É, E O QUE NÃO É ─────────────────────────────────────
--
-- ⚠️ **NÃO É REP-P.** A Portaria 671/2021 exige do Registrador Eletrônico de
-- Ponto por Programa um certificado no INPI. Isto é CONTROLE GERENCIAL de
-- jornada — o art. 74 da CLT exige controle em empresa com mais de 20
-- empregados e aceita manual, mecânico OU eletrônico, então a ferramenta é
-- legítima e útil. O que ela não pode é ser apresentada como REP certificado.
-- Validar com o contador antes de usar como registro oficial.
--
-- ⚠️ **NÃO É FOLHA DE PAGAMENTO.** Não calcula INSS do empregado, IRRF nem gera
-- guia. Calcula o CUSTO gerencial, que é o que o Kaique pediu para o DRE:
-- pessoal com 1/12 de férias e 13º (call de 18/08).
--
-- ─── DUAS ESCOLHAS QUE PARECEM DETALHE ──────────────────────────────────────
--
-- `marcacoes.minuto` guarda minutos desde a meia-noite do dia de referência, e
-- aceita até 2879 — turno que entra 22h e sai 6h grava 1800 no MESMO dia. Com
-- `time` puro, a saída cairia no dia seguinte e a apuração precisaria adivinhar
-- a qual jornada ela pertence.
--
-- `toledo_rh_config` nasce com TODOS os encargos em ZERO. O regime tributário da
-- Toledo é `PEND-002` e não está confirmado por documento; no Simples não há
-- INSS patronal, no Lucro Real há 20%. Chutar "uns 68%" produziria um custo de
-- pessoal plausível e errado, que entraria no DRE com cara de apurado. Zero
-- aparece na tela como não configurado.
--
-- ROLLBACK: dropar as 6 tabelas na ordem inversa das FKs.

begin;

create table if not exists public.toledo_rh_jornadas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  horarios jsonb not null default '{}'::jsonb,
  carga_semanal_min integer,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table if not exists public.toledo_rh_funcionarios (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  cpf text,
  matricula text,
  profile_id uuid references public.toledo_profiles(user_id) on delete set null,
  cargo_id uuid references public.toledo_cargos(id) on delete set null,
  cargo_texto text,
  setor text,
  admissao date not null,
  demissao date,
  salario numeric(12,2),
  jornada_id uuid references public.toledo_rh_jornadas(id) on delete set null,
  ferias_inicio_aquisitivo date,
  telefone text,
  observacao text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists toledo_rh_func_cpf_uk on public.toledo_rh_funcionarios (cpf) where cpf is not null;
create index if not exists toledo_rh_func_ativo_ix on public.toledo_rh_funcionarios (ativo, nome);

create table if not exists public.toledo_rh_marcacoes (
  id uuid primary key default gen_random_uuid(),
  funcionario_id uuid not null references public.toledo_rh_funcionarios(id) on delete cascade,
  dia date not null,
  minuto integer not null,
  origem text not null default 'MANUAL',
  ajustada_por uuid references public.toledo_profiles(user_id) on delete set null,
  ajuste_motivo text,
  criado_em timestamptz not null default now(),
  constraint toledo_rh_marcacoes_minuto_ck check (minuto >= 0 and minuto < 2880),
  constraint toledo_rh_marcacoes_origem_ck check (origem in ('MANUAL','IMPORTADA','APP','RELOGIO'))
);
create index if not exists toledo_rh_marc_func_dia_ix on public.toledo_rh_marcacoes (funcionario_id, dia);

create table if not exists public.toledo_rh_ocorrencias (
  id uuid primary key default gen_random_uuid(),
  funcionario_id uuid not null references public.toledo_rh_funcionarios(id) on delete cascade,
  tipo text not null,
  inicio date not null,
  fim date not null,
  justificada boolean not null default false,
  observacao text,
  anexo_url text,
  criado_por uuid references public.toledo_profiles(user_id) on delete set null,
  criado_em timestamptz not null default now(),
  constraint toledo_rh_ocor_tipo_ck check (tipo in ('FALTA','ATESTADO','FERIAS','LICENCA','SUSPENSAO','FOLGA','AFASTAMENTO')),
  constraint toledo_rh_ocor_periodo_ck check (fim >= inicio)
);
create index if not exists toledo_rh_ocor_func_ix on public.toledo_rh_ocorrencias (funcionario_id, inicio);

create table if not exists public.toledo_rh_beneficios (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null default 'OUTRO',
  custo_empresa numeric(12,2) not null default 0,
  desconto_funcionario numeric(12,2) not null default 0,
  ativo boolean not null default true,
  constraint toledo_rh_benef_tipo_ck check (tipo in ('VT','VR','VA','SAUDE','ODONTO','SEGURO','CESTA','OUTRO'))
);

create table if not exists public.toledo_rh_funcionario_beneficios (
  funcionario_id uuid not null references public.toledo_rh_funcionarios(id) on delete cascade,
  beneficio_id uuid not null references public.toledo_rh_beneficios(id) on delete cascade,
  custo_empresa numeric(12,2),
  desconto_funcionario numeric(12,2),
  desde date not null default current_date,
  ate date,
  primary key (funcionario_id, beneficio_id)
);

create table if not exists public.toledo_rh_config (
  id integer primary key default 1,
  inss_patronal_pct numeric(6,3) not null default 0,
  rat_pct numeric(6,3) not null default 0,
  terceiros_pct numeric(6,3) not null default 0,
  fgts_pct numeric(6,3) not null default 0,
  atualizado_em timestamptz not null default now(),
  constraint toledo_rh_config_uma_linha_ck check (id = 1)
);
insert into public.toledo_rh_config (id) values (1) on conflict (id) do nothing;

comment on table public.toledo_rh_funcionarios is
  'Funcionario da Toledo. NAO e o mesmo que usuario do sistema (toledo_profiles): operario de fabrica trabalha e nao loga. Quem tem login aponta para o profile.';
comment on column public.toledo_rh_marcacoes.minuto is
  'Minutos desde a meia-noite do dia de referencia. Turno que vira o dia usa valores acima de 1440 (ex.: 06:00 do dia seguinte = 1800).';
comment on table public.toledo_rh_config is
  'Encargos patronais em %. NASCEM ZERADOS: dependem do regime tributario, que e PEND-002 e nao esta confirmado. Zero e visivel na tela; um valor chutado entraria no DRE com cara de apurado.';

commit;
