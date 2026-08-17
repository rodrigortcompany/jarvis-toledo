# Conferência: os preços do sistema batem com a planilha?

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** Provar, produto a produto, se o preço que o Toledo OS calcula é o mesmo
da planilha "Precificação 2026" — em pelo menos 100 variações, nas três faixas de
metragem e nas duas tabelas (com NF e sem NF).

**Pedido (Rodrigo, 17/08/2026):** *"analise se os preços da planilha vão ser o
MESMO do sistema, analise 100 variações de teste. Pra não haver ERRO ALGUM!"*

**Por que agora:** hoje mexemos em duas coisas que movem preço — a bobina
alternativa sem nota (v7.8) e as margens da planilha (v7.9). O catálogo saiu de
~98 produtos invertidos para zero, mas "não inverte" é mais fraco que "bate com
a planilha". Esta conferência mede a segunda coisa.

**Fonte da verdade:** `/Users/rodrigo/Downloads/Precificação 2026 (REFERENCIA).xlsx`
- aba `ITENS` — 437 itens com custo, multiplicador e preço nas 3 faixas, nas 2 tabelas
- aba `INSUMOS_CUSTOS` — 18 insumos com a fórmula de custo

## Global Constraints

- **Não alterar preço, margem nem cadastro nesta conferência.** O objetivo é
  MEDIR. Qualquer correção vira decisão do Rodrigo depois do relatório.
- **Não inventar número.** Onde a planilha não tiver o dado, reportar como
  "sem par na planilha" — nunca estimar.
- O banco é PRODUÇÃO da Toledo: **só leitura**.
- Imports absolutos (`@/...`), sem `any`, comentários e commit em português.
- Gate antes de cada commit: `npx tsc --noEmit && npx vitest run`.
- NÃO fazer push, NÃO fazer deploy.

## O que já se sabe (não redescubra)

- A fórmula de custo do sistema é idêntica à da planilha, conferida célula a
  célula: `liquido = bruto×(1−ICMS)×(1−PIS) + bruto×IPI`, e
  `bruto_por_m = (bruto + bruto×IPI + frete) × peso`.
- Com NF lê o custo LÍQUIDO; sem NF lê o BRUTO. Nas cores Natural, sem NF ainda
  TROCA a bobina (BOB-GAL → BOB-IMP).
- A planilha aplica, no com NF, um fator 1,05 que o sem NF não leva. As faixas
  menores sobem 1,15 (50–100 m) e 1,30 (até 50 m) nas duas tabelas.
- ⚠️ O multiplicador com NF da planilha VARIA por item (1,8 · 1,9 · 1,95 · 2,0);
  o sistema tem um só, global. É a divergência mais provável — a conferência
  precisa MEDIR o tamanho dela, não presumir.

---

### Task 1: O gabarito da planilha

**Files:** Create: `qa/gabarito-planilha.json`, `scripts/extrair-gabarito.mjs`

- [ ] **Step 1:** Script Node que lê o .xlsx (aba `ITENS`) e emite um JSON com,
  por produto: `tipo`, `maquina`, `espessura_mm`, `cor_interna`, `cor_externa`,
  `custo_com_nf`, `mult_com_nf`, `preco_com_nf` nas 3 faixas, e os equivalentes
  sem NF. Colunas por POSIÇÃO (há três colunas chamadas "Multiplicador").
- [ ] **Step 2:** O JSON entra no repo — é o gabarito, e precisa sobreviver ao
  arquivo sair de `~/Downloads`.
- [ ] **Step 3:** Sanidade no próprio gabarito: todo item tem os 6 preços; o
  preço de 50–100 m é 1,15× o de 100 m; o de até 50 m é 1,30×. Reportar quantos
  itens falham cada regra.
- [ ] **Step 4:** Gate e commit.

---

### Task 2: O comparador

**Files:** Create: `qa/precos-vs-planilha.test.ts`

- [ ] **Step 1:** Para cada item do gabarito, montar a seleção equivalente e
  rodar o motor real do sistema (`composicaoDaTelha` + `precoCalculado`), com os
  insumos e margens LIDOS DO BANCO — não valores fixos no teste.
- [ ] **Step 2:** Comparar CUSTO antes de preço. Custo divergente explica preço
  divergente; sem essa separação o relatório vira ruído.
- [ ] **Step 3:** Comparar preço nas 3 faixas × 2 tabelas. Tolerância de R$ 0,01
  (arredondamento), declarada no teste.
- [ ] **Step 4:** Cobrir **pelo menos 100 variações** e falhar se o gabarito
  tiver menos que isso — a amostra é parte do requisito.
- [ ] **Step 5:** O teste IMPRIME o resumo (quantos batem, quantos divergem, a
  distribuição das diferenças) e não falha por divergência de preço: ele MEDE.
  Falhar aqui esconderia o número que o Rodrigo pediu. Falha só se o motor
  quebrar ou a amostra for pequena demais.
- [ ] **Step 6:** Gate e commit.

---

### Task 3: O relatório

**Files:** Create: `docs/auditoria/2026-08-17-precos-sistema-vs-planilha.md`

- [ ] **Step 1:** Rodar `npx vitest run --config vitest.e2e.config.ts qa/precos-vs-planilha.test.ts`
  e colher a saída real.
- [ ] **Step 2:** Escrever o relatório: quantos produtos batem, onde divergem,
  POR QUE divergem (custo ou margem), e o tamanho em R$ e em %.
- [ ] **Step 3:** Separar o que é divergência ESTRUTURAL (o sistema tem margem
  global, a planilha tem por item) do que é erro de cadastro. São coisas
  diferentes e pedem decisões diferentes.
- [ ] **Step 4:** Fechar com o que o Rodrigo precisa decidir — sem decidir por
  ele.
- [ ] **Step 5:** Commit.

## Notas para quem executar

- Não "consertar" divergência mexendo em margem ou cadastro. Medir é a tarefa.
- Um teste que passa escondendo diferença é pior que teste nenhum.
