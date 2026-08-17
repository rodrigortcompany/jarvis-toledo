# Auditoria — O preço do sistema é o mesmo da planilha?

**Data:** 2026-08-17
**Pergunta que originou:** *"analise se os preços da planilha vão ser o MESMO do
sistema, analise 100 variações de teste. Pra não haver ERRO ALGUM!"* (Rodrigo)
**Escopo:** Toledo OS × planilha **"Precificação 2026"** (a planilha do Kaique).
**Amostra:** **437 produtos** na planilha; **353 efetivamente comparados** — 3,5
vezes as 100 variações pedidas (os outros 84 são TELHA TERMOPIR, descontinuada
— ver seção 1). Copiados célula a célula, sem recálculo. De cada produto
comparado saem vários números, então no total foram **2.824 comparações** (706
de custo + 2.118 de preço).
**Método:** o sistema foi obrigado a calcular cada produto usando o motor de
verdade, o mesmo que roda quando a vendedora monta um orçamento, com os custos
de insumo e as margens lidos do banco de produção. Depois cada número foi
comparado com o número correspondente da planilha.
**Comando:** `npx vitest run --config vitest.e2e.config.ts qa/precos-vs-planilha.test.ts`
**Nada foi alterado.** Esta auditoria só mede. Nenhum preço, margem, custo ou
cadastro foi tocado — nem no sistema, nem na planilha.
**Escopo de preço:** esta auditoria comparou apenas o preço **cheio** (o
"preço de tabela"). O **piso** (o mínimo permitido no desconto) não tem coluna
correspondente na planilha, então não foi comparado.

---

## Veredito, em três frases

1. **O CUSTO está certo: 99,7% (704 de 706).** O sistema calcula o custo de
   fabricação praticamente idêntico ao da planilha. Sobra **um único produto**
   com diferença, e a causa é conhecida.
2. **O PREÇO bate em 78,0% (1.653 de 2.118).** Onde ele não bate, **não é erro
   de conta do sistema** — é uma diferença de *desenho*: a planilha usa um
   multiplicador de lucro **diferente para cada tipo de telha**, e o sistema usa
   **um só para o catálogo inteiro**.
3. **O tipo que a Toledo mais vende — TELHA TERMO, 218 dos 353 produtos — bate
   em 99,5%.** O sistema foi calibrado nele. Os outros três tipos saem **mais
   baratos** que a planilha, entre 5% e 10%.

**Traduzindo:** não existe erro escondido de cálculo. Existe **uma decisão de
margem que ainda não foi tomada** — e ela vale de R$ 430 a R$ 790 a cada 100
metros vendidos nos tipos que não são Telha Termo.

---

## 1. O que foi conferido, e o que ficou de fora

| | Quantidade |
|---|---|
| Produtos na planilha | 437 |
| **Fora do alcance** — TELHA TERMOPIR (a Toledo parou de fabricar; o sistema não calcula mais esse tipo) | 84 |
| Produtos com insumo faltando no cadastro | **0** |
| **Produtos efetivamente comparados** | **353** |

De cada produto comparado saíram:

- **2 custos** — com nota e sem nota (quando existe o par sem nota).
- **até 6 preços** — 3 faixas de metragem (acima de 100 m · de 50 a 100 m ·
  abaixo de 50 m) × 2 tabelas (com nota e sem nota).

Total: **706 comparações de custo + 2.118 de preço**.

> **Sobre os 84 de TERMOPIR:** não são divergência, são produto que a Toledo não
> vende. **Confirmado pelo Kaique em 17/08/2026: "Termopir ainda não vendemos".**
> O sistema nem tenta calcular, e está certo assim. Se um dia a fabricação
> começar, essa parte da planilha precisa entrar no sistema junto — hoje ela não
> está coberta por nada.

> **Sobre a coluna "Preço Revenda":** a aba ITENS tem, além das duas tabelas
> conferidas, a coluna 17 "Multiplicador" (1,3) e a coluna 18 "Preço Revenda"
> (R$ 35,72 na primeira linha) — e o workbook tem uma aba separada "TABELA
> VENDEDORES". Essa terceira tabela de preço **não foi conferida** nesta
> auditoria e não tem contraparte no sistema, que só tem `COM_NF` e `SEM_NF`.

**Nenhum produto ficou de fora por falta de cadastro.** Os 353 tinham todos os
insumos cadastrados e composição completa. Isso é um resultado por si só: o
cadastro de insumos está inteiro para tudo que a planilha cobre.

