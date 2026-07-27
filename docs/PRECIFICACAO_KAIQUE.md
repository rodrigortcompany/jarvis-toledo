# Planilha "Precificação 2026" — o que dá para extrair

> **Fonte:** `Precificação 2026 (2).xlsx` (Kaique) · **Extraído em:** 27/07/2026
> **Dados limpos no repo:** [`docs/dados/precificacao_itens.csv`](dados/precificacao_itens.csv)
> (437 linhas) e [`docs/dados/precificacao_insumos.csv`](dados/precificacao_insumos.csv) (18 linhas).
> Nada aqui foi inventado — cada número saiu da planilha.

---

## Resumo em uma linha

A planilha **destrava 3 das 8 pendências** que bloqueavam o Lote 3: a tabela de cores,
os preços de cada cor e os custos por produto. E traz **duas regras de negócio que não
estavam no mapa mental**: faixas de preço por metragem e três tabelas de preço.

---

## 1. O que tem lá dentro

| Aba | Conteúdo | Serve para |
|---|---|---|
| `INSUMOS_CUSTOS` | 18 matérias-primas com custo bruto, ICMS, IPI, PIS/COFINS, frete, custo líquido e peso por metro de telha | Cadastro de materiais + CMV real |
| `ITENS` | **437 combinações** de produto com custo e preço | Catálogo + tabela de preço |
| `TABELA VENDEDORES` | As mesmas 437 linhas, só com os preços de venda | Visão da vendedora |
| `PRECIFICACAO_METRO Com NF` / `sem NF` | Memória de cálculo (qual bobina, qual EPS, custo de cada) | Rastreabilidade do custo |
| `CALCULO PIR` | Cálculo do custo do PIR (ISO + POLIOL, segundos/metro) | Custo do PIR — cálculo à parte |

---

## 2. As dimensões do catálogo

**5 tipos de telha** (com a faixa de preço à vista, com NF, acima de 100 m):

| Tipo | Combinações | Preço/m² (+100 m) |
|---|---|---|
| TELHA TERMO | 218 | R$ 105,10 – 155,24 |
| TELHA TERMOPIR | 84 | R$ 150,39 – 217,95 |
| TELHA TERMOFORRO | 72 | R$ 122,05 – 176,74 |
| TELHA SIMPLES | 45 | R$ 43,40 – 69,67 |
| TELHA SEMI TERMO | 18 | R$ 68,56 – 91,79 |

**6 máquinas** — e todas **já estão cadastradas** no sistema:
`TM17/980` · `TM25/1020` · `TM40/980` · `TM40/1020` · `TM40/1100` · `TM100/952`

**Espessura de EPS: só 30 e 50 mm.** Bate exatamente com o Kaique na call
("é só 30 ou 50, não tem outro"). TELHA SIMPLES não tem EPS.

**7 cores** — esta é a tabela que estava faltando:

| Cor | Bobina | Espessura | Custo líq. R$/kg |
|---|---|---|---|
| Natural 0,40 | BOB-GAL-040 | 0,40 mm | 6,2909 |
| Natural 0,50 | BOB-GAL-050 | 0,50 mm | 7,3200 |
| Branco | BOB-PP-BR-043 | **0,43 mm** | 6,7778 |
| Preto | BOB-PP-PR-043 | **0,43 mm** | 7,2206 |
| Cerâmica | BOB-PP-CE-043 | **0,43 mm** | 7,2206 |
| Amadeirado | BOB-PP-WD-043 | **0,43 mm** | 8,9918 |
| Grafite | BOB-PP-GRA-043 | **0,43 mm** | 7,6995 |

A cor é escolhida **por face**: 374 combinações têm cor interna **e** externa,
28 só interna, 35 só externa.

---

## 3. 🔴 A regra do 0,50 mm está EXPLICADA no dado

O comentário do mapa mental dizia:

> "0.50mm não tem opção PRÉ PINTADA"

Eu tinha registrado isso como uma regra a confirmar. **A planilha explica o porquê:**

> **Todas as bobinas pré-pintadas (PP) são 0,43 mm.** Não existe bobina PP a 0,50.
> As únicas bobinas a 0,50 são galvalume natural (`BOB-GAL-050`, `BOB-IMP-050`).

Ou seja: não é uma regra comercial arbitrária, é uma **consequência do estoque de
matéria-prima**. Escolher 0,50 mm elimina fisicamente as opções pré-pintadas.

Confirmação cruzada: "Natural 0,50" aparece em apenas **15 das 437 combinações**
(contra 117 de "Natural 0,40"), quase todas em TELHA TERMOPIR TM40/1100. E quando
uma face é 0,50, a outra pode ser PP — porque são **bobinas diferentes** em cada face.

