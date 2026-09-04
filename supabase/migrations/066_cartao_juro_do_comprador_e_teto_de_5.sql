-- O JURO DO CARTÃO É DO COMPRADOR, E O PARCELAMENTO VAI ATÉ 5
--
-- Kaique, WhatsApp, 31/08/2026:
--   "Isso acrescenta no preço."
--   "Até 5 máximo."
--
-- Confirma o que ele ditou na call de 18/08 (`35:16`) e encerra a versão sem
-- repasse que existiu por algumas horas em 31/08 (migration 065).
--
-- ─── POR QUE TRÊS COLUNAS DE DINHEIRO, E NÃO DUAS ──────────────────────────
--
-- Repassar a taxa cria dois valores parecidos que NÃO são o mesmo, e tratá-los
-- como um só é erro de caixa:
--
--   cartao_acrescimo   = saldo × taxa            → o JURO cobrado do cliente
--   cartao_retencao    = (saldo + juro) × taxa   → o que a operadora RETÉM
--
-- A operadora cobra sobre o valor passado no cartão, que já inclui o juro —
-- então a retenção é sempre MAIOR que o acréscimo. Num saldo de R$ 6.000 a
-- 8,56%: juro de R$ 513,60, retenção de R$ 557,56. A diferença de R$ 43,96 é o
-- que a conta não recompõe, e some no fechamento do mês se ninguém a guardar.
--
-- Guardar só um dos dois obrigaria a recalcular o outro depois, com a taxa
-- VIGENTE em vez da congelada — e aí o número muda sozinho quando a Pagar.me
-- repreciificar.
--
-- ─── O TETO DE 5 ───────────────────────────────────────────────────────────
--
-- A constraint da migration 064 aceitava 1..12, que era a tabela da operadora.
-- O limite agora é comercial: a Toledo vende até 5. Ele desce para o banco
-- porque a tela e a action podem ser contornadas por um import, um script ou
-- uma correção manual — e um link em 10x com o dobro do juro combinado é o tipo
-- de erro que só aparece quando o cliente reclama.
--
-- ✅ SEGURO: nenhuma venda usa estas colunas ainda. Conferido antes de rodar.
--
-- ROLLBACK: renomear de volta, dropar `cartao_acrescimo`, e voltar a constraint
-- para 1..12.

begin;

-- `cartao_saldo_parcelado` guardava o saldo PURO (regra sem repasse). Volta a
-- ser o valor do link, que agora inclui o juro.
alter table public.toledo_negocios rename column cartao_saldo_parcelado to cartao_saldo_no_link;

-- `cartao_custo_taxa` já guardava o que a operadora retém; o nome novo diz isso
-- sem ambiguidade, agora que existe um segundo valor chamado "taxa" na mesma
-- linha (o juro do cliente).
alter table public.toledo_negocios rename column cartao_custo_taxa to cartao_retencao;

alter table public.toledo_negocios
  add column if not exists cartao_acrescimo numeric(12,2);

comment on column public.toledo_negocios.cartao_acrescimo is
  'JURO cobrado do comprador por parcelar: saldo x taxa. Acrescenta no preco (Kaique, 31/08/2026). NAO confundir com cartao_retencao.';
comment on column public.toledo_negocios.cartao_saldo_no_link is
  'O que o cliente parcela no link: saldo + juro. Sempre maior que o saldo.';
comment on column public.toledo_negocios.cartao_retencao is
  'O que a operadora RETEM da Toledo: (saldo + juro) x taxa. Sempre MAIOR que cartao_acrescimo, porque incide sobre o valor passado no cartao. E custo, nunca receita.';

-- O teto comercial, no banco.
alter table public.toledo_negocios
  drop constraint if exists toledo_negocios_cartao_parcelas_valido;
alter table public.toledo_negocios
  add constraint toledo_negocios_cartao_parcelas_valido
  check (cartao_parcelas is null or (cartao_parcelas between 1 and 5));

commit;