---

## 2. O custo de fabricação: 704 de 706 (99,7%)

O custo é a base de tudo — se ele estiver errado, o preço erra junto. Ele está
certo.

**A única exceção, 2 comparações de 706:**

| Produto | Planilha | Sistema | Diferença |
|---|---|---|---|
| TELHA TERMO TM100/952 30 mm – Natural 2 lados 0,50 (linha 191) | R$ 75,56 (com NF) | R$ 77,49 | +2,55% |
| " | R$ 86,96 (sem NF) | R$ 89,52 | +2,94% |

**Por quê:** a máquina TM100 usa um EPS trapezoidal próprio, mais caro
(R$ 11,21) do que o EPS comum de 30 mm (R$ 8,73). O sistema aplica essa troca
sempre — é regra escrita e comentada no código, com a justificativa de que "se a
troca não acontecer, toda telha termo de TM100 sai subfaturada". **Nessa linha
específica, a planilha usou o EPS comum.** A conta foi refeita à mão dos dois
lados e fecha dígito a dígito: trocando o EPS na conta manual, chega-se
exatamente no número da planilha.

É a **única** linha de TM100 com 30 mm na planilha, então não dá para saber pela
amostra se foi a planilha que esqueceu essa célula ou se existe um motivo de
negócio. → **Pergunta 1 para o Kaique**, no fim deste documento.

---

## 3. O preço: 1.653 de 2.118 (78,0%)

```
bateram .................................. 1.653 (78,0%)
divergem por centavos (arredondamento) ....... 0 (0,0%)
divergem de verdade ........................ 465 (22,0%)
```

**Zero divergências por arredondamento.** Isso importa: significa que a
divergência de 22% não é ruído de centavo, é diferença real de valor. Os 465
casos são todos acima de R$ 0,05 — na prática, entre R$ 3,58 e R$ 13,13 por
metro.

**Olhando por produto em vez de por comparação:**

| | SKUs |
|---|---|
| Produtos que batem em **todas** as comparações | **218 de 353 (61,8%)** |
| Produtos com alguma divergência | 135 de 353 (38,2%) |

### Onde bate e onde não bate

| Tipo de telha | Tabela | Batem | Diferença média |
|---|---|---|---|
| **TELHA TERMO** | com NF | **651/654 (99,5%)** | +2,55% (1 produto) |
| **TELHA TERMO** | sem NF | **648/654 (99,1%)** | +5,32% (2 produtos) |
| **TELHA SIMPLES** | sem NF | **135/135 (100%)** | — |
| TELHA SIMPLES | com NF | 6/135 (4,4%) | **−7,69%** |
| **TELHA TERMOFORRO** | sem NF | **213/216 (98,6%)** | +3,70% (1 produto) |
| TELHA TERMOFORRO | com NF | 0/216 (0%) | **−5,30%** |
| TELHA SEMI TERMO | com NF | 0/54 (0%) | **−10,00%** |
| TELHA SEMI TERMO | sem NF | 0/54 (0%) | **−6,67%** |

O desenho salta aos olhos: **onde diverge, diverge por tipo inteiro, sempre na
mesma porcentagem.** Não é aleatório. Não é bug. É um padrão.

---

## 4. Por que diverge: a planilha tem um multiplicador por tipo, o sistema tem um só

Esta é a causa raiz de **453 das 465 divergências (97,4%)**. As outras 12
(2,6%) são linhas soltas da planilha, e estão na seção 6.

### Como a planilha faz o preço

```
preço com nota  =  custo com nota  ×  multiplicador do tipo  ×  1,05
preço sem nota  =  custo sem nota  ×  multiplicador do tipo
```

E o multiplicador **muda conforme o tipo de telha**:

| Tipo de telha | Multiplicador na planilha (com nota) | Multiplicador (sem nota) |
|---|---|---|
| **TELHA TERMO** (218 produtos) | **1,80** | **1,40** |
| TELHA TERMOFORRO (72 produtos) | 1,90 | 1,40 |
| TELHA SIMPLES (45 produtos) | 1,95 | 1,40 |
| TELHA SEMI TERMO (18 produtos) | 2,00 | **1,50** |

### Como o sistema faz o preço

O sistema tem **seis números só** — três faixas de metragem × duas tabelas — e
eles valem para o catálogo inteiro, sem distinguir tipo de telha:

