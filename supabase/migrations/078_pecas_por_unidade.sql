-- 078 — PEÇAS VENDIDAS POR UNIDADE: parafusos e cumieira (Rodrigo, 15/09/2026).
--
-- "Sobe esses produtos tbm, o valor de venda já é esse. Margem coloca 0% e mantem
-- esses valores como finais. Sobe tbm um produto chamado Cumieira (é o preço do m2
-- da telha simples) cada unidade. E tbm é possivel colocar pintura eletrostática em
-- ambas as faces (interno e externo)."
--
-- Decisões dele no mesmo dia: cumieira com preço do metro da Telha Simples,
-- calculado na hora; cumieira GERA ordem de produção; parafuso com o mesmo preço
-- nas três tabelas; os dois baixam do estoque.
--
-- Regra de leitura em `src/domain/unidade-de-venda.ts`.

-- ── Produto ──────────────────────────────────────────────────────────────────
alter table toledo_produtos drop constraint if exists toledo_produtos_tipo_check;
alter table toledo_produtos add constraint toledo_produtos_tipo_check
  check (tipo = any (array['TRAPEZIO_100','TRAPEZIO_25','TRAPEZIO_40','SANDUICHE','FORRO','OUTRO','CUMIEIRA','PARAFUSO']));

alter table toledo_produtos
  add column if not exists unidade_venda text not null default 'M',
  add column if not exists preco_unitario numeric(12,2),
  add column if not exists material_revenda_id uuid references toledo_materiais(id);

alter table toledo_produtos drop constraint if exists toledo_produtos_unidade_venda_check;
alter table toledo_produtos add constraint toledo_produtos_unidade_venda_check
  check (unidade_venda in ('M','UN'));
alter table toledo_produtos drop constraint if exists toledo_produtos_preco_unitario_check;
alter table toledo_produtos add constraint toledo_produtos_preco_unitario_check
  check (preco_unitario is null or preco_unitario > 0);
-- Preço fixo e material de revenda são coisa de PEÇA. Telha em metro com preço
-- fixo seria uma segunda origem de preço competindo com insumo × margem.
alter table toledo_produtos drop constraint if exists toledo_produtos_so_peca_tem_preco_fixo;
alter table toledo_produtos add constraint toledo_produtos_so_peca_tem_preco_fixo
  check (unidade_venda = 'UN' or (preco_unitario is null and material_revenda_id is null));

comment on column toledo_produtos.unidade_venda is
  'M = telha, vendida por metro linear. UN = peça (parafuso, cumieira), vendida por unidade.';
comment on column toledo_produtos.preco_unitario is
  'Preço FINAL por peça (parafuso): cheio e mínimo, igual nas três tabelas. Nulo na cumieira, que sai do metro da Telha Simples (matriz_tipo).';
comment on column toledo_produtos.material_revenda_id is
  'Peça de REVENDA: o material do estoque que baixa quando o pedido sai (carga em rota ou retirada). Nulo em peça fabricada — essa baixa pela OP.';

-- ── Item do orçamento ────────────────────────────────────────────────────────
alter table toledo_negocio_produtos add column if not exists unidade text not null default 'M';
alter table toledo_negocio_produtos drop constraint if exists toledo_negocio_produtos_unidade_check;
alter table toledo_negocio_produtos add constraint toledo_negocio_produtos_unidade_check
  check (unidade in ('M','UN'));
comment on column toledo_negocio_produtos.quantidade_m is
  'Quantidade faturável: metros lineares quando unidade = M; PEÇAS quando unidade = UN. Todo valor do item é preço × esta coluna.';

-- ── Item do pedido ───────────────────────────────────────────────────────────
alter table toledo_itens_pedido
  add column if not exists unidade text not null default 'M',
  add column if not exists quantidade_un integer;
alter table toledo_itens_pedido drop constraint if exists toledo_itens_pedido_unidade_check;
alter table toledo_itens_pedido add constraint toledo_itens_pedido_unidade_check
  check (unidade in ('M','UN'));
