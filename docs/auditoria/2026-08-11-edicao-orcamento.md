# Auditoria — edição de orçamento já criado (11/08/2026)

**Pergunta do Rodrigo:** "verifica se os orçamentos podem ser ALTERADOS, se
conseguimos mudar o produto ele atualiza..."

**Veredito em uma linha:** dá para editar um orçamento depois de criado —
medida, produto, adicionar/remover item — mas **trocar o produto de um item
NÃO recalcula o preço praticado**: o valor cobrado fica travado no produto
anterior, e nenhuma trava do sistema pega isso quando o preço velho fica
*acima* do mínimo do produto novo (o caso mais comum na prática, e o mais caro
de errar: cliente cobrado a mais silenciosamente, ou vendedora vendendo um
produto mais caro pelo preço do mais barato sem perceber).

## Como foi verificado

Leitura de código (`src/app/painel/crm/actions.ts`,
`src/app/painel/crm/sincronizar-orcamento.ts`,
`src/app/painel/crm/[id]/painel-negocio.tsx`) **mais** um teste de ponta a
ponta com escrita real no banco de produção:
`qa/edicao-orcamento.test.ts` (5 casos, todos passando, banco limpo depois —
confirmado por consulta pós-teste, zero registros `[QA-EDICAO]` restantes).

Rodar: `npx vitest run --config vitest.e2e.config.ts qa/edicao-orcamento.test.ts`

⚠️ **Limitação técnica, não de esforço:** `editarProdutoNegocio` e
`sincronizarOrcamentoDoNegocio` são `'use server'` e importam `@/lib/data`,
que importa `server-only` + `next/headers` (sessão de cookies). Fora do
runtime do Next isso nem resolve — confirmei empiricamente tentando importar
essas funções no teste: `Error: Cannot find package 'server-only'`. É a MESMA
limitação que `qa/passo-a-passo.test.ts` já documenta no próprio cabeçalho.
Por isso o teste reproduz, linha a linha, exatamente o que essas funções
fazem — usando as MESMAS funções de domínio que elas chamam
(`comprimentoTotal`, `subtotalProdutoCRM`, `composicaoDaTelha`,
`precoCalculado`, `validarPrecoPraticado`, `somaSubtotais`) — nunca uma cópia
da regra escrita à parte. O que isso não cobre: o clique em si (botão
desabilitado, guarda de tela). Ver seção final.

## Tabela — o que testei × resultado × evidência

| # | O que testei | Resultado | Evidência |
|---|---|---|---|
| 1 | Editar **medidas** de um item existente recalcula quantidade e subtotal | ✅ funciona | Teste 2: 12 m → 30 m, subtotal R$ 1.398,24 → R$ 3.495,60, batendo com `comprimentoTotal` + `subtotalProdutoCRM` |
| 2 | Trocar o **produto** de um item recalcula peso/faixa/ideal/mínimo (`preco_cheio`/`preco_piso`) | ✅ funciona (esses 2 campos) | Teste 3: `preco_cheio`/`preco_piso` recalculados corretamente para o produto novo (Simples: ideal R$ 51,37/m vs Termo R$ 119,22/m) |
| 3 | Trocar o **produto** de um item recalcula o **preço cobrado** (`preco_metro`/subtotal/total) | ❌ **NÃO recalcula** | Teste 3: preço ficou em R$ 116,52/m (da Termoacústica) mesmo depois de trocar para Simples (ideal R$ 51,37/m) — sobrepreço de R$ 1.954,50 no item |
| 4 | Trava do mínimo pega esse sobrepreço | ❌ não pega | `validarPrecoPraticado(116.52, 48.08)` → `ok: true` — a trava só barra preço **abaixo** do piso, nunca acima do ideal |
| 5 | Proposta impressa (desconto em R$) acusa o sobrepreço | ❌ não acusa | `descontoDoItem()` grampeia desconto negativo em zero — o cliente não vê nada de estranho na proposta |
| 6 | Adicionar item recalcula o total do orçamento | ✅ funciona | Teste 5: total foi de R$ 3.495,60 para R$ 5.643,40 com o segundo item |
| 7 | Remover item recalcula o total | ✅ funciona | Teste 5: total voltou para R$ 5.243,40 (bate com total − subtotal do item removido) |
| 8 | Editar depois que o pedido virou **liberado** (produção) — a trava funciona | ✅ funciona (aplicação) | Teste 4a: `UPDATE toledo_pedidos ... WHERE liberado_em IS NULL` afetou **0 linhas** pós-liberação — a mesma condição que `sincronizarOrcamentoDoNegocio` usa |
| 9 | Editar `toledo_negocio_produtos` depois de liberado é bloqueado **pelo banco** | ❌ não é bloqueado | Teste 4b: `PATCH toledo_negocio_produtos` foi aceito sem erro mesmo com o pedido já liberado — não há FK/trigger ligando as duas tabelas |
| 10 | O pedido/OP acompanha uma edição pós-liberação | ❌ não acompanha, e não avisa | Teste 4c: `toledo_pedidos.valor_total` e `toledo_itens_pedido.preco_m2` ficaram parados no valor antigo enquanto o CRM já mostrava outro preço — sem erro, sem aviso na tela |