| | Acima de 100 m | De 50 a 100 m | Abaixo de 50 m |
|---|---|---|---|
| Com nota | +89% (×1,89) | +117,35% (×2,1735) | +145,7% (×2,457) |
| Sem nota | +40% (×1,40) | +61% (×1,61) | +82% (×1,82) |

Repare: **1,89 = 1,80 × 1,05** — exatamente o multiplicador da TELHA TERMO com o
fator 1,05 já embutido. **O sistema foi calibrado na Telha Termo**, que é o tipo
majoritário (218 dos 353 produtos, 62% do catálogo comparado). Por isso a Termo
bate em 99% e os outros três não.

**A conta da diferença é aritmética simples e fecha em cima do centavo:**

| Tipo | Planilha ÷ sistema | Diferença medida |
|---|---|---|
| TELHA SEMI TERMO com NF | 1,80 ÷ 2,00 = 0,900 | **−10,00%** ✓ |
| TELHA SIMPLES com NF | 1,80 ÷ 1,95 = 0,923 | **−7,69%** ✓ |
| TELHA SEMI TERMO sem NF | 1,40 ÷ 1,50 = 0,933 | **−6,67%** ✓ |
| TELHA TERMOFORRO com NF | 1,80 ÷ 1,90 = 0,947 | **−5,26%** ✓ |

Cada porcentagem prevista pela conta é exatamente a porcentagem medida nas 2.118
comparações. **Não sobra nada por explicar.**

### O que NÃO diverge (e isso vale registrar)

Três coisas foram conferidas nos 353 produtos e são **idênticas** entre planilha
e sistema:

1. **A escada das faixas de metragem.** Nos dois, o preço de 50 a 100 m é
   **×1,15** o de acima de 100 m, e o abaixo de 50 m é **×1,30**. Nos dois
   lados, nas duas tabelas, nos 353 produtos, sem uma única exceção.
2. **O fator 1,05 do preço com nota.** Uniforme nos 353 produtos da planilha, e
   já embutido nos números do sistema.
3. **A base de cada tabela.** Com nota parte do custo líquido (com crédito de
   imposto), sem nota parte do custo bruto. Igual nos dois.

Ou seja: **a única peça que separa o sistema da planilha é o multiplicador
base.** Todo o resto da mecânica de preço já está reproduzido.

---

## 5. Quanto isso vale em dinheiro

Preço médio dos produtos de cada tipo, na faixa **acima de 100 m** (a faixa dos
pedidos grandes):

| Tipo | Tabela | SKUs | Planilha | Sistema | Diferença | **A cada 100 m vendidos** |
|---|---|---|---|---|---|---|
| TELHA SEMI TERMO | com NF | 18 | R$ 78,91/m | R$ 71,02/m | −R$ 7,89/m (−10,00%) | **−R$ 789** |
| TELHA TERMOFORRO | com NF | 72 | R$ 147,05/m | R$ 139,26/m | −R$ 7,78/m (−5,29%) | **−R$ 778** |
| TELHA SEMI TERMO | sem NF | 18 | R$ 66,83/m | R$ 62,37/m | −R$ 4,46/m (−6,67%) | **−R$ 446** |
| TELHA SIMPLES | com NF | 45 | R$ 58,08/m | R$ 53,76/m | −R$ 4,32/m (−7,44%) | **−R$ 432** |
| TELHA SIMPLES | sem NF | 45 | R$ 45,42/m | R$ 45,42/m | R$ 0,00 | R$ 0 |
| TELHA TERMO | com NF | 218 | R$ 128,08/m | R$ 128,09/m | +R$ 0,02/m | +R$ 2 |
| TELHA TERMO | sem NF | 218 | R$ 111,28/m | R$ 111,33/m | +R$ 0,05/m | +R$ 5 |
| TELHA TERMOFORRO | sem NF | 72 | R$ 122,31/m | R$ 122,37/m | +R$ 0,06/m | +R$ 6 |

**Sinal negativo = o sistema cobra menos que a planilha.**

> ⚠️ **Estas médias são sobre TODOS os produtos do tipo**, inclusive os que
> batem — por isso não são idênticas às porcentagens da seção 3, que são médias
> só dos que divergem. Exemplo: TELHA TERMO com nota aparece aqui como
> +R$ 0,02/m porque 217 dos 218 produtos batem e só 1 diverge em +2,55%; TELHA
> SIMPLES com nota aparece como −7,44% aqui e −7,69% lá porque 2 dos 45 batem.

