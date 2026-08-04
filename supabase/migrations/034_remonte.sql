-- 034 — REMONTE na medida da telha
--
-- ORIGEM (Rodrigo, lista de ajustes de 31/07/2026):
--   "REMONTE: sim/não → superior/inferior → medida em cm → tem pingadeira?
--    → avisar o PCP para ACOMPANHAR PELO DESENHO"
--
-- O remonte é uma dobra/recorte na ponta da telha que a máquina NÃO faz sozinha:
-- o operador precisa do desenho em mãos. Por isso o dado mora junto da medida
-- (toledo_medidas) — é por peça, não por item — e a folha de produção ganha o
-- aviso destacado.
--
-- ⚠️ NÃO entra no cálculo de metro linear (valor) nem de área (consumo) nesta
-- migration. A pingadeira soma porque o Rodrigo mandou somar explicitamente
-- ("5 m de telha + 3 cm = 5,03 m lineares"). Para o remonte ele descreveu a
-- cascata e o aviso, não a conta. Somar por conta própria mudaria o preço de
-- todo orçamento com remonte sem ninguém ter pedido (Constitution Art. IV).
-- Quando ele confirmar, é UMA linha em src/domain/area.ts (comprimentoEfetivoM).

alter table toledo_medidas
  add column if not exists remonte             boolean not null default false,
  add column if not exists remonte_posicao     text,
  add column if not exists remonte_tamanho_cm  numeric,
  add column if not exists remonte_pingadeira  boolean not null default false;

comment on column toledo_medidas.remonte is
  'Peça com remonte: exige desenho na produção.';
comment on column toledo_medidas.remonte_posicao is
  'SUPERIOR | INFERIOR — em que ponta da telha vai o remonte.';
comment on column toledo_medidas.remonte_tamanho_cm is
  'Tamanho do remonte em cm. Informativo para o PCP; não entra no metro linear.';
comment on column toledo_medidas.remonte_pingadeira is
  'Remonte com pingadeira. Independe da pingadeira da telha (coluna pingadeira).';

-- Posição só aceita os dois valores do desenho.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'toledo_medidas_remonte_posicao_chk') then
    alter table toledo_medidas
      add constraint toledo_medidas_remonte_posicao_chk
      check (remonte_posicao is null or remonte_posicao in ('SUPERIOR', 'INFERIOR'));
  end if;
end $$;

-- Remonte marcado sem posição é peça que ninguém sabe produzir. O banco recusa.
-- (Linhas existentes têm remonte = false, então a constraint valida sem backfill.)
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'toledo_medidas_remonte_coerencia_chk') then
    alter table toledo_medidas
      add constraint toledo_medidas_remonte_coerencia_chk
      check (not remonte or remonte_posicao is not null);
  end if;
end $$;
