-- 033 — DUAS MUDANÇAS DE VOCABULÁRIO COMERCIAL (Rodrigo, 30/07/2026)
--
-- A) ETAPAS DO FUNIL: passam a ser as 7 do relatório que a RT já usa —
--    Novo lead → Prospectando → Conversando/Briefing → Em orçamento →
--    Negociação → Fechamento → Ganho. Entram PROSPECTANDO e FECHAMENTO;
--    ATENDIMENTO vira BRIEFING (é a mesma etapa com o nome deles).
--
--    ⚠️ O histórico em toledo_eventos_status TAMBÉM migra. Sem isso o
--    relatório de avanço perderia por onde passou quem já andou no funil —
--    'ATENDIMENTO' deixaria de casar com qualquer etapa e sumiria da conta.
--
-- B) ORÇAMENTO × PEDIDO: nada muda no dado, só a leitura. O registro nasce
--    ORÇAMENTO e vira PEDIDO quando o financeiro libera para o PCP. Esse
--    sinal já existe e é exatamente `liberado_em` — não criamos coluna nova
--    nem número novo: o 10007 continua sendo o 10007 do orçamento ao pedido.
--    Aqui só garantimos que quem enxergava /painel/pedidos continue
--    enxergando a lista que foi partida em duas.

-- ── A. Etapas ───────────────────────────────────────────────────────────────

alter table public.toledo_negocios drop constraint if exists toledo_negocios_etapa_check;

update public.toledo_negocios set etapa = 'BRIEFING' where etapa = 'ATENDIMENTO';

alter table public.toledo_negocios
  add constraint toledo_negocios_etapa_check
  check (etapa in ('LEAD','PROSPECTANDO','BRIEFING','ORCAMENTO','NEGOCIACAO','FECHAMENTO','VENDIDO','PERDIDO'));

update public.toledo_eventos_status set de   = 'BRIEFING' where entidade = 'negocio' and de   = 'ATENDIMENTO';
update public.toledo_eventos_status set para = 'BRIEFING' where entidade = 'negocio' and para = 'ATENDIMENTO';

comment on column public.toledo_negocios.etapa is
  'Etapa do funil comercial. Ordem: LEAD, PROSPECTANDO, BRIEFING, ORCAMENTO, NEGOCIACAO, FECHAMENTO, VENDIDO. PERDIDO é saída, não avanço.';

-- ── B. Permissão da aba nova ────────────────────────────────────────────────
-- Quem tinha /painel/pedidos ganha /painel/orcamentos: a tela não é nova para
-- o usuário, é metade da que ele já usava. Sem isto, todo cargo configurado
-- perderia os orçamentos silenciosamente no primeiro deploy.

update public.toledo_cargos
   set telas = telas || '["/painel/orcamentos"]'::jsonb
 where telas ? '/painel/pedidos' and not telas ? '/painel/orcamentos';

update public.toledo_profiles
   set telas = telas || '["/painel/orcamentos"]'::jsonb
 where telas is not null and telas ? '/painel/pedidos' and not telas ? '/painel/orcamentos';