Nas faixas menores a diferença cresce, porque a mesma porcentagem incide sobre um
preço maior. **Esta tabela usa a mesma base da seção 3 — média só dos SKUs que
divergem** (diferente da tabela da seção anterior, que é média de TODOS os
SKUs do tipo). É por isso que SIMPLES · com NF aparece aqui como −R$ 4,52/m e
não os −R$ 4,32/m de lá: 43 dos 45 SKUs do tipo divergem, então a média muda de
base (4,32 × 45/43 = 4,52). Nas outras três linhas os números batem com a
tabela anterior porque ali 100% dos SKUs divergem — não há base "todos" versus
"só divergentes" para distinguir.

| Tipo · tabela | Acima de 100 m | De 50 a 100 m | Abaixo de 50 m |
|---|---|---|---|
| SEMI TERMO · com NF | −R$ 7,89/m | −R$ 9,07/m | −R$ 10,26/m |
| TERMOFORRO · com NF | −R$ 7,78/m | −R$ 8,95/m | −R$ 10,12/m |
| SIMPLES · com NF | −R$ 4,52/m | −R$ 5,20/m | −R$ 5,88/m |
| SEMI TERMO · sem NF | −R$ 4,46/m | −R$ 5,12/m | −R$ 5,79/m |

A maior diferença individual medida foi **R$ 13,13 por metro** (um TERMOFORRO
com nota, abaixo de 50 m).

> **Ressalva honesta:** essas médias são **por produto do catálogo**, não
> ponderadas pelo que a Toledo realmente vende. Esta auditoria não mediu o mix de
> vendas — para saber o impacto real no faturamento seria preciso cruzar com o
> histórico de pedidos, o que não foi feito aqui. O que está medido é: **para
> cada metro vendido de um produto desses tipos, essa é a diferença.**

---

## 6. Os pontos isolados da planilha (coisa diferente da anterior)

As linhas citadas nesta seção (e em todo o documento) são números de linha da
aba **ITENS** da planilha — o workbook tem 6 abas ao todo.

Além da divergência estrutural, a varredura encontrou **6 linhas da planilha que
fogem do padrão da própria planilha**: 5 com multiplicador diferente do resto do
tipo delas, e 1 com o insumo trocado. São de outra natureza: não é desenho de
margem, é célula solta.

Destas, **3 linhas geram as 12 divergências pontuais** (191, 83 e 222); as
outras 3 não geram divergência nova, mas viram pergunta do mesmo jeito.

| Linha | Produto | O que tem de diferente | Efeito |
|---|---|---|---|
| **191** | TELHA TERMO TM100/952 30 mm – Natural 2 lados 0,50 | Usa o EPS comum (R$ 8,73) onde o sistema usa o EPS próprio do TM100 (R$ 11,21) | 2 divergências de custo + 6 de preço; sistema +2,55% a +2,94% |
| **83** | TELHA TERMO TM25/1020 30 mm – Natural 2 lados | Multiplicador **sem nota 1,3**, enquanto as outras **217** Telha Termo usam 1,4 | 3 divergências; sistema +7,69% |
| **222** | TELHA TERMOFORRO TM40/980 50 mm – Branco Interno / Preto Externo | Multiplicador **sem nota 1,35**, enquanto os outros 71 TERMOFORRO usam 1,4 | 3 divergências; sistema +3,70% |
| **58** | TELHA TERMOFORRO TM40/980 30 mm – Branco Interno / Natural Externo | Multiplicador **com nota 1,95**, enquanto os outros 71 usam 1,9 | encoberto pela divergência estrutural do tipo |
| **2 e 13** | TELHA SIMPLES TM25/1020 e TM40/980 – Natural 0,40 | Multiplicador **com nota 1,8**, enquanto as outras 43 Telha Simples usam 1,95 | são justamente as **2 únicas** Telha Simples com nota que batem com o sistema |

**A linha 83 é, de fato, a primeira linha do bloco TELHA TERMO na planilha** (o
bloco começa exatamente ali) — tem cara de resquício de um multiplicador
anterior, que ficou para trás quando o resto do catálogo foi padronizado.

**A linha 222 não tem essa mesma explicação.** TELHA TERMOFORRO ocupa as
linhas 47 a 245 da planilha, e o bloco de 50 mm dentro dela começa na linha
210 — a 222 está no meio desse bloco, não na abertura. A leitura posicional
que vale para a 83 não se sustenta para a 222; por que ela é diferente das
outras 71 TERMOFORRO segue sem explicação estrutural.