-- Peça tem quantidade de peças; telha não. Sem isto, uma peça sem quantidade
-- viraria item de valor zero sem ninguém ver.
alter table toledo_itens_pedido drop constraint if exists toledo_itens_pedido_quantidade_un_coerente;
alter table toledo_itens_pedido add constraint toledo_itens_pedido_quantidade_un_coerente
  check ((unidade = 'UN') = (quantidade_un is not null) and (quantidade_un is null or quantidade_un > 0));
comment on column toledo_itens_pedido.quantidade_un is
  'Peças do item quando unidade = UN. Peça não tem toledo_medidas: uma medida falsa de 1 m chegaria à folha da fábrica.';

-- ⚠️ OS PRODUTOS NASCEM INATIVOS. O sistema no ar antes deste deploy não sabe
-- vender por peça: ativos, eles apareceriam para as vendedoras como telha em
-- metro. A 079 ativa depois que o código novo estiver publicado.

-- ── Seed: os 10 parafusos da planilha "TABELA PARAFUSOS.xlsx" ────────────────
-- Material de estoque (categoria OUTRO, em unidade) com custo de referência =
-- preço de venda: "margem 0%". `usa_no_preco = false`: parafuso não entra na
-- composição da telha. Estoque começa em zero — a entrada é do Kaique.
with planilha(nome, preco) as (
  values
    ('PARAFUSO AUTO BROCANTE 3/4" COMUM (12X3/4) CBÇ SEXT.', 0.47),
    ('PARAFUSO AUTOBROCANTE 2 3/4" MADEIRA TERMO - 7 CM', 1.30),
    ('PARAFUSO AUTOBROCANTE 2" TERMO FERRO (12X2) CBÇ SEXT', 0.92),
    ('PARAFUSO AUTOBROCANTE 3" - 7,5 CM', 1.42),
    ('PARAFUSO AUTOBROCANTE 4" FIXAÇÃO FERRO - CBÇ 5/16', 1.83),
    ('PARAFUSO AUTOBROCANTE 4" FIXAÇÃO MADEIRA - CBÇ 5/16', 1.80),
    ('PARAFUSO AUTOBROCANTE 5" CBÇ 5/16', 1.83),
    ('PARAFUSO AUTOBROCANTE 5" FIXAÇÃO FERRO - CBÇ 5/16', 1.89),
    ('PARAFUSO AUTOBROCANTE COSTURA (14X7/8) CBÇ SEXT', 0.43),
    ('PARAFUSO MADEIRA 1 1/2 CÇ 5/16 PARA TELHA SIMPLES - 4 CM', 0.96)
),
materiais as (
  insert into toledo_materiais (nome, categoria, unidade, custo_referencia, estoque_atual, usa_no_preco, ativo)
  select p.nome, 'OUTRO', 'un', p.preco, 0, false, true
  from planilha p
  where not exists (select 1 from toledo_materiais m where m.nome = p.nome)
  returning id, nome
)
insert into toledo_produtos (nome, tipo, largura_util_m, comprimento_max_m, atributos, ativo, unidade_venda, preco_unitario, material_revenda_id)
select p.nome, 'PARAFUSO', 0, 0, '{"cores": [], "isolantes": [], "semi": false}'::jsonb, false, 'UN', p.preco, m.id
from planilha p
join materiais m on m.nome = p.nome
where not exists (select 1 from toledo_produtos x where x.nome = p.nome);

-- ── Seed: Cumieira ───────────────────────────────────────────────────────────
-- Peça fabricada, preço do metro da Telha Simples (`matriz_tipo`), com as mesmas
-- cores. Sem preço fixo e sem material de revenda: o estoque baixa pela OP, pela
-- receita que o Kaique cadastrar (consumo por peça).
insert into toledo_produtos (nome, tipo, largura_util_m, comprimento_max_m, atributos, ativo, matriz_tipo, unidade_venda)
select 'Cumieira', 'CUMIEIRA', 0, 0,
       coalesce((select atributos from toledo_produtos where matriz_tipo = 'TELHA SIMPLES' and ativo order by created_at limit 1),
                '{"cores": [], "isolantes": [], "semi": false}'::jsonb),
       false, 'TELHA SIMPLES', 'UN'
where not exists (select 1 from toledo_produtos where nome = 'Cumieira');
