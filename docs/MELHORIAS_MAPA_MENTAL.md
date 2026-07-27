# Melhorias — Mapa Mental + Apresentação (Kaique / Jefferson / Rodrigo)

> **Origem:** mapa mental (7 prints) + gravação da apresentação de ~2h na Toledo Metais.
> **Data da consolidação:** 27/07/2026 · **Versão do sistema no momento:** v2.5
> **Regra:** nada aqui foi inventado. Cada item traz a origem (`[mapa]` / `[call]`) e o
> estado atual **verificado no código**. Onde falta informação do cliente, está marcado
> **⚠️ PENDENTE (input do Kaique)** — não implementar chutando.

---

## Princípio que apareceu na call (norteia tudo)

> "Todo orçamento tem que nascer de um lead no funil. Se ela não consegue fazer o
> orçamento sem lead, aí cria orçamento à toa — não faz sentido." — Kaique

**Regra de negócio:** não existe orçamento avulso. Origem única = negócio no CRM.
Isso já é o desenho atual do sistema (orçamento vive dentro do negócio). ✅ Confirmado.

> "Vai trabalhando os dois em conjunto: deu errinho, o Rodrigo manda print e a gente
> já vai alterando." — Kaique (rodagem em paralelo com o sistema antigo)

---

## 1. COMERCIAL / CRM

### 1.1 Campo de busca de cliente existente `[mapa]` `[call]`
- **Pedido:** ao criar lead com "cliente existente", buscar por **celular OU nome**,
  filtrando ao vivo conforme digita.
- **Hoje:** `src/app/painel/crm/board.tsx:548` — é um `<select>` simples com a lista
  inteira ("Escolha o cliente…"). Sem busca. Com a base real (centenas de clientes)
  vira lista impraticável.
- **Fazer:** combobox com busca server-side (nome + telefone normalizado), debounce.
- **Referência do próprio Rodrigo na call:** "fiz isso pra Ana, ela tem 300 pacientes,
  ficou muito bom."

### 1.2 Kanban do funil — etapa de LIBERAÇÃO FINANCEIRA `[mapa]` `[call]`
Esse é o item mais estruturante do mapa mental.

- **Pedido:** depois de chegar em **VENDIDO**, o pedido **não vai direto pro PCP**.
  Vai pro financeiro e aguarda **liberação**.
  - Card fica **AMARELO**, **sem volta**, com tag **"Aguardando liberação"** (sem coluna
    nova — Kaique: "se colocar mais um card fica muito card, melhor por tag e cor").
    ⚠️ **"sem volta" é literal do mapa**: uma vez nesse estado, o card **não pode ser
    arrastado de volta** para etapas anteriores do funil. Só sai pela liberação.
  - Liberado → card fica **VERDE**.
  - **Filtro** por essa tag (Aguardando / Liberado) — "o vendedor quer ver os que estão
    aguardando pra cobrar o financeiro liberar logo a produção".
  - Só **após a liberação** o pedido entra no **PENDENTE do Kanban do PCP**.
- **Quem libera:** financeiro (Natália, que confere os Pix), **Kaique** ou **Jefferson**.
- **Motivo (call):** "às vezes o cara manda o PDF fake. Cliente que compra e paga
  depois, ou está esperando cair na conta — não vou liberar a produção."
- **Hoje:** VENDIDO → pedido → `marcarPagamento`/`registrarPagamento` → PAGO dispara
  OP automaticamente. Não existe estado `AGUARDANDO_LIBERACAO` (grep: zero ocorrências).
  A liberação hoje é implícita no pagamento.
- **Fazer:** estado explícito de liberação + tag/cor + filtro + gate na cascata PAGO→OP.

### 1.3 Aviso de pendência de liberação `[mapa]`
- **Pedido:** aviso no **canto superior direito**: `PEDIDO XXXX PENDENTE DE LIBERAÇÃO`.
- **Visível só para:** financeiro, Kaique, Jefferson, ADM.
- **Motivo (call):** "pelo menos ninguém esquece e o cliente não fica nessa."
- **Hoje:** não existe.

### 1.4 Data máxima de entrega `[mapa]` `[call]`
- **Pedido:** campo **DATA MÁXIMA DE ENTREGA** lançado pelo **vendedor** na venda.
- **Semântica (Kaique):** *"não é previsão, é data máxima — você não pode passar do dia 15."*
  A previsão real quem dá é o PCP (ver 5.4).