De qualquer forma, isso é leitura, não medição: só o Kaique pode confirmar.

**As linhas 2 e 13 merecem atenção especial:** não são só "fora do padrão do
tipo" — elas usam multiplicador de bobina Natural 0,40, e existem outras 3 Telha
Simples de bobina Natural na planilha (linhas 24, 35 e 46) que usam 1,95. Ou
seja, **nem por tipo nem por bobina elas se explicam.** É inconsistência dentro
da própria planilha.

---

## 7. As duas coisas são diferentes e pedem decisões diferentes

Vale separar bem, porque misturar leva a consertar a coisa errada:

| | **Divergência estrutural** | **Ponto isolado de cadastro** |
|---|---|---|
| O que é | O sistema tem uma margem só; a planilha tem uma por tipo | Célula solta da planilha fora do padrão dela mesma |
| Tamanho | 453 de 465 divergências (97,4%) | 12 de 465 (2,6%) |
| Atinge | 3 tipos inteiros: SIMPLES, SEMI TERMO, TERMOFORRO | 6 linhas específicas (3 delas geram as 12 divergências) |
| De quem é o erro | **De ninguém.** As duas contas estão certas, partem de premissas diferentes | Provavelmente da planilha — mas só o Kaique confirma |
| Quem decide | **Rodrigo** (é decisão de produto/preço) | **Kaique** (é quem conhece a intenção de cada linha) |
| O que resolve | Mudar o desenho da margem — ou aceitar o desvio conscientemente | Corrigir a célula, ou documentar que é intencional |

---

## 8. O que o Rodrigo precisa decidir

Esta auditoria mediu. **Não decide.** Aqui está a decisão, com as opções
mapeadas e o custo de cada uma — sem recomendação.

### A decisão: o sistema deve reproduzir o multiplicador por tipo da planilha?

**Opção A — Manter como está (margem única, calibrada na Telha Termo).**
- A Telha Termo (62% do catálogo) continua batendo em 99%.
- SIMPLES, SEMI TERMO e TERMOFORRO seguem saindo de 5% a 10% mais baratos que a
  planilha, para sempre.
- Custo: R$ 430 a R$ 790 a cada 100 m vendidos nesses tipos.
- Vantagem: nada a fazer, nenhum risco novo.
- **Isso só é aceitável se for uma decisão consciente** — se o Kaique achar que
  os multiplicadores maiores da planilha eram gordura e o 1,8 é o preço certo
  para tudo.

**Opção B — Dar ao sistema uma margem por tipo de telha.**
- Passaria a reproduzir a planilha em praticamente 100%.
- Exige mudança no sistema: hoje a tela de margens tem 6 números; passaria a ter
  6 por tipo (24 no total, com 4 tipos).
- Para referência, estes são os números que reproduziriam a planilha
  exatamente — **informação, não recomendação**:

  | Tipo | Com nota: +100 m / 50–100 m / até 50 m | Sem nota |
  |---|---|---|
  | TELHA TERMO | 89% · 117,35% · 145,7% (o atual) | 40% · 61% · 82% (o atual) |
  | TELHA TERMOFORRO | 99,5% · 129,43% · 159,35% | 40% · 61% · 82% |
  | TELHA SIMPLES | 104,75% · 135,46% · 166,18% | 40% · 61% · 82% |
  | TELHA SEMI TERMO | 110% · 141,5% · 173% | 50% · 72,5% · 95% |

- Vantagem: o sistema vira o espelho fiel da planilha; sem discussão futura.
- Custo: desenvolvimento + a tela de margens fica mais complexa para o Kaique
  manter.

**Opção C — Recalibrar o número único para outro ponto.**
- Ex.: calibrar por um multiplicador médio em vez do da Telha Termo.
- Atenção: **isso mexeria também na Telha Termo**, que hoje bate. Erraria um
  pouco em todo mundo em vez de acertar em cheio no tipo majoritário.

### As perguntas que só o Kaique responde

1. **Linha 191 — TELHA TERMO TM100/952 30 mm Natural 0,50.** A telha de TM100
   com 30 mm leva o EPS trapezoidal próprio da máquina (R$ 11,21) ou o EPS comum
   (R$ 8,73)? A planilha usou o comum nessa linha; o sistema usa o próprio, e
   trata isso como regra da máquina. **Qual dos dois está certo?**
