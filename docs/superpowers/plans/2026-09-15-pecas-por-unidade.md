# Peças vendidas por unidade — parafusos e cumieira

**Pedido (Rodrigo, 15/09/2026):** "'TABELA PARAFUSOS.xlsx' Sobe esses produtos tbm, o
valor de venda já é esse. Margem coloca 0% e mantem esses valores como finais. Sobe
tbm um produto chamado Cumieira (é o preço do m2 da telha simples) cada unidade. E
tbm é possivel colocar pintura eletrostática em ambas as faces (interno e externo)."

**Decisões dele (perguntas do mesmo dia):**
- Cumieira: preço calculado na hora, igual ao metro da Telha Simples (mesmo perfil,
  cor, tabela, faixa). A Simples tem 1,00 m de largura útil, então R$/m² = R$/m.
- Cumieira **gera ordem de produção** — precisa de receita (consumo por peça).
- Parafusos: **mesmo preço** nas três tabelas (com papel, sem papel, revenda).
- Parafusos e cumieira **baixam do estoque**. Cumieira baixa pelo consumo da OP
  (como a telha). Parafuso baixa na saída do pedido (carga EM_ROTA ou retirada).

## A ideia que segura a conta

Hoje todo o dinheiro é "valor × `quantidade_m`" (subtotal, desconto em reais, custo
congelado, preço cheio, margem do cartão). Um item por unidade guarda **a quantidade
de peças em `quantidade_m`** e ganha `unidade = 'UN'`. Com isso a conta de dinheiro
fica certa por construção; o que muda é o que se MOSTRA (m × un) e as SOMAS DE
METRAGEM, que passam a contar só `unidade = 'M'`.

No pedido, item por unidade NÃO ganha `toledo_medidas` (uma medida falsa de 1,00 m
chegaria na folha da fábrica). Guarda `quantidade_un`, e quem hoje soma medidas usa
`quantidadeDoItemDoPedido`.

## Tarefas

1. **Domínio `unidade-de-venda.ts`** (TDD): `unidadeDe`, `ehPorUnidade`,
   `validarQuantidadePecas`, `textoQuantidade`, `metragemTotal`,
   `quantidadeDoItemDoPedido`, `precoFixoDoProduto`, `consumoDeRevenda`.
2. **Migration 078**: `toledo_produtos.unidade_venda/preco_unitario/material_revenda_id`,
   tipos `CUMIEIRA` e `PARAFUSO`; `toledo_negocio_produtos.unidade`;
   `toledo_itens_pedido.unidade/quantidade_un` com check de coerência. Seed: 10
   materiais (OUTRO, un, custo de referência = preço, fora do preço), 10 parafusos,
   Cumieira (`matriz_tipo = 'TELHA SIMPLES'`, cores da Telha Simples).
3. **Catálogo e payload**: `catalogoProdutosCRM` expõe `unidadeVenda` e
   `precoUnitario`; `ProdutoNegocioPayload` ganha `unidade` e `quantidade_pecas`;
   `ProdutoNegocioRow` ganha `unidade`.
4. **Servidor do CRM** (`adicionar/editarProdutoNegocio`): item UN valida a
   quantidade; parafuso usa o preço do CADASTRO (ignora o payload), custo = custo do
   material; cumieira passa pela mesma `precoVigenteDoItem` com metros = peças.
   `definirTabelaPrecoNegocio`: parafuso não conta como "livre".
5. **Tela do negócio**: lista mostra "12 un × R$ 1,30/un"; formulário troca medidas
   por "Quantidade de peças"; parafuso sem cascata e com preço fixo; cumieira com
   perfil, cor e eletrostática nas faces "externa" e "interna"; rótulos "/peça".
6. **Espelho negócio → pedido** (`sincronizar-orcamento`): item UN entra no pedido
   com `quantidade_un`, sem medidas, área 0.
7. **Pedido**: `prepararItens` recusa peça por unidade (entra pelo CRM);
   `definirPrecoItemPedido` soma peças; detalhe mostra peças.
8. **Produção**: `gerarOrdensProducao` tira o parafuso (revenda) da OP; cumieira sem
   receita trava no gate (sem override: o gate de receita nunca teve), com receita
   consome receita × peças; OP de
   peça não herda a perfiladeira do perfil. Folha de produção e romaneio mostram
   "12 PEÇAS". Receita de produto por unidade diz "por peça".
9. **Estoque**: `baixarPecasDeRevenda(pedido)` idempotente por ref `SAIDA:<pedido>`,
   chamada na carga EM_ROTA e na retirada RETIRADO.
10. **Impresso e painéis**: coluna "Quantidade" ("30,50 m" / "12 un"), metragem total
    só de metro, desenho técnico só de telha; TV/visão geral não somam peça como metro.
11. **Cadastros › Produtos**: unidade de venda, preço por peça e material de estoque.
12. **Verificação**: suíte, tela, build, E2E com escrita real e limpeza, navegador,
    PDF do Chrome, deploy.
