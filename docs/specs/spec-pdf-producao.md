# SPEC — PDF de Pedido de Produção (layout fiel)

> **Módulo:** PCP / Produção — PLANO §3.3 (Fase 1)
> **Fontes:** prints analisados um a um nas pastas
> `05_PDFs_Pedidos` (042–074, 116–123) e `02_Gerador_Pedido_Producao` (008–013,
> 089–092c). Prints-chave com o PDF renderizado no Adobe Reader:
> `045/057/092` (cabeçalho 13315), `054b/055/056/073/011/118` (13315 completo),
> `060` (13268), `061` (13338), `064–071` (13348 completo, com tag laranja e
> linha verde), `049/119/121` (Pedido de Venda de origem, p/ contraste).
> Original: gerador "Pedido Produção - Telhas Prime" em `localhost:3000`.
> **Golden tests de conteúdo:** `docs/specs/golden-pedidos.md`.

---

## 1. Conceito

Documento A4 retrato, 1 página (nos exemplos), que a fábrica recebe impresso.
É a **única fonte de trabalho do chão de fábrica**: tudo que a produção precisa
(medidas, isolante, pintura, pingadeira) em letras grandes — e **nada de preço**.
Cada destaque colorido existe porque a produção já errou aquilo (PLANO §0.3).