2. **Linha 83 — TELHA TERMO TM25/1020 30 mm Natural 2 lados.** O multiplicador
   sem nota dessa linha é 1,3, e as outras 217 Telha Termo usam 1,4. Foi
   intencional (algum acordo comercial nesse produto) ou ficou para trás?
3. **Linha 222 — TELHA TERMOFORRO TM40/980 50 mm Branco/Preto.** Mesma pergunta:
   multiplicador sem nota 1,35 contra 1,4 dos outros 71.
4. **Linha 58 — TELHA TERMOFORRO TM40/980 30 mm Branco/Natural.** Multiplicador
   com nota 1,95 contra 1,9 dos outros 71.
5. **Linhas 2 e 13 — TELHA SIMPLES Natural 0,40 (TM25/1020 e TM40/980).**
   Multiplicador com nota 1,8 contra 1,95 das outras 43 — e outras Telha Simples
   de bobina Natural usam 1,95. Por que essas duas são diferentes?
6. ~~**TELHA TERMOPIR.**~~ ✅ **RESPONDIDO pelo Kaique em 17/08/2026:** *"Termopir
   ainda não vendemos"*. Os 84 produtos ficam fora do sistema de propósito. Não
   é lacuna: é produto que não existe na prática. Volta a ser pergunta no dia em
   que a fabricação começar.

---

## 9. Como reproduzir esta auditoria

```bash
cd apps/toledo
npx vitest run --config vitest.e2e.config.ts qa/precos-vs-planilha.test.ts
```

- **`qa/gabarito-planilha.json`** — os 437 produtos extraídos da planilha,
  célula a célula, sem recálculo. É a fotografia da planilha, e é uma
  fotografia **CONGELADA de 17/08/2026**: quem gerou foi
  `scripts/extrair-gabarito.mjs`, lendo a planilha original de
  `.superpowers/sdd/2026-08-17-conferencia-precos-planilha/planilha-referencia.xlsx`
  — e `.superpowers/` é git-ignored, então esse `.xlsx` **não está no
  repositório** (a planilha veio de `~/Downloads`, fora de controle de
  versão). Um clone limpo reproduz o COMPARADOR (o teste, contra o JSON já
  commitado) sem problema nenhum; reproduzir a EXTRAÇÃO em si exigiria
  colocar a planilha original nesse caminho primeiro.
- **`qa/precos-vs-planilha.test.ts`** — o comparador. Roda o motor real do
  sistema contra o gabarito e imprime a distribuição.
- **Só leitura no banco, neste arquivo.** O comparador
  (`precos-vs-planilha.test.ts`) não cria, não altera e não apaga nada — lê
  custos de insumo, cores e margens do Supabase de produção. **Ressalva de
  escopo:** `vitest.e2e.config.ts` (a config sob a qual o comando acima roda)
  liga um `globalSetup` (`qa/_numeracao.ts`) que, ao FIM de toda a rodada
  nessa config, chama um RPC (`restaurar_numeracao_pedidos`, um `setval`) —
  pré-existente, inofensivo, e não pertence a este teste, mas roda no mesmo
  comando. Numa auditoria cujo crédito é "nada foi alterado", vale deixar
  isso explícito.
- O comparador **mede, não julga**: ele não falha por divergência de preço. Só
  falha se o motor quebrar ou se a amostra encolher abaixo de 100 produtos. Um
  teste que passa escondendo diferença seria pior que teste nenhum.
- **A tolerância de arredondamento acompanha o multiplicador da faixa.** O motor
  arredonda o custo e depois aplica o markup — meio centavo de custo vira até
  R$ 0,0123 de preço na faixa mais alta. Uma tolerância fixa de R$ 0,01
  classificaria arredondamento como divergência de conta (e classificou, na
  primeira medição: acusava 67,2% em vez dos 78,0% reais).

---

## Resumo de uma linha

**O sistema calcula certo. O custo bate em 99,7% e a Telha Termo — 62% do
catálogo — bate em 99,5%. Os 22% que divergem têm uma causa só, medida e
explicada: a planilha cobra margem diferente por tipo de telha e o sistema cobra
a mesma para todos. Isso não é bug, é uma decisão de preço que ainda não foi
tomada — e vale de R$ 430 a R$ 790 a cada 100 metros nos tipos que não são Telha
Termo.**
