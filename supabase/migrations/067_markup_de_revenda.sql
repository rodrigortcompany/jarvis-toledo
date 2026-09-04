-- A TERCEIRA TABELA DE PREÇO: REVENDA
--
-- Rodrigo, 31/08/2026: "crie o markup para REVENDA, a 3ª tabela."
--
-- A planilha "Precificação 2026" do Kaique sempre teve três colunas de preço —
-- Com NF, Sem NF e Revenda (multiplicador de ~1,28 a 1,35) — e o sistema só
-- tinha as duas primeiras desde a migration 047.
--
-- ─── POR QUE TRÊS FAIXAS, E NÃO UM MULTIPLICADOR ÚNICO ─────────────────────
--
-- Ficou aberta na call de 18/08 a pergunta "revenda tem as três faixas de
-- metragem, ou é multiplicador único?". As três faixas comportam o caso do
-- multiplicador único — basta repetir o mesmo número — e o contrário não: um
-- campo só obrigaria nova migration se ele quiser variar por volume, que é como
-- as outras duas tabelas já funcionam.
--
-- Estrutura simétrica também evita a pergunta "por que a revenda é diferente?"
-- em toda leitura futura do código.
--
-- 🔴 NULO É "NÃO CONFIGURADO", E DESLIGA A TABELA.
--
-- Não semeei valores. O ~1,28–1,35 da planilha é de outra época e não foi
-- confirmado pelo Kaique (Constitution Art. IV). Enquanto as três colunas
-- estiverem nulas, a tabela REVENDA não é oferecida na venda — `precoCalculado`
-- devolve o preço com papel e a tela não mostra a opção.
--
-- ⚠️ ZERO SERIA PIOR QUE NULO. Zero é um markup válido, e venderia a telha
-- exatamente pelo custo, sem nada avisar. Nulo diz "ninguém decidiu ainda", e o
-- sistema se recusa a usar.
--
-- ROLLBACK: dropar as seis colunas.

begin;

-- O padrão da empresa.
alter table public.toledo_precificacao_config
  add column if not exists markup_revenda_acima_100 numeric(8,3),
  add column if not exists markup_revenda_acima_50  numeric(8,3),
  add column if not exists markup_revenda_abaixo_50 numeric(8,3);

-- E o override por tipo de telha, igual às outras duas tabelas.
alter table public.toledo_margens_tipo
  add column if not exists markup_revenda_acima_100 numeric(8,3),
  add column if not exists markup_revenda_acima_50  numeric(8,3),
  add column if not exists markup_revenda_abaixo_50 numeric(8,3);

comment on column public.toledo_precificacao_config.markup_revenda_acima_100 is
  'Markup % da tabela REVENDA, acima de 100 m. NULO = nao configurado: a tabela fica indisponivel na venda. Nunca usar 0 para dizer "sem markup" - 0 venderia pelo custo.';

commit;
