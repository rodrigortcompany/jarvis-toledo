-- PARCELAMENTO NA TABELA DA TOLEDO (3, 6, 9 E 12 VEZES) E A ENTRADA DA PROPOSTA
--
-- Rodrigo, 14/09/2026, com a tabela "CONDIÇÕES DE PARCELAMENTO / ENTRADA 30% /
-- SALDO 3X 5,1 · 6X 10,2 · 9X 15,3 · 12X 20,4", decidida para o orçamento E o
-- fechamento. Substitui o teto de 5 vezes (Kaique, 31/08; migration 066) e a
-- entrada padrão de 40%.
--
-- ─── 1. O TETO DO BANCO SOBE DE 5 PARA 12 ─────────────────────────────────
--
-- A constraint da 066 (1 a 5) barraria 6x, 9x e 12x com erro de banco. Ela
-- passa a 1 a 12 — o limite da operadora — e NÃO a "3, 6, 9 ou 12":
--
--   * quem decide as faixas é o domínio (`JUROS_PARCELAMENTO` em
--     src/domain/taxa-cartao.ts), testado; o banco é a rede contra lixo
--     (0, 40, -1) vindo de import, script ou correção manual;
--   * o deploy de 13/09, que fica no ar até o código novo subir, ainda grava
--     1 a 5. Travar em (3,6,9,12) agora faria o Ganho dele estourar em 4x no
--     intervalo entre esta migration e o deploy.
--
-- ─── 2. `orc_entrada_pct` — A ENTRADA DA PROPOSTA, EM PERCENTUAL ───────────
--
-- Todo orçamento passa a mostrar as opções de pagamento com a entrada padrão
-- de 30%, editável por proposta (10, 20, 50%...). Guardada em PERCENTUAL, não
-- em reais: "30%" continua certo quando a vendedora mexe nos itens; "R$ 3.000"
-- viraria 25% de um orçamento maior sem ninguém ter decidido. Nulo = padrão da
-- casa. Quando há condição de cartão combinada (`cartao_parcelas`), a entrada
-- dela manda (`entradaDaProposta`).
--
-- ✅ SEGURO: conferido antes de rodar — nenhum negócio com `cartao_parcelas`
-- gravado; coluna nova e nula, que o código no ar não lê nem grava.
--
-- ROLLBACK:
--   alter table public.toledo_negocios drop column if exists orc_entrada_pct;
--   alter table public.toledo_negocios drop constraint if exists toledo_negocios_cartao_parcelas_valido;
--   alter table public.toledo_negocios add constraint toledo_negocios_cartao_parcelas_valido
--     check (cartao_parcelas is null or (cartao_parcelas >= 1 and cartao_parcelas <= 5));
--   (só roda se nenhum negócio tiver 6 a 12 parcelas gravadas)

begin;

alter table public.toledo_negocios
  drop constraint if exists toledo_negocios_cartao_parcelas_valido;
alter table public.toledo_negocios
  add constraint toledo_negocios_cartao_parcelas_valido
  check (cartao_parcelas is null or (cartao_parcelas >= 1 and cartao_parcelas <= 12));

alter table public.toledo_negocios
  add column if not exists orc_entrada_pct numeric(5, 2);
alter table public.toledo_negocios
  drop constraint if exists toledo_negocios_orc_entrada_pct_valida;
alter table public.toledo_negocios
  add constraint toledo_negocios_orc_entrada_pct_valida
  check (orc_entrada_pct is null or (orc_entrada_pct >= 0 and orc_entrada_pct <= 100));

comment on column public.toledo_negocios.orc_entrada_pct is
  'Entrada da proposta em % (0–100). Nulo = padrão da casa (30%, ENTRADA_PADRAO_PCT). Com cartao_parcelas gravado, a entrada da condição de cartão manda (entradaDaProposta).';

commit;