Geração: Puppeteer/HTML no nosso caso (stack do PLANO §1.1) — mas a Fase 1 pode
renderizar via rota `print` + CSS `@media print`, sem dep nova (CONVENTIONS #6).

---

## 2. Estrutura da página (ordem exata, de cima para baixo)

Página branca, margens generosas (~15 mm), fonte **sans-serif (Arial/Helvetica)**
em todo o documento. Sem rodapé, sem numeração de página, sem dados fiscais.

### 2.1 Cabeçalho

| Posição | Conteúdo | Tipografia aproximada |
|---|---|---|
| Topo-esquerda | Logo da empresa (no original: "Telhas PRIME" azul) — aqui: logo Toledo Metais | altura ~15 mm |
| Centro | `PEDIDO DE PRODUÇÃO` | ~24–26 pt, **bold**, caixa alta, preto |
| Centro, linha abaixo | `Nº 13315` | ~22 pt, **bold**, preto |
| Topo-direita | Caixa retangular com borda preta fina (1 px): rótulo `PREVISÃO` (~10 pt bold caixa alta) e, abaixo, a data `24/07/2026` (~16 pt **bold**) | caixa ~65×20 mm, texto centralizado |

Linha horizontal fina (1 px preta, largura total) fecha o cabeçalho.

### 2.2 Bloco `CLIENTE / ENTREGA`

Título de seção `CLIENTE / ENTREGA` (~15 pt bold caixa alta). Abaixo, linhas de
texto simples (~11–12 pt regular), rótulo em caixa alta seguido de `:`.

```
CLIENTE: Bruno Martins da Silva
TELEFONE: (34) 9237-0766
ENDEREÇO: Rua Sebastião José Sobrinho, Nº 280. Bairro: Segismundo Pereira. 38408-280 - Uberlândia, MG
VENDEDOR: Maycon
DATA: 15/07/2026
```

- `ENDEREÇO` em **uma linha só** no formato
  `<logradouro>, Nº <numero>[, <complemento>]. Bairro: <bairro>. <cep> - <cidade>, <UF>`.
  Quando o pedido tem endereço de **entrega** diferente do cadastro, é o de
  ENTREGA que aparece (13338 mostra a Fazenda Vitória, não o apto do cliente).
- `DATA` = data da **venda** (a previsão fica só na caixa do cabeçalho).
- **Tag `CLIENTE RETIRA`**: quando `toledo_pedidos.cliente_retira = true`, o
  texto `CLIENTE RETIRA` aparece **à direita do bloco**, alinhado à altura da
  linha CLIENTE/TELEFONE — **preto, bold, ~16–17 pt, caixa alta, sem fundo e sem
  borda** (prints 060, 064, 066). Não é laranja nem caixa: é texto grande preto.

Linha horizontal fina fecha o bloco.

### 2.3 Bloco de produto (repete por item do pedido)

Ordem interna exata (print 064–067):

1. **Tags coloridas de pintura** (0..n, uma por linha, alinhadas à esquerda):
   retângulo **laranja queimado** (aprox. `#C05A28`), sem borda, texto
   **branco bold caixa alta** ~13 pt, padding interno ~3×10 px, largura ajustada
   ao conteúdo: `PINTURA SUPERIOR CERÂMICA` (print 064). Padrão:
   `PINTURA SUPERIOR <COR>` / `PINTURA INFERIOR <COR>`.
   (Pintura eletrostática NÃO gera tag — a cor é do próprio aço, PLANO §1.3.)
2. **Nome do produto**: ~17–18 pt **bold** caixa alta, preto.
   Ex.: `TELHA FORRO AÇO AMADEIRADO ESCURO 3D`, `TELHA SANDUICHE TRADICIONAL`.
3. **Caixa do isolante**: retângulo com **borda preta fina (1 px)**, fundo
   branco, texto **bold** ~13 pt: `EPS 30 MM`, `EPS 50 MM`. Largura ajustada ao
   conteúdo (~55×12 mm). Sempre presente quando o item tem isolante — é caixa
   justamente para não passar batido (dor nº 1 da call: "EPS 50 em cima, 30
   embaixo").
4. Linha horizontal fina.
5. **`MEDIDAS PARA PRODUÇÃO`** (~15 pt bold caixa alta, preto).
6. **Linhas de medida** — uma por linha de `toledo_medidas`, formato em 3
   colunas na mesma linha:

   | Esquerda | Centro (opcional) | Direita (alinhado à margem direita) |
   |---|---|---|
   | `• 06 TELHAS DE 4,85` | `DE 5 CM` | `SEM PINGADEIRA` |

   - Bullet `•` + `NN TELHAS DE C,CC` (quantidade com 2 dígitos, comprimento
     com vírgula). ~13 pt **bold**.
   - Coluna central só aparece quando a medida tem o valor extra em cm
     (print 065–067: `02 TELHAS DE 1,20   DE 5 CM`; ver Questão aberta Q2 —
     mapeia para `toledo_medidas.largura_especial_cm`).
   - **A LINHA INTEIRA é colorida** (bullet, medida, coluna central e tag):
     - `SEM PINGADEIRA` → **vermelho** (aprox. `#C62828`)
     - `COM PINGADEIRA` → **verde** (aprox. `#1E8E3E`)
   - Cor é **por linha** (`toledo_medidas.pingadeira`), não por item: um item
     pode ter linhas vermelhas e verdes misturadas.
7. **`Área total: 29,10`** — rótulo e valor em **cinza médio** (aprox.
   `#8A8A8A`), **bold**, ~12 pt. Valor com vírgula, 2 casas, **sem** sufixo
   "m²" no original (manter fiel; `fmtNum` para o número).

> **Multi-produto:** os 5 exemplos têm 1 produto cada. O preview do gerador
> numera `Produto 1: <NOME>` (prints 090/116), então N produtos = repetir o
> bloco 2.3 na sequência. No PDF final o nome sai SEM o prefixo "Produto N:"
> quando há só um; com vários, manter o bloco inteiro (tags → nome → isolante →
> medidas → área) por produto, separados por linha horizontal. [ASSUNÇÃO — não
> há print de PDF multi-produto; validar com o cliente.]

### 2.4 Bloco `COMPLEMENTOS`

Título `COMPLEMENTOS` (~15 pt bold caixa alta). Conteúdo em ~12 pt regular:
- Sem complementos: literal `NENHUM` (prints 011, 055, 067).
- Com complementos: lista (itens de `toledo_itens_pedido.complementos` — ex.
  esperado no 13338: `PARAFUSO AÇO 4" (T. SANDUICHE 30MM) — 186 UN`; não há
  print do PDF de produção com complemento preenchido [ASSUNÇÃO]).

### 2.5 Bloco `OBSERVAÇÕES`

Título `OBSERVAÇÕES` (~15 pt bold caixa alta). Conteúdo ~11 pt **bold** caixa
alta:
- Sem observações: literal `NENHUMA` (print 011).
- Com observações: texto corrido. Print 068 mostra `CLIENTE RETIRA / /` — o
  original concatena campos de observação com ` / ` e imprime separadores mesmo
  vazios. **Nossa versão:** omitir campos vazios (não reproduzir o ` / /`);
  registrado como melhoria, não quebra paridade de conteúdo.

Fim da página. **Nada abaixo** (sem assinatura, sem rodapé, sem QR na Fase 1 —
QR é melhoria opcional da fase 4, PLANO §3.3).

---

## 3. O que NUNCA aparece (negativo obrigatório — testar)

O PDF de produção **não contém, em hipótese alguma**:

1. **Preço** — nem unitário, nem total, nem frete, nem despesas, nem desconto
   (a dor nº 2 da call: "PDF do ERP sai com preço"). `grep` do HTML gerado não
   pode achar `R$`, `preco`, `valor`, `total do pedido`.
2. Forma de pagamento / vencimento / parcelas (`4X VIA LINK` etc.).
3. CPF/CNPJ, Inscrição Estadual do cliente.
4. Endereço de **cadastro** quando existe endereço de entrega (só o de entrega).
5. Dados fiscais/cadastrais da empresa (CNPJ, IE, endereço da fábrica) — só o
   logo. (No Pedido de VENDA tudo isso existe; no de PRODUÇÃO, não.)
6. NCM / SKU / GTIN, "Situação", número do pedido de venda do ERP.
7. Texto jurídico ("CONDIÇÕES DE VALIDADE E ACEITE").

---

## 4. Mapeamento de dados (schema `001_nucleo.sql`)

| Elemento do PDF | Fonte |
|---|---|
| `Nº` | `toledo_pedidos.numero` |
| `PREVISÃO` | `toledo_pedidos.previsao_entrega` (fallback `previsao_producao`) via `fmtData` |
| `CLIENTE` | `toledo_clientes.nome` |
| `TELEFONE` | telefone do endereço de entrega se houver; senão `toledo_clientes.telefones[0]` |
| `ENDEREÇO` | `toledo_enderecos` (o `endereco_entrega_id` do pedido) |
| `VENDEDOR` | `toledo_profiles.nome` do `vendedor_id` |
| `DATA` | `toledo_pedidos.vendido_em` (fallback `criado_em`) via `fmtData` |
| Tag `CLIENTE RETIRA` | `toledo_pedidos.cliente_retira` |
| Tag `PINTURA <FACE> <COR>` | `toledo_itens_pedido.pintura_face` + `pintura_cor` (ELETROSTATICA não gera tag) |
| Nome do produto | `toledo_produtos.nome` (caixa alta) |
| Caixa isolante | `toledo_itens_pedido.isolante_tipo` + `isolante_espessura_mm` → `EPS 30 MM` |
| Linha de medida | `toledo_medidas` (ordem por `ordem`): `quantidade`, `comprimento_m`, `largura_especial_cm` (→ coluna `DE N CM`), `pingadeira` (→ cor + tag) |
| `Área total` | `toledo_itens_pedido.area_m2` (calculada em `src/domain/area.ts` — NÃO recalcular no template) |
| `COMPLEMENTOS` | `toledo_itens_pedido.complementos` (jsonb) |
| `OBSERVAÇÕES` | `toledo_pedidos.observacoes` + `toledo_itens_pedido.observacoes` |

Regras de acesso: rota/action de geração com `await exigirPapel('pcp')`
(producao pode **ver/imprimir**: `exigirPapel('pcp', 'producao')` na rota de
leitura). Geração registra `auditar('gerar_pdf_producao', ...)`.

---

## 5. Golden tests (contra `golden-pedidos.md`)

1. **13315** — render completo == transcrição (1 linha vermelha, área `29,10`).
2. **13348** — tag laranja `PINTURA SUPERIOR CERÂMICA` + `CLIENTE RETIRA` +
   linha verde com coluna `DE 5 CM` + área `2,40`.
3. **13268** — `CLIENTE RETIRA` + caixa `EPS 50 MM` (isolante ≠ 30 prova que a
   caixa não é hardcoded).
4. **13338** — endereço de ENTREGA (fazenda) no lugar do endereço de cadastro.
5. **Negativo** — HTML de qualquer golden não contém `R$`, CPF, `NCM`,
   `Total do pedido` (§3).
6. Área: `06 × 4,85 = 29,10` e `02 × 1,20 = 2,40` (largura útil 1,00) — já
   cobertos em `src/domain/area.ts`; aqui só conferir que o template exibe o
   valor persistido.

---

## 6. Questões abertas ([DECIDIR COM O CLIENTE])

- **Q1** — Logo Toledo Metais: qual arte usar no cabeçalho (posição herdada do
  original: topo-esquerda)?
- **Q2** — A coluna central `DE 5 CM` (print 065): confirmar semântica no
  processo da Toledo — aba/dobra da pingadeira em cm ou largura especial?
  (Mapeada em `toledo_medidas.largura_especial_cm`; só exibição muda.)
- **Q3** — PDF multi-produto: layout em sequência na mesma página ou quebra de
  página por produto?
- **Q4** — Complementos no PDF: formato da linha (`NOME — QTD UN`)?
