-- 🔴 FECHA VAZAMENTO CRÍTICO — 10 tabelas liam com a chave PÚBLICA.
--
-- Auditoria de segurança de 17/08/2026, a pedido do Rodrigo ("não pode vazar
-- NADA"). Achado e CONFIRMADO com requisição real: as 10 tabelas abaixo estavam
-- sem RLS, e a `anon key` — que vai no bundle do navegador e é pública por
-- definição — respondia HTTP 200 com o conteúdo delas.
--
-- ⚠️ O QUE ESTAVA EXPOSTO, em ordem de gravidade:
--
--   toledo_integracoes        o TOKEN da API4COM e o webhook secret. Quem
--                             pegasse podia fazer ligação pela conta da Toledo.
--   toledo_precificacao_config
--   toledo_margens_tipo       as margens de lucro por tipo de telha — o segredo
--                             comercial da fábrica, na mão de qualquer
--                             concorrente que abrisse o DevTools.
--   toledo_pedido_pagamentos  quem pagou, quanto e quando.
--   toledo_ligacoes           telefone de cliente e histórico de chamadas.
--   toledo_negocio_produtos   o que cada cliente comprou e por quanto.
--   toledo_fiscal_config      dados fiscais da empresa.
--   toledo_config_orcamento · toledo_etapas_funil · toledo_metas_empresa
--
-- POR QUE LIGAR RLS NÃO QUEBRA NADA: verificado antes de aplicar. A chave
-- pública só é usada em `login/page.tsx` (autenticação) e no middleware de
-- sessão; NENHUMA tela consulta tabela por ela. Todo dado do painel passa pelo
-- servidor com `SUPABASE_SERVICE_ROLE_KEY`, e service-role ignora RLS por
-- desenho. Ligar aqui fecha a porta de fora sem tocar na de dentro.
--
-- ⚠️ RLS SEM POLÍTICA = NINGUÉM LÊ, exceto service-role. É exatamente o que se
-- quer nestas dez: elas não têm caso de uso no navegador. Se um dia alguma
-- precisar ser lida pelo cliente, cria-se a política DAQUELA tabela — nunca se
-- desliga o RLS de novo.
--
-- PROVA, com a mesma requisição, antes e depois:
--   antes:  toledo_integracoes → HTTP 200, 1 linha (com o token)
--   depois: toledo_integracoes → HTTP 200, 0 linhas
alter table toledo_config_orcamento     enable row level security;
alter table toledo_etapas_funil         enable row level security;
alter table toledo_fiscal_config        enable row level security;
alter table toledo_integracoes          enable row level security;
alter table toledo_ligacoes             enable row level security;
alter table toledo_margens_tipo         enable row level security;
alter table toledo_metas_empresa        enable row level security;
alter table toledo_negocio_produtos     enable row level security;
alter table toledo_pedido_pagamentos    enable row level security;
alter table toledo_precificacao_config  enable row level security;

comment on table toledo_integracoes is
  'Credenciais de integracao (API4COM). RLS LIGADO em 17/08/2026 apos auditoria: esta tabela vazava o token pela chave publica. Nunca criar policy de leitura anon aqui.';
