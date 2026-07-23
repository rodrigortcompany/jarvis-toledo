-- 021: largura útil da telha na máquina (perfiladeira). O nome da máquina do
-- Kaique codifica perfil + largura útil (TM40/980 = Trapézio 40, útil 0,98m).
-- Fonte: planilha Precificação 2026 (Kaique).
alter table toledo_maquinas add column if not exists largura_util_m numeric;
comment on column toledo_maquinas.largura_util_m is 'Largura útil da telha que a perfiladeira produz (m). Ex.: TM40/980 = 0,98.';