- **Hoje:** não existe (`grep data_maxima` → zero). Existe `previsao_entrega` no pedido.
- **Fazer:** campo novo, distinto de `previsao_entrega`.
- ⚠️ **O mapa mental repete esse item em DOIS ramos** (Pedidos e PCP — ver 5.8).
  Não são dois campos: é **o mesmo campo**, que o comercial preenche e o **PCP precisa
  enxergar** na hora de programar (é o teto que ele não pode furar).

### 1.5 Tarefas — filtro por data `[mapa]` `[call]`
- **Pedido:** filtro de **DATA** na lista de tarefas ("pra não ficar muito atrasado").
- **Hoje:** `/painel/crm/tarefas` existe, filtro por vendedora existe; por data não.

### 1.6 Follow-up pós-entrega (D+3) `[mapa]` `[call]`
- **Pedido:** **3 dias após a ENTREGA**, gerar aviso/tarefa de follow-up com o cliente
  ("perguntar como foi, avaliar").
- **Hoje:** existe notificação **D+7 POS_ENTREGA** por WhatsApp (`api/notif/cron`).
  Não existe **tarefa interna** pro vendedor em D+3.
- **Fazer:** tarefa no CRM (não é a mesma coisa que a mensagem ao cliente).

### 1.7 Cadências — já atende `[call]`
- Kaique pediu "as automações que fizemos no Pipedrive". `/painel/comercial/cadencias`
  já cobre (passos por dia/canal, cadência por vendedora, padrão global). ✅ Existe.

### 1.8 Dois funis (lead novo × recorrente) — **decidido: NÃO fazer agora** `[call]`
- Kaique usa 2 partes do funil no Pipedrive. Perguntado se queria dois funis:
  *"acho que só um tá bom"*. **Fica como está.**

---

## 2. PRODUTOS / ORÇAMENTO (cascata de seleção)

Esta é a parte mais detalhada do mapa mental. Kaique: *"o que eu quero anotar é a lógica"*.

### 2.1 Cascata de filtros do produto `[mapa]` `[call]`
Ordem obrigatória de seleção:

```
1) MODELO DA TELHA
   └─ se TERMOACÚSTICA → EPS: 30mm ou 50mm   (só esses dois — "não tem outro")
   └─ se simples       → pula direto pra pintura

2) MODELO DE CHAPA: 0,40mm ou 0,50mm  → inferior e superior
   ⚠️ REGRA: 0,50mm NÃO TEM OPÇÃO PRÉ-PINTADA (💬 comentário do mapa)
      → se chapa = 0,50mm, o passo 3 NÃO oferece PP BRANCO / PP PRETO / PP CERÂMICA

3) PINTURA (independente por face)
   ├─ INTERNA
   │   ├─ PP: BRANCO
   │   ├─ PP: PRETO
   │   ├─ PP: CERÂMICA
   │   └─ ELETROSTÁTICA → abre TABELA DE CORES (cada cor tem um valor)
   └─ EXTERNA
       ├─ PP: BRANCO
       ├─ PP: PRETO
       ├─ PP: CERÂMICA
       └─ ELETROSTÁTICA → abre TABELA DE CORES (cada cor tem um valor)
```

- **Lógica do Kaique:** *"se selecionar eletrostática, aí abre o segundo campinho com as
  cores eletrostáticas. Porque daí vai sair 'pingadeira eletrostática laranja'."*
  E: *"se for cor interna PP branco, você já sabe que é pré-pintada. Acabou."* —
  ou seja, **o nome da opção já carrega a informação**, sem campo extra de "tipo".
- **Preço:** *"cada cor da eletrostática tem um valor"* e *"aqui no pré-pintado cada cor
  também tem um valor"*. **Os valores ficam no cadastro** — *"muda só no cadastro e sobe
  pro sistema inteiro"*.
- **Hoje:** `pintura_face` é **um único** enum `SUPERIOR | INFERIOR | ELETROSTATICA`
  (`app/painel/pedidos/tipos.ts:22`) + `pintura_cor` texto livre. Migration 019 já criou
  `cor_superior` / `cor_inferior` / `acabamento_forro` no item. **Não existe** tabela de
  cores com preço, nem cascata, nem separação PP × eletrostática por face.
- **Fazer:** modelar `toledo_cores` (tipo PP|ELETROSTATICA, nome, preço vigente) +
  refazer o seletor como cascata + preço puxado do cadastro.