---

## 4. 🆕 Duas regras que NÃO estavam no mapa mental

### 4.1 O preço varia por FAIXA DE METRAGEM

Cada produto tem **três preços**, conforme o tamanho do pedido:

| Faixa | Regra | Exemplo (Telha Simples TM25/1020 Natural) |
|---|---|---|
| Acima de 100 m | preço base | R$ 43,40 |
| Acima de 50 m | base **× 1,15** | R$ 49,91 |
| Abaixo de 50 m | base **× 1,30** | R$ 56,42 |

**Verifiquei nas 437 linhas: a razão é exatamente 1,15 e 1,30 em todas, sem exceção.**
Isso não é uma tabela para importar — é uma **regra de duas constantes**. Quem compra
mais paga menos por m².

⚠️ **Isso muda o orçamento.** Hoje o sistema tem um preço único por produto
(`toledo_tabela_preco.preco_m2`). Com esta regra, o preço passa a depender do **m² total
do item** — o valor muda enquanto a vendedora digita as medidas.

### 4.2 Existem TRÊS tabelas de preço

| Tabela | Base de cálculo | Multiplicadores |
|---|---|---|
| **Com NF** | custo sem imposto | 1,80 · 1,90 · 1,95 · 2,00 |
| **Sem NF** | custo bruto | 1,30 · 1,35 · 1,40 · 1,50 |
| **Revenda** | custo bruto | 1,28 · 1,30 · 1,35 · 1,40 |

O multiplicador **varia por produto** — não é um número só para a empresa toda.

⚠️ **Decisão necessária (é sua, não minha):** "sem NF" é venda sem nota. Não vou
modelar isso no sistema sem você mandar. As opções são: (a) só "com NF" no sistema;
(b) as três, com a "sem NF" restrita a quem tem permissão; (c) com NF + revenda.

---

## 5. Como isso encaixa no modelo atual

O sistema hoje separa **produto** (Telha Trapézio 25 Galvalume) de **atributos do item**
(cor, EPS, pintura). A planilha faz o oposto: cada combinação é uma linha de produto.

**Não é conflito** — a planilha é a *matriz de preço*, não o catálogo. A proposta:

```
toledo_produtos          (fica como está: 6 produtos por máquina/tipo)
toledo_precos_matriz     🆕 (tipo, maquina, espessura_mm, cor_interna, cor_externa)
                            → custo_sem_imposto, custo_bruto,
                              mult_nf, mult_sem_nf, mult_revenda,
                              preco_base_nf, preco_base_sem_nf, preco_revenda
toledo_cores             🆕 (nome, tipo PP|NATURAL, bobina_codigo, espessura_mm)
                            → alimenta a cascata e a regra do 0,50
```

O preço do item passa a ser: `matriz(produto+cores+eps) × fator_da_faixa(m² do item)`.

---

## 6. Ainda falta o Kaique responder

A planilha resolveu 3 das 8 pendências. Continuam abertas:

1. 🔴 **PINTURA ELETROSTÁTICA não está na planilha.** O mapa mental pede uma tabela de
   cores eletrostáticas com preço por cor; a planilha só tem as 5 cores PP + 2 naturais.
   Sem isso, metade da cascata de pintura não tem preço.
2. **Qual tabela é a padrão** do orçamento (com NF / sem NF / revenda) — e se "sem NF"
   entra no sistema.
3. **Valor mínimo por produto** — a planilha dá o **custo**, que é o piso natural, mas
   quem define a margem mínima é ele. Sugestão: piso = custo × multiplicador mínimo.
4. **Fotos dos produtos** (item 2.1.2 do mapa).
5. **Taxa de cartão**, **estoque mínimo**, **comprimento máximo por caminhão**.

---

## 7. Detalhe técnico: sujeira nos nomes de máquina

Na coluna `Modelo/Maquina` a mesma máquina aparece escrita de até **3 jeitos**, variando
só por espaço em branco:

| Máquina | Variantes na planilha |
|---|---|
| TM40/980 | `'TM40/980'` (17) · `'TM40/980 '` (72) · `' TM40/980 '` (72) |
| TM25/1020 | `'TM25/1020'` (17) · `'TM25/1020 '` (72) |
| TM40/1020 | `'TM40/1020'` (17) · `'TM40/1020 '` (72) |
| TM100/952 | `'TM100/952'` (1) · `'TM100/952 '` (2) |

Sem aparar os espaços, uma importação criaria **11 máquinas em vez de 6**. Os CSVs
exportados já estão com os nomes aparados. Não é problema da planilha para uso humano —
só importa na hora de importar.
