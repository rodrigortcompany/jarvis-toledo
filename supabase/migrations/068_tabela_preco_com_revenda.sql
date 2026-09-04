-- A TABELA DE PREÇO VIRA UM CAMPO DE TRÊS ESTADOS
--
-- A migration 067 criou o markup de REVENDA. Faltava como DIZER, numa venda,
-- que ela usa essa tabela: `com_nf` é boolean e comporta dois estados, não três.
--
-- 🔴 `com_nf` NÃO FOI SUBSTITUÍDO, E ISSO É DE PROPÓSITO.
--
-- Revenda emite nota — quem revende é lojista, e lojista precisa do documento
-- para creditar o imposto na entrada. Então em REVENDA o `com_nf` continua TRUE,
-- e os 40 pontos do código que perguntam "esta venda tem nota?" seguem
-- respondendo certo sem nenhuma alteração. O campo novo responde outra pergunta:
-- QUAL tabela precifica.
--
-- Trocar o boolean por um enum em 8 arquivos de uma vez era o caminho mais
-- limpo no papel e o mais arriscado na prática — `com_nf` decide emissão de
-- nota, impresso e conferência de preço.
--
-- ⚠️ NULO = COM_NF, para registro anterior a esta migration. As linhas
-- existentes foram preenchidas a partir do `com_nf` que já tinham.
--
-- ROLLBACK: dropar as duas colunas e as duas constraints.

begin;

alter table public.toledo_negocios
  add column if not exists tabela_preco text;
alter table public.toledo_negocio_produtos
  add column if not exists tabela_preco text;

update public.toledo_negocios
   set tabela_preco = case when com_nf is false then 'SEM_NF' else 'COM_NF' end
 where tabela_preco is null;
update public.toledo_negocio_produtos
   set tabela_preco = case when com_nf is false then 'SEM_NF' else 'COM_NF' end
 where tabela_preco is null;

alter table public.toledo_negocios
  drop constraint if exists toledo_negocios_tabela_preco_valida;
alter table public.toledo_negocios
  add constraint toledo_negocios_tabela_preco_valida
  check (tabela_preco is null or tabela_preco in ('COM_NF','SEM_NF','REVENDA'));

alter table public.toledo_negocio_produtos
  drop constraint if exists toledo_negocio_produtos_tabela_preco_valida;
alter table public.toledo_negocio_produtos
  add constraint toledo_negocio_produtos_tabela_preco_valida
  check (tabela_preco is null or tabela_preco in ('COM_NF','SEM_NF','REVENDA'));

comment on column public.toledo_negocios.tabela_preco is
  'Qual das TRES tabelas precifica esta venda: COM_NF, SEM_NF ou REVENDA. `com_nf` continua valendo e permanece TRUE em REVENDA - revenda emite nota. Nulo = registro anterior a migration 068, tratado como COM_NF.';

commit;