- ⚠️ **A cascata tem DEPENDÊNCIA CRUZADA** (💬 comentário do mapa, 24/07/2026):
  > **"0.50mm não tem opção PRÉ PINTADA"**

  Ou seja: a **espessura da chapa restringe as opções de pintura**. Com 0,50mm o
  seletor só pode oferecer **eletrostática** (ou sem pintura) — as três opções PP
  (branco / preto / cerâmica) **não podem nem aparecer**. Isso torna a cascata uma
  máquina de estados de verdade, não quatro dropdowns independentes.
  ⚠️ **Confirmar com o Kaique:** vale para as duas faces (interna e externa)? E se as
  faces tiverem espessuras diferentes, cada uma segue a sua própria regra?
- ⚠️ **PENDENTE (input do Kaique):** a **tabela de cores real** (quais cores PP, quais
  cores eletrostáticas) e **o preço de cada uma**. Não inventar.

### 2.1.1 Travar valor mínimo do produto `[mapa 💬]` 🔴
- **Comentário literal (24/07/2026):**
  > *"Travar valores (não consegue digitar valor menor do cadastrado em PRODUTOS em
  > valor mínimo)"*
- **Pedido:** o produto passa a ter um **valor mínimo** cadastrado, e o orçamento
  **não deixa digitar abaixo dele**. Trava dura, não aviso.
