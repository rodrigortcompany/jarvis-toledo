-- CADÊNCIA POR REALIZAÇÃO — estrutura (Parte 1 do plano do Thiago).
--
-- Base: conversa Rodrigo × Thiago (assessor comercial da Toledo), 07/08/2026.
--
-- ⚠️ HOJE O SISTEMA FAZ O OPOSTO. `gerarTarefasCadencia` cria TODAS as tarefas
-- de uma vez, com datas fixas a partir da entrada do lead. O Thiago:
--
--   "Se o vendedor vê seis atividades atrasadas, ele vai pro próximo dia. Se
--    ele vê só uma, ele faz — 'só uma, vou resolver' — e aí já vem a próxima."
--
-- Uma tarefa perdida derruba as sete seguintes: no terceiro dia o card é um
-- paredão vermelho e a cadência morre inteira.
--
-- O modelo certo: entrou na etapa → cria a PRIMEIRA; concluiu → cria a PRÓXIMA.
-- Nunca existe fila.
--
-- ⚠️ Esta migration só abre espaço no banco. As colunas são nullable ou têm
-- default, então nada muda de comportamento até o código passar a usá-las —
-- de propósito, para a estrutura poder subir antes do motor.

alter table toledo_cadencia_passos
  -- A cadência do Thiago é POR ETAPA: Prospectando tem 4 toques, Negociação 5,
  -- Em orçamento é uma tarefa em looping. Hoje a cadência é do funil inteiro.
  add column if not exists etapa text,
  -- O script pronto que a vendedora copia e manda. "O cara não precisa ser o
  -- Einstein, ele precisa ser um bom executor."
  add column if not exists mensagem text,
  -- "Em orçamento" acumula: a tarefa se renova todo dia até o lead sair da etapa.
  add column if not exists looping boolean not null default false;

alter table toledo_atividades_crm
  -- De qual passo esta tarefa nasceu — é o que permite saber qual é a PRÓXIMA
  -- quando ela for concluída.
  add column if not exists cadencia_id uuid,
  add column if not exists cadencia_ordem int,
  add column if not exists cadencia_etapa text,
  -- Última da sequência: concluí-la dispara a contagem do lead perdido.
  add column if not exists cadencia_ultima boolean not null default false;

alter table toledo_negocios
  add column if not exists cadencia_terminou_em timestamptz;

create index if not exists idx_ativ_cadencia on toledo_atividades_crm(negocio_id, cadencia_etapa, cadencia_ordem);

comment on column toledo_cadencia_passos.etapa is
  'Etapa do funil que DISPARA este passo. NULL = cadência de entrada (todo lead novo).';
comment on column toledo_cadencia_passos.mensagem is
  'Script pronto para a vendedora copiar — o "mastigado" do Thiago.';
comment on column toledo_cadencia_passos.looping is
  'Renova todos os dias até o lead sair da etapa (caso "Em orçamento").';
comment on column toledo_negocios.cadencia_terminou_em is
  'Quando a última tarefa da cadência foi concluída — inicia a contagem do lead perdido automático.';