## Achados, do mais grave ao menos grave

### 1. [GRAVE] Trocar o produto de um item em edição não atualiza o preço cobrado — e nada acusa

**Onde:** `src/app/painel/crm/[id]/painel-negocio.tsx` linhas 1186-1190 (tela)
e `src/app/painel/crm/actions.ts` linhas 604 e 660-661 (servidor).

**O que acontece:** ao abrir um item já orçado para editar, o campo de preço
vem pré-carregado com o **preço praticado do produto anterior**
(`painel-negocio.tsx:1006`, função `produtoParaInicial`). Ao trocar o produto
no `<select>`, `escolherProduto()` atualiza tipo/máquina/espessura/cores —
mas o comentário do próprio código diz por quê não mexe no preço:

```
// NÃO mexe no preço: quando a cascata resolve, o valor vem da tabela. Só
// preenche o preço legado quando não há tabela e o campo está vazio.
if (valor && valor !== ITEM_LIVRE && !preco.trim()) {
  if (item?.precoM2 != null) setPreco(String(item.precoM2))
}
```

Em edição o campo **nunca está vazio** (veio pré-carregado), então essa
condição nunca dispara. O servidor (`editarProdutoNegocio`, linha 604) lê
`payload.preco_metro` como veio — não deriva do produto. A única trava que
roda (linha 653) é `validarPrecoPraticado(preco, tab.piso)`, que só barra
preço **abaixo** do mínimo do produto novo — nunca acima do ideal.

**Cenário concreto (reproduzido no teste 3):** item vendido como Telha
Termoacústica, 30 m, R$ 116,52/m (subtotal R$ 3.495,60). Vendedora troca para
Telha Simples (ideal R$ 51,37/m, piso R$ 48,08/m) só para corrigir o tipo do
produto — o preço no campo continua R$ 116,52/m, que passa tranquilo na
trava do mínimo (116,52 > 48,08). Resultado gravado: produto = Simples, preço
cobrado = R$ 116,52/m — **R$ 65,15/m acima do ideal do produto que está
efetivamente no orçamento**, R$ 1.954,50 de sobrepreço nesse item sozinho.

**O que deveria acontecer:** ao trocar o produto de um item, o preço deveria
no mínimo ser **sinalizado como desatualizado** (ex.: campo limpo, ou aviso
"preço do produto anterior — confira") — hoje ele simplesmente permanece
como se nada tivesse mudado.

**Consequência prática:** funciona nos dois sentidos e os dois são ruins —
trocar para um produto **mais barato** deixa o preço velho (mais caro) alto
demais no ar (sobrecobrança, ninguém percebe); trocar para um produto **mais
caro** mantendo o preço velho (mais barato) faria a venda sair abaixo do
custo real do produto novo, e SE esse preço velho ainda estiver acima do
piso do produto caro, a trava também não pega (o piso do produto caro pode
ser exatamente o problema — precisa ser conferido caso a caso, mas o
mecanismo de proteção é o mesmo: só olha para baixo).

### 2. [MODERADO] A proposta impressa não acusa o sobrepreço

**Onde:** `src/domain/desconto-orcamento.ts` linhas 82-86 (`descontoDoItem`).

O "Desconto: R$ X" que aparece na proposta ao cliente é calculado como
`preco_cheio − preco_metro`, mas é **grampeado em zero quando o resultado é
negativo** ("vendeu ACIMA da tabela... não vira desconto negativo"). Isso é
correto para o caso legítimo (preço acima da tabela por decisão comercial),
mas tem o efeito colateral de esconder exatamente o cenário do Achado 1: o
item com preço "sobrando" do produto anterior não aparece destacado em lugar
nenhum da proposta — nem para o vendedor, nem para o cliente.