- **Hoje — buraco confirmado no código:**
  - `toledo_tabela_preco.preco_m2` existe (001_nucleo.sql:61). **Não existe valor mínimo.**
  - O desconto é aplicado sem piso nenhum:
    `Math.min(Math.max(item.desconto_pct, 0), 100)` — [shared.ts:381](../src/app/painel/pedidos/shared.ts#L381).
    Aceita **até 100% de desconto**.
  - 🔴 **Pior:** o campo **"Alçada de desconto (%)"** já existe no cadastro da vendedora
    (`alcada_desconto_pct`, [vendedores/form.tsx:58](../src/app/painel/comercial/vendedores/form.tsx#L58)),
    aparece na listagem — **e não é verificado em lugar nenhum**. Hoje é decorativo:
    a vendedora com alçada de 5% pode dar 90% de desconto e o pedido passa.
- **Fazer:** (a) campo `valor_minimo` no produto/tabela de preço; (b) validação
  server-side no orçamento e no pedido; (c) **ligar a alçada que já está cadastrada** —
  desconto acima da alçada exige aprovação de quem tem alçada maior.
- ⚠️ **PENDENTE (input do Kaique):** os valores mínimos por produto. E a decisão: acima
  da alçada é **bloqueio duro** ou **pede aprovação**?

### 2.1.2 Foto do produto no orçamento `[mapa 💬]`
- **Comentário literal (24/07/2026):**
  > *"Ao selecionar produto no orçamento, adicionar uma FOTO do produto na frente
  > (imagem ilustrativa)"*
- **Pedido:** ao escolher o produto no orçamento, mostrar a **foto ilustrativa** ao lado.
- **Motivo:** reduz erro de seleção — quem monta o orçamento confere visualmente que
  escolheu o modelo certo de telha.
- **Hoje:** não existe campo de imagem em `toledo_produtos` (grep nas migrations: só
  `midia` em notificações).
- **Fazer:** campo de imagem no cadastro do produto + upload (bucket Storage, mesmo
  padrão do `toledo-notif`) + exibição no seletor do orçamento.
- ⚠️ **PENDENTE (input do Kaique):** as **fotos** de cada produto do catálogo.
- 💡 Encaixa junto do PDF de orçamento (2.5) — a mesma foto valoriza o documento
  que vai pro cliente.

### 2.2 Formatação de medida com 2 casas `[call]`
- **Pedido:** *"10 telhas de 5,4 — tem que colocar o zero no campo final pra não confundir
  a cabeça do pessoal lá na produção. 5,40."*
- **Fazer:** exibir sempre 2 casas decimais no comprimento (orçamento, pedido e PDF).

### 2.3 Conferir o cálculo de área `[call]` ⚠️
- Rodrigo, olhando a tela na call: *"eu acho que o cálculo também tô vendo que tá errado."*
  (no contexto de 10 telhas × 5,40, sem pingadeira).
- **Ação:** reproduzir o caso e conferir contra o golden test (`06 × 4,85 = 29,10 m²`).
  **Não é conclusão — é verificação a fazer.**

### 2.4 Pingadeira e remonte — **manter simples agora** `[call]`
- Remonte (esquerdo/direito, ordem de montagem do telhado) foi discutido a fundo e
  **adiado**: *"a parte de remonte é mais complexa… vamos por enquanto manter assim,
  pingadeira padrão."*
- Sobre valor: *"considera pelo maior — pingadeira de 20cm e telha de 3m, soma 3 e 20."*
- **Ideia levantada (não decidida):** alerta/observação de "telhado é meia-água ou duas
  águas" pra chegar destacado na produção.

### 2.5 PDF de ORÇAMENTO para o cliente `[call]`
- **Pedido:** *"gerar um pedidinho de orçamento bonitinho, com valor pro cara, condição e
  forma de pagamento."*
- **Hoje:** existe PDF **de produção** (sem valores, por regra de ouro) e romaneio do
  motorista. **Não existe** PDF de orçamento com valores.
- **Fazer:** documento novo, com valores, condição e forma de pagamento.

---

## 3. PEDIDOS

### 3.1 Pagamento tem que cair no financeiro `[mapa]` `[call]`
- **Pedido:** *"ajustar a questão do pagamento — tem que cair no financeiro para verificar
  o pagamento."* Comercial faz a proposta; **o financeiro confere quanto pagou de fato**.
- **Hoje:** o ledger existe (`toledo_pedido_pagamentos`, migration 017) e o form de
  registro está **dentro do pedido**. Falta o **fluxo/alerta pro financeiro conferir**.
- **Fazer:** fila de conferência no financeiro (liga com 1.2 e 6.1).

### 3.2 Taxa de cartão `[mapa]` `[call]`
- **Pedido:** quando a forma de pagamento/orçamento for **CARTÃO**, adicionar **TAXA**.
  Percentual **configurável em Configurações, editável pelo ADM**.
- **Hoje:** não existe (`grep taxa_cartao` → zero).
- ⚠️ **PENDENTE (input do Kaique):** o **percentual** (e se varia por parcelamento).

### 3.3 Numeração de folhas do pedido multi-modelo `[mapa]` `[call]`
- **Pedido:** pedido com N modelos vira N documentos numerados: `1/4`, `2/4`, `3/4`, `4/4`,
  **mantendo o mesmo número de pedido**.
- Kaique: *"se colocar só 'pedido' o cara não sabe quantos tem. Fica vago."*
- Ver detalhe da divisão em **4.1**.

---

## 4. PDF DE PRODUÇÃO

### 4.1 Uma folha por GRUPO DE PRODUÇÃO `[mapa]` `[call]`
- **Pedido literal do mapa:** *"1 folha pra cada Modelo de Telha (só esse PDF precisa ser
  dividido)"*.
- **Refinamento da call — o critério real é mais amplo que "modelo":**
  > "Qualquer coisa que não for do mesmo **grupo de produção** tem que ser dividido —
  > até cor. Um forro amadeirado e um forro branco: dois pedidos de produção."
  > "Trapézio 40 metade branco e metade preto: geram dois pedidos de produção."
  > "Quando a gente fala modelo aqui, é **modelo + cor**. **EPS também.**"
- **Exceção:** mesmo modelo e mesma cor, **só medidas diferentes** → **mesma folha**.
- **Motivo:** *"cada um vai pra uma máquina. Senão o mesmo pedido tem que sair de uma
  máquina e falta máquina."* E: *"o cara pega no aperto da produção do dia, esquece um,
  aí cai numa dessa: dois fretes, dois tudo."*
- **Escopo:** **só o PDF de produção** é dividido. Orçamento e carregamento não.
- **Alerta:** o pedido precisa avisar que tem N folhas de tipos diferentes.
- **Hoje:** `/pdf-producao/[id]` recebe o **pedido** e imprime **todos os itens numa folha**
  (`app/pdf-producao/[id]/page.tsx:196` — `.eq('pedido_id', pedido.id)`).
  A OP agrupa por **`tipo` do produto** apenas (`app/painel/pedidos/shared.ts:597`) —
  **não** por cor nem por EPS.
- **Fazer:** mudar a chave de agrupamento da OP e do PDF para `produto + cor + EPS`,
  numerar as folhas, e sinalizar no pedido.

### 4.2 Agrupar os PDFs de produção com as entregas `[mapa]`
- **Pedido:** depois, agrupar os PDFs de produção junto com as entregas — **mesmo quando
  o modelo for diferente**.
- ⚠️ Item curto no mapa, **pouco detalhado na call**. Confirmar a intenção antes de fazer.

---

## 5. PCP

### 5.1 Alerta de estoque mínimo `[mapa]` `[call]`
- **Pedido:** alerta de **estoque mínimo** para **ADM e pessoas do PCP**, configurável
  **por tipo de produto**.
- **Não bloqueia orçamento:** *"o orçamento é independente de qualquer coisa"* — o alerta
  entra na **venda / envio pra produção**, não no orçamento.
- **Hoje:** não existe (`grep estoque_minimo` → zero). Existe `/painel/estoque` e
  `/painel/estoque/capacidade`.

### 5.2 Numeração de pedido 1/4 no card `[mapa]`
- Ver 3.3 e 4.1 — o card do PCP mostra `1/4`, `2/4`…

### 5.3 Data prevista de entrega no card `[mapa]`
- **Pedido:** mostrar a **DATA PREVISTA DE ENTREGA** no card do Kanban do PCP.

### 5.4 Trava na transição PENDENTE → EM PRODUÇÃO `[mapa]` `[call]`
Item forte da call, muito específico:

- **Pedido:** ao mover o card de **PENDENTE → EM PRODUÇÃO**, quem é do PCP **tem que
  informar**:
  1. **QUAL DATA PREVISTA DE ENTREGA**
  2. **QUAL CAMINHÃO vai carregar**
- É **trava**: *"ela só manda pra produção quando ela tem a data prevista."*
- Kaique descrevendo o processo real: *"ela coloca um pedido que vai ser entregue na
  quarta-feira — quem vai na quarta? Pedido 234 é o Vital, pedido 56 é o Elton."*
- **Hoje:** `board.tsx:528` move direto pra `EM_PRODUCAO` sem pedir nada.
- **Consequência boa:** com data + caminhão definidos no PCP, a logística vira quase
  automática (ver 7.x).

### 5.5 Opção RETIRADA PELO CLIENTE `[mapa]`
- **Pedido:** ao selecionar o caminhão, ter a opção **RETIRADA PELO CLIENTE**.
- **Hoje:** não existe (`grep retirada` → zero).
- Contexto da call: retirada de cliente causa atrito real na fábrica (cliente chegando
  7h30 quando o combinado é a partir das 9h, alguém tem que parar pra acompanhar o
  carregamento). Registrar no sistema é o primeiro passo.

### 5.6 A data volta pro vendedor `[call]`
- **Pedido:** quando o PCP lança a data real, ela **aparece pro vendedor** no negócio/pedido.
- **Motivo:** *"o cliente tá falando com o vendedor; o vendedor entra na venda e tá lá:
  data de entrega programada."*
- **E vira mensagem ao cliente** — mas **só quando é data real**:
  > "Não pode ser previsto. Quando o PCP lança a data de produção, aí sim ele tem a data:
  > 'seu pedido vai ser entregue dia 27'."
- **Sequência de mensagens desenhada na call:**
  1. venda → *"seu pedido foi encaminhado para a produção"*
  2. PCP com data → *"a entrega está agendada para tal data"*
  3. logística → *"seu pedido está aguardando carregamento, a data está confirmada"*
- **Hoje:** existem os templates PRODUCAO / CARREGAMENTO / ROTA / PRE_ENTREGA / ENTREGUE /
  POS_ENTREGA_D7. Falta **injetar a data real** e ajustar os textos a essa sequência.
- **Antecedência:** a programação fecha **toda quarta-feira** para a semana seguinte →
  a vendedora sabe da data com ~7 dias de antecedência.

### 5.8 Data máxima de entrega visível no PCP `[mapa]`
- **Pedido literal do ramo PCP:** *"Adicionar um campo: DATA MÁXIMA DE ENTREGA"* —
  o mesmo item de 1.4, repetido de propósito no ramo do PCP.
- **Leitura:** o PCP precisa ver o **teto prometido pelo comercial** ao lançar a data
  prevista (5.4). É o par natural: *data máxima* (comercial, promessa) × *data prevista*
  (PCP, realidade). Se a prevista passar da máxima → deve alertar.
- **Hoje:** nenhuma das duas coisas existe.

### 5.7 Quem finaliza `[call]`
- Discussão: Celeste faz a programação; **Jairo** (produção) daria o **FINALIZADO**
  — *"ele pode vir no computador uma horinha e clicar finalizar no que realmente está
  pronto pra carregamento"*.
- **FINALIZADO ≠ ENTREGUE** — a entrega é da logística. ✅ Já é assim no sistema.
- **Ação:** conferir se o papel do Jairo tem acesso ao botão de finalizar.

---

## 6. FINANCEIRO

### 6.1 Alerta de confirmação de pagamento quando o pedido entra em LOGÍSTICA `[mapa]` `[call]`
- **Pedido:** quando os pedidos forem para **LOGÍSTICA**, fica um **ALERTA no financeiro**
  para **confirmar os pagamentos**.
- Kaique: *"todos esses pedidos vão ser entregues hoje e esses pagamentos têm que entrar."*
- **Hoje:** o Cockpit do Dono (v2.5) tem semáforo de alertas, mas não este gatilho.

### 6.2 Pop-up para o vendedor responsável `[mapa]` `[call]`
- **Pedido:** quando o pedido sai pra entrega, **pop-up para o vendedor responsável**
  (apenas ele): *"precisa receber o SALDO restante do PEDIDO XXXX, no valor de R$ Y"* —
  **com link clicável** pra abrir o pedido rápido.
- Kaique: *"tá saindo três entregas, uma de cada vendedora — cada uma só vê a dela."*
- **Hoje:** não existe.

### 6.3 Contas a receber: valor PAGO e SALDO `[mapa]` `[call]`
- **Texto literal do mapa:** *"Contas a receber: Aparecer o valor PAGO e **SALDO A PAGAR**.
  → Confirmação de pagamento, etc"*.
- **Leitura:** em tela de Contas a **Receber**, "saldo a pagar" é o saldo que **o cliente
  ainda tem a pagar** — ou seja, o **saldo a receber** da Toledo. Mesma coisa vista do
  outro lado do balcão. Se a intenção for outra, confirmar com o Kaique.
- **Pedido:** aparecer **valor PAGO** e **SALDO**, com **confirmação de pagamento**
  ali mesmo.
- **Hoje:** `/painel/financeiro/a-receber` (v1.6) já usa o **saldo real do ledger**,
  aging e DSO. Falta expor **pago × saldo lado a lado** e a **ação de confirmar**.
  🔎 Parcialmente pronto — é complemento, não módulo novo.

### 6.4 Fiscal — XML de nota por mês `[call]`
- **Pedido:** *"guardar o XML da nota, separado por mês — hoje é tudo manual."*
- **Hoje:** módulo fiscal não existe (estava previsto na Onda 2 do plano do Conselho).

---

## 7. LOGÍSTICA

### 7.1 Escolher pedidos E ordem de entrega `[mapa]` `[call]`
- **Pedido:** a pessoa escolhe os pedidos **e a ordem de entrega**.
- **Hoje:** `/painel/logistica/romaneios` monta a carga e existe `otimizarRotaRomaneio`
  (OSRM). Falta **reordenação manual** (a pessoa mandar na ordem).
- **Por quê a ordem manual importa (call):** a ordem é ditada pelo **carregamento**, não
  só pela rota — *"telha de 9m pra Jaguariúna e telha de 3m pra Campinas: a de 3m vai por
  cima, tenho que ir em Campinas primeiro. Não tem como fazer invertido."*

### 7.2 Romaneio agrupado por DATA PREVISTA `[mapa]`
- **Pedido:** agrupar romaneio **por data prevista**.
- **Hoje:** romaneio tem `data_prevista`, mas a listagem não agrupa por ela.

### 7.3 Formato de data por extenso `[mapa]`
- **Pedido:** data no formato **`QUINTA-FEIRA 21/07/26`**.
- **Hoje:** `romaneio-entrega/[id]/page.tsx:275` usa `fmtDataSo` (só a data).
- Item pequeno, alto valor de leitura pro motorista.

### 7.4 Capacidade do caminhão por comprimento `[call]`
- **Pedido:** o cadastro do veículo deve indicar o **comprimento máximo** que ele leva —
  *"esse caminhão cabe até 6m"*. Acima disso, vai pro outro caminhão.
- **Hoje:** o veículo tem peso, comprimento e **capacidade por produto (peças)**.
  ⚠️ Conferir se o `comprimento` cadastrado já é usado como **regra de alocação**.
- ⚠️ **PENDENTE (input do Kaique):** o limite real por veículo (ex.: Vital = até 6m).

### 7.5 Ordem de carregamento por peso/volume — **adiado** `[call]`
- Discutido longamente e **conscientemente deixado manual por enquanto**:
  > "A parte do carregamento é mais complexa… depende de volumetria, peso, tamanho.
  > No primeiro momento mantém a Celeste. Depois que crescer, aí sim."
- **Não implementar agora.** Registrado pra não se perder.

---

## 8. PRODUÇÃO INTERNA (EPS) — módulo novo que surgiu na call `[call]`

Não está no mapa mental. Surgiu na conversa e **Rodrigo reconheceu como novo**:
*"isso daí eu já nem imaginava — a gente tem um PCP que é produção pro cliente; seria
legal ter também uma produção interna."*

- **Problema real:** toda semana alguém confere manualmente quantos blocos de EPS existem,
  soma, e passa pro Kaique quanto falta comprar.
  > "Semana que vem eu preciso de 2.600 placas; ela me passou que tem só 1.000 em estoque,
  > então eu sei que tenho que comprar mais 2.000."
- **Pedido:** **relatório de necessidade** gerado a partir da programação da semana:
  quantas placas de EPS **30mm** e **50mm** precisam ser cortadas, e o que falta comprar.
- **Vira ordem de produção interna** (matéria-prima), não pedido de cliente.
- **Restrição de setup de máquina** (importante pro agrupamento do relatório):
  > "Você regula a máquina, desmonta a linha de fios pra cortar. Se corta dois pedidos e
  > volta, perde 40 minutos regulando de novo. Tem que cortar **por modelo**."
  → o relatório precisa **agrupar por modelo**, não por pedido.
- **Hoje:** nada disso existe.

---

## 9. TRANSVERSAL

### 9.1 LOG DE TUDO `[mapa]`
- **Pedido literal:** *"LOG DE TUDO — quem alterou, quem fez, etc."*
- **Hoje:** a tabela `toledo_auditoria` **existe** (migration 001: usuario_id, acao,
  entidade, antes, depois, ts) e é gravada em pontos-chave (`src/lib/data.ts:44`).
  **Não existe tela** pra consultar, e a cobertura não é universal.
- **Fazer:** (a) tela de consulta/filtro; (b) auditar a cobertura — garantir que toda
  ação de escrita passa pelo registro.

### 9.2 Configurações — cadastros que alimentam o sistema todo `[call]`
- Princípio do Kaique: *"deixo tudo no cadastro, daí muda só no cadastro e sobe pro
  sistema inteiro — tem atualização de preço, mudo só lá."*
- Aplica a: tabela de cores + preços (2.1), taxa de cartão (3.2), estoque mínimo (5.1),
  capacidade dos caminhões (7.4).
- Cadastro de máquinas: Kaique mencionou que **falta terminar** o preenchimento.
  ⚠️ **PENDENTE (input do Kaique).**

---

## Resumo — o que já existe × o que é novo

| # | Item | Estado hoje |
|---|------|-------------|
| 1.1 | Busca de cliente por nome/celular | ❌ select simples |
| 1.2 | Liberação financeira antes do PCP | ❌ novo (estruturante) |
| 1.3 | Aviso "pendente de liberação" | ❌ novo |
| 1.4 | Data máxima de entrega | ❌ novo |
| 1.5 | Filtro de data nas tarefas | ❌ novo |
| 1.6 | Follow-up D+3 pós-entrega | 🔶 existe WhatsApp D+7, falta tarefa |
| 1.7 | Cadências | ✅ pronto |
| 2.1 | Cascata modelo→chapa→EPS→pintura por face + tabela de cores com preço | ❌ novo (grande) |
| 2.1 | Regra: 0,50mm bloqueia pré-pintada | ❌ novo |
| 2.1.1 | Travar valor mínimo do produto | 🔴 **alçada existe e NÃO é verificada** |
| 2.1.2 | Foto ilustrativa do produto no orçamento | ❌ novo |
| 2.2 | Medida com 2 casas | ❌ ajuste |
| 2.3 | Conferir cálculo de área | 🔎 verificar |
| 2.5 | PDF de orçamento com valores | ❌ novo |
| 3.1 | Pagamento conferido pelo financeiro | 🔶 ledger existe, falta fluxo |
| 3.2 | Taxa de cartão configurável | ❌ novo |
| 3.3 / 4.1 | PDF de produção por grupo (modelo+cor+EPS) + numeração 1/4 | ❌ hoje agrupa só por tipo |
| 4.2 | Agrupar PDFs com as entregas | ⚠️ confirmar intenção |
| 5.1 | Alerta de estoque mínimo | ❌ novo |
| 5.3 | Data prevista no card do PCP | ❌ novo |
| 5.8 | Data máxima visível no PCP (+ alerta se estourar) | ❌ novo |
| 5.4 | Trava data + caminhão ao ir pra produção | ❌ novo (estruturante) |
| 5.5 | Retirada pelo cliente | ❌ novo |
| 5.6 | Data real volta pro vendedor + WhatsApp | 🔶 templates existem, falta data |
| 6.1 | Alerta financeiro na logística | ❌ novo |
| 6.2 | Pop-up de saldo pro vendedor | ❌ novo |
| 6.3 | Pago × saldo em contas a receber | 🔶 saldo existe, falta exibir/confirmar |
| 6.4 | Fiscal — XML por mês | ❌ novo |
| 7.1 | Ordem de entrega manual | 🔶 existe otimização, falta reordenar |
| 7.2 | Romaneio agrupado por data prevista | ❌ novo |
| 7.3 | Data por extenso | ❌ ajuste pequeno |
| 7.4 | Comprimento máximo por caminhão | 🔎 verificar uso |
| 8 | Produção interna de EPS + relatório de necessidade | ❌ novo (módulo) |
| 9.1 | Log de tudo (tela + cobertura) | 🔶 tabela existe, sem tela |

**Adiado por decisão explícita:** remonte esquerdo/direito (2.4), ordem de carregamento
automática por peso/volume (7.5), dois funis separados (1.8).

---

## ⚠️ Pendências de input do cliente (bloqueiam implementação)

1. **Tabela de cores** — quais cores PP, quais eletrostáticas, e **o preço de cada uma**.
2. **Valores mínimos por produto** — o piso que a vendedora não pode furar (2.1.1).
   \+ decidir: acima da alçada é **bloqueio duro** ou **pede aprovação**?
3. **Fotos dos produtos** — imagem ilustrativa de cada item do catálogo (2.1.2).
4. **Regra do 0,50mm** — confirmar se vale para as duas faces, e o que acontece quando
   as faces têm espessuras diferentes.
5. **Taxa de cartão** — percentual (e se varia por parcelamento).
6. **Estoque mínimo** — por tipo de produto.
7. **Capacidade dos caminhões** — comprimento máximo por veículo.
8. **Cadastro de máquinas** — Kaique disse que falta completar.

---

## ⚠️ O que os prints NÃO mostram (verificar no mapa original)

Os 9 prints foram lidos integralmente, nó por nó. Mas o próprio mapa sinaliza conteúdo
que **não aparece na imagem**:

1. ~~3 comentários fechados~~ ✅ **RESOLVIDO (27/07)** — Rodrigo abriu os três.
   Nenhum era detalhe: viraram os itens **2.1 (regra do 0,50mm)**, **2.1.1 (travar valor
   mínimo)** e **2.1.2 (foto do produto)**. O de valor mínimo destapou um defeito real
   no código (alçada de desconto não verificada).

2. **Frase cortada no ramo do funil:** *"Após chegar em VENDIDO, ir para Financeiro e
   aguardar **LIBERAÇÃO E CONFIRMAÇÃO DO**…"* — o texto termina em "DO" no print.
   Confirmação **do quê**? (do pagamento? do PIX? do comprovante?). Interpretei como
   confirmação do pagamento, com base na call — mas é interpretação, não leitura.

3. **Ramo-pai não identificado:** o print com *Tarefas / Data máxima / Taxa de cartão /
   Follow-up D+3* está cortado à esquerda — não dá pra ver de qual nó ele desce.
   Distribuí os 4 itens por afinidade (CRM / Pedidos). Se o pai for outro, a
   classificação muda (o conteúdo não).

4. **Espinha central truncada:** todos os prints mostram uma linha azul contínua à
   esquerda, indicando que são fragmentos de **um mapa maior**. Se houver ramo entre
   os fragmentos que não foi printado, ele não está aqui.

## Nota sobre a fonte

A transcrição da apresentação foi entregue truncada (limite de 50 mil caracteres). Os
últimos assuntos capturados foram configurações/cadastros e fiscal. **Se houver trecho
final não incluído, revisar este documento.** Trechos da gravação sobre manutenção de
máquina (painel elétrico, inversor de frequência, pintura de carenagem, normas NR) não
são escopo de software e foram deixados de fora de propósito.