### 3. [MODERADO, por desenho — mas vale registrar] Trava de estado pós-liberação existe só em código de aplicação, não no banco

**Onde:** `src/app/painel/crm/sincronizar-orcamento.ts` linhas 96-99 (trava)
e ausência de qualquer FK/trigger entre `toledo_negocio_produtos` e
`toledo_pedidos`/`toledo_itens_pedido`.

Depois que o financeiro libera o pedido (`liberado_em` preenchido), a função
`sincronizarOrcamentoDoNegocio` para de reescrever o documento — isso É a
trava, e o teste confirma que ela funciona **quando o código passa por ela**
(0 linhas afetadas na tentativa de update condicional). O ponto de atenção é
que essa proteção não existe no banco: `toledo_negocio_produtos` aceita
qualquer `UPDATE`, liberado ou não, sem erro e sem aviso (teste 4b). Isso
significa: **enquanto todo caminho de escrita passar por
`editarProdutoNegocio`/`sincronizarOrcamentoDoNegocio`, está protegido** — mas
qualquer script, import em massa, correção manual via SQL, ou função futura
que grave direto em `toledo_negocio_produtos` sem chamar essa sincronização
vai criar uma divergência silenciosa entre o que o CRM mostra e o que a
fábrica está de fato produzindo, sem erro nenhum.

Isso NÃO é uma falha de lógica — é a decisão certa do ponto de vista de
"não reescrever o que já foi para produção". Mas como não há um segundo freio
(constraint, trigger, ou ao menos um campo `travado_em` na própria linha do
item), **o comportamento correto depende inteiramente de todo código futuro
lembrar de chamar a função certa**. Vale considerar travar
`toledo_negocio_produtos` também quando `negocio.pedido_id` aponta para um
pedido liberado (RLS/trigger de banco), como segunda camada.

### 4. [BAIXO] Nenhuma trava de etapa do funil impede edição

`editarProdutoNegocio` e `adicionarProdutoNegocio` checam só permissão de
papel (`guard()`) e dono do negócio (`ehDono()`) — não checam a etapa do
funil (`LEAD`/`NEGOCIACAO`/`VENDIDO`/`PERDIDO`). Isso é **coerente** com a
decisão registrada no código ("Funil e Orçamento são a mesma venda") e não é
um bug — é assim mesmo depois de "GANHO", contanto que o pedido não tenha
sido liberado ainda (Achado 3 cobre esse limite). Registro apenas para deixar
explícito: a única trava de estado real do sistema é `liberado_em`, não a
etapa do funil.

## O que NÃO consegui verificar, e por quê

- **O clique real na tela** (botão desabilitado, mensagem de erro exibida,
  comportamento do React em tempo real ao trocar o produto). As server
  actions ficam atrás de sessão (`cookies()` via `next/headers`), que só
  existe dentro de uma requisição real do Next — testei e confirmei que
  tentar importar essas funções fora desse contexto falha na hora
  (`Cannot find package 'server-only'`). Precisaria de login de teste
  (Playwright/Cypress) para cobrir isso — está fora do escopo desta auditoria
  e é a MESMA lacuna que `passo-a-passo.test.ts` já documentava.
- **Se existe alguma validação client-side extra** que bloqueie visualmente
  a troca de produto sem confirmar o preço — verifiquei o código-fonte do
  componente e não encontrei nenhuma, mas não posso garantir 100% sem rodar
  o browser de fato.
- **Itens com pintura eletrostática na troca de produto** — o achado 1 foi
  reproduzido sem pintura; o mecanismo (preço não deriva do produto) é o
  mesmo, mas não testei o caminho com `eletrostatica_superior/inferior`
  especificamente.

## Arquivos relevantes

- `src/app/painel/crm/actions.ts` — `editarProdutoNegocio()` L573-709,
  `precoVigenteDoItem()` L1087-1104
- `src/app/painel/crm/sincronizar-orcamento.ts` — `sincronizarOrcamentoDoNegocio()` L86-314 (trava em L96-99)
- `src/app/painel/crm/[id]/painel-negocio.tsx` — `escolherProduto()` L1149-1191, `produtoParaInicial()` L994-1025
- `src/domain/desconto-orcamento.ts` — `descontoDoItem()` L82-86
- `src/app/painel/pedidos/actions.ts` — `liberarPedido()` L608-705
- Teste: `qa/edicao-orcamento.test.ts`
