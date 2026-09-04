---
name: Toledo OS
description: Sistema operacional da Toledo Metais — Comercial · PCP · Logística. Verde de marca, grafite de bancada, ouro de selo; o número manda.
colors:
  verde-toledo: "#23803e"
  verde-profundo: "#1a5e2e"
  verde-vapor: "#e9f3ec"
  grafite: "#23272a"
  grafite-800: "#1b1e20"
  grafite-950: "#121416"
  ouro-selo: "#ffd974"
  ouro-contorno: "#e0a92e"
  aco-frio: "#f2f4f3"
  superficie: "#ffffff"
  tinta: "#1f2933"
  tinta-media: "#4b5563"
  tinta-fraca: "#9ca3af"
  fio: "#e5e7eb"
  fio-suave: "#f3f4f6"
  perigo: "#b91c1c"
  liberacao-neon: "#fbff00"
typography:
  headline:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.65rem"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "normal"
  title:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.015em"
  metric:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.125rem, 2.5vw, 1.5rem)"
    fontWeight: 800
    lineHeight: 1.15
    fontVariant: "tabular-nums"
  body:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "normal"
  label:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.025em"
  micro:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.625rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "0.025em"
rounded:
  selo: "4px"
  controle: "8px"
  superficie: "12px"
  pilula: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.verde-toledo}"
    textColor: "{colors.superficie}"
    rounded: "{rounded.controle}"
    padding: "8px 14px"
    typography: "{typography.body}"
  button-primary-hover:
    backgroundColor: "{colors.verde-profundo}"
    textColor: "{colors.superficie}"
  button-secondary:
    backgroundColor: "{colors.grafite}"
    textColor: "{colors.superficie}"
    rounded: "{rounded.controle}"
    padding: "8px 14px"
  button-secondary-hover:
    backgroundColor: "{colors.grafite-800}"
    textColor: "{colors.superficie}"
  button-ghost:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.tinta-media}"
    rounded: "{rounded.controle}"
    padding: "8px 14px"
  button-danger:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.perigo}"
    rounded: "{rounded.controle}"
    padding: "8px 14px"
  card:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.superficie}"
    padding: "16px"
  input:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.controle}"
    padding: "8px 12px"
    typography: "{typography.body}"
  badge:
    backgroundColor: "{colors.verde-vapor}"
    textColor: "{colors.verde-profundo}"
    rounded: "{rounded.selo}"
    padding: "2px 8px"
    typography: "{typography.label}"
  table-header:
    backgroundColor: "{colors.fio-suave}"
    textColor: "{colors.tinta-media}"
    padding: "10px 12px"
    typography: "{typography.label}"
---

# Design System: Toledo OS

## Overview

**Creative North Star: "A Ficha Técnica"**

O Toledo OS se lê como a ficha técnica de um produto industrial, não como um
dashboard de SaaS. Quem abre este sistema não veio admirar a tela: veio saber
quantos metros quadrados saíram, qual pedido travou no financeiro e o que o
caminhão leva amanhã. O número é o protagonista, e todo o resto da tela existe
para deixá-lo ser lido rápido e sem ambiguidade — `tabular-nums` é global no
`body` justamente porque m² é a moeda universal deste sistema, e coluna de
número que dança entre linhas custa uma conferência a mais.

A identidade vem da marca, não da moda: verde `#23803e` de fábrica, grafite
`#23272a` de bancada e ouro `#ffd974` de selo — os mesmos três da
`toledometais.com`. O verde carrega navegação e ação; o grafite carrega texto e
peso; o ouro é raro de propósito, e por isso significa alguma coisa quando
aparece. A superfície de trabalho é um off-white levemente frio (`#f2f4f3`) com
um sopro de verde a 4% no canto superior direito: aço sob luz de galpão, não
papel.

A régua verde de 9px que aparece sob cada título de página não é enfeite — é
marca de cota. Ela diz onde uma seção começa, do mesmo jeito que um traço num
desenho técnico. Esse é o gesto assinatura do sistema e ele se repete sem
exceção.

**Key Characteristics:**
- Número tabular em toda parte, por padrão global e não por classe avulsa
- Superfície plana com fio de 1px; sombra só como resposta a estado
- Verde é ação e navegação; grafite é peso; ouro é selo raro
- Vermelho é reservado a perigo e erro — nunca à marca
- Densidade alta: a tela é ferramenta de trabalho, não vitrine

## Colors

Três cores de marca sobre uma base de aço frio; o resto é neutro de trabalho.

### Primary
- **Verde Toledo** (`#23803e`): a cor da marca e da ação. Botão primário, anel
  de foco, régua de cota sob o título, item ativo da navegação, acento de KPI
  positivo, link dentro de documentação. É a única cor que autoriza clique.
- **Verde Profundo** (`#1a5e2e`): o estado pressionado e o texto sobre fundos
  verdes claros. Também é o fim do degradê do header industrial e do fundo de
  login.
- **Verde Vapor** (`#e9f3ec`): fundo de selo em estado positivo. Nunca é fundo
  de página nem de card.

### Secondary
- **Grafite** (`#23272a`): o peso do sistema. Título de página, botão
  secundário, bloco de código na documentação. É o preto desta marca — preto
  puro não aparece em lugar nenhum.
- **Grafite 800** (`#1b1e20`) e **Grafite 950** (`#121416`): estado pressionado
  do secundário e superfícies escuras profundas.

### Tertiary
- **Ouro Selo** (`#ffd974`): prova e premium. Selo de tempo de casa, destaque de
  valor liberado. Aparece em pouquíssimos lugares por decisão, não por acaso.
- **Ouro Contorno** (`#e0a92e`): o contorno legível do ouro e o fim do degradê
  da faixa de marca. O ouro claro sozinho não tem contraste para texto.

### Neutral
- **Aço Frio** (`#f2f4f3`): a superfície de trabalho, o fundo de toda página.
- **Superfície** (`#ffffff`): card, tabela, campo de formulário — tudo que
  recebe conteúdo sobe para o branco.
- **Tinta** (`#1f2933`): texto corrido. **Tinta Média** (`#4b5563`): rótulo e
  cabeçalho de tabela. **Tinta Fraca** (`#9ca3af`): estado vazio e legenda.
- **Fio** (`#e5e7eb`) e **Fio Suave** (`#f3f4f6`): as duas espessuras de
  separação — a primeira separa blocos, a segunda separa linhas dentro de um
  bloco.

### Named Rules

**A Regra do Vermelho Reservado.** Vermelho é semântica pura: perigo, erro,
"SEM PINGADEIRA". Nunca é cor de marca, nunca é acento decorativo, nunca é
"para chamar atenção" de algo que não seja um risco real. Esta regra já está
escrita no topo do `ui.tsx` e continua valendo.

**A Regra do Ouro Raro.** O ouro aparece em no máximo um elemento por tela. Se
dois blocos disputam o ouro na mesma tela, nenhum dos dois é selo de verdade —
escolha um e rebaixe o outro para cinza.

**A Regra do Verde Clicável.** Verde saturado sinaliza que algo responde ao
toque. Texto verde que não é link, ou bloco verde que não é ação, quebra a
única convenção de cor que o operador aprendeu sem ler manual.

## Typography

**Fonte única:** Archivo (Google Fonts, pesos 400/500/600/700/800), carregada
via `next/font` com `display: swap` e exposta em `--font-archivo`.

**Character:** Archivo é uma grotesca de origem industrial, com aberturas
fechadas e números de largura constante — ela aguenta ser condensada em coluna
de tabela sem virar mancha, e o peso 800 marca hierarquia sem precisar de uma
segunda família. Uma fonte só, cinco pesos: a hierarquia vem de peso e tamanho,
nunca de troca de família.

### Hierarchy
- **Headline** (800, 1.65rem / 26px, line-height 1.25): título de documento
  longo, dentro do `.doc-md`. Só na documentação renderizada.
- **Title** (700, 1.25rem / 20px, tracking -0.015em): título de página, no
  `PageHeader`. Sempre seguido da régua verde de 9px.
- **Metric** (800, `clamp(1.125rem, 2.5vw, 1.5rem)`, tabular): o número do KPI.
  Encolhe com a tela de propósito — `R$ 5.832.863,75` não cabe em meia largura
  no celular, e como o card é `overflow-hidden`, um valor cortado se lê como
  outro valor.
- **Body** (400, 0.875rem / 14px, line-height 1.55): o tamanho padrão do
  sistema. Botão, campo, célula de tabela e texto corrido vivem aqui.
- **Label** (700, 0.6875rem / 11px, tracking 0.025em, caixa alta): selo, rótulo
  de KPI, cabeçalho de tabela. É o menor tamanho permitido, e existe só porque
  é curto e em caixa alta.

### Named Rules

**A Regra dos 11px.** Nenhum texto funcional desce abaixo de 11px. Não existe
10px, não existe 9px — nem em rodapé, nem em legenda de gráfico, nem em selo
apertado. Se não cabe em 11px, o problema é o layout, não o tamanho da letra.

**A Regra do Salto Real.** Entre dois degraus vizinhos da escala tem que haver
salto visível. 14px e 16px lado a lado não são hierarquia, são ruído: quem lê
não distingue, e a tela fica plana. A tela de login é hoje o ponto onde essa
regra está quebrada (12/14/16, razão 1.3) e é dívida conhecida.

## Layout

Aplicação de painel com navegação lateral persistente: sidebar verde escura em
degradê, organizada por setor com cascata, item ativo em pílula. No celular a
mesma sidebar vira drawer. O conteúdo respira 24px do topo até o `PageHeader` e
os blocos se separam por 16px.

O ritmo de espaçamento é curto e regular — 4 / 8 / 12 / 16 / 24 — porque a tela
é densa por escolha: quem opera prefere ver mais linhas a rolar menos. Tabela
larga rola dentro do próprio bloco (`overflow-x: auto`), nunca empurra a página
para os lados.

O header do painel carrega a faixa de marca de 3px no topo — degradê de verde
`#3aad4e` para ouro `#e0a92e` — e ela some na impressão, porque tinta de faixa
em PDF é desperdício.

## Elevation & Depth

O sistema é **plano com fio de borda**. Card, tabela e campo ficam no branco
sobre o aço frio, separados por uma linha de 1px em `#e5e7eb` — e é a linha, não
a sombra, que faz a separação. A profundidade real fica reservada para o que
efetivamente flutua sobre a tela: drawer da sidebar no celular, pop-up de aviso,
o chat do Luís IA.

### Shadow Vocabulary
- **Fio** (`border: 1px solid #e5e7eb`): a separação padrão. Card, tabela,
  campo, bloco de conteúdo.
- **Assentamento** (`box-shadow: 0 1px 2px rgba(0,0,0,0.05)`): usado com
  parcimônia no card e no botão primário, para o bloco não parecer colado no
  fundo. Nunca ultrapassa 2px de desfoque.
- **Flutuação** (`0 10px 24px -6px rgba(26,94,46,0.55)`): reservada ao que
  realmente sobrepõe conteúdo — o botão flutuante do Luís, o drawer, o pop-up.

### Named Rules

**A Regra da Sombra Resposta.** A sombra é resposta, não enfeite. Em repouso a
superfície é plana; sombra entra quando há hover, foco, ou quando o elemento
sobrepõe outro conteúdo de verdade. Um card parado não projeta sombra.

**A Regra da Borda Fina OU da Sombra Larga.** Borda de 1px combinada com sombra
larga e difusa é a assinatura visual de interface gerada por IA. Escolha um:
aresta definida ou elevação suave. Nunca os dois no mesmo elemento.

## Shapes

Três raios, cada um com um trabalho:

- **Selo** (4px): badge e etiqueta. Quase reto — o selo é carimbo, não pastilha.
- **Controle** (8px): tudo que se opera — botão, campo, select, textarea.
- **Superfície** (12px): tudo que contém — card, tabela, bloco de KPI.
- **Pílula** (9999px): só dois usos, a régua de cota sob o título e o item ativo
  da sidebar.

A régua verde do `PageHeader` — 36px de largura por 2px de altura, cantos
totalmente arredondados, sempre 4px abaixo do título — é a forma assinatura do
sistema. Toda página de conteúdo tem uma.

## Components

Os componentes vivem em [`src/components/ui.tsx`](src/components/ui.tsx) e são
deliberadamente **sem handlers próprios**, para funcionarem em Server Components
e dentro de `<form action>`. Interatividade entra por composição, não por dentro
do componente base.

### Buttons
- **Shape:** cantos de controle (8px), padding `8px 14px`, peso 600, transição
  em todas as propriedades.
- **Primário:** verde `#23803e` com texto branco; hover desce para verde
  profundo `#1a5e2e`. É a única ação de confirmação da tela.
- **Secundário:** grafite `#23272a` com texto branco; hover `#1b1e20`. Ação
  paralela, nunca destrutiva.
- **Perigo:** fundo branco, texto e borda vermelhos, hover em vermelho 50. O
  perigo se anuncia pela cor do texto, não por um bloco vermelho sólido — bloco
  vermelho chama mais atenção que o próprio conteúdo.
- **Fantasma:** fundo branco, texto cinza, borda cinza. Ação terciária.
- **Desabilitado:** opacidade 50%, sem troca de cor — a forma continua legível.

### Chips
- **Style:** raio de selo (4px), padding `2px 8px`, 11px em caixa alta com
  peso 700 e tracking 0.025em.
- **Variantes:** oito, por semântica e não por gosto — cinza (neutro), verde
  (positivo), vermelho (bloqueio), laranja e amarelo (atenção), azul e roxo
  (classificação), ouro (selo, com anel interno em âmbar 300).

### Cards / Containers
- **Corner Style:** superfície (12px).
- **Background:** branco sobre o aço frio da página.
- **Border:** 1px em `#e5e7eb` a 80% de opacidade.
- **Shadow Strategy:** assentamento mínimo; ver Elevation & Depth.
- **Internal Padding:** 16px, e 20px do lado esquerdo quando há barra de acento.

### Inputs / Fields
- **Style:** branco, borda `#d1d5db`, raio de controle (8px), padding `8px 12px`,
  14px.
- **Focus:** anel de 2px em verde Toledo mais borda verde; o `outline` nativo é
  removido e substituído, nunca simplesmente apagado.
- **Disabled:** fundo `#f9fafb`, mantendo a borda — o campo continua visível
  como campo.
- `Input`, `Select` e `Textarea` compartilham exatamente a mesma classe base;
  `Textarea` só acrescenta altura mínima de 96px.

### Navigation
- Sidebar verde escura em degradê, agrupada por setor, com cascata por seção.
- Item ativo em pílula; ícones em SVG de traço 1.9 e 18px, herdando `currentColor`.
- Só um item pode estar ativo: a rota mais específica que casa com o caminho
  vence, para não acender dois itens na mesma tela.
- No celular vira drawer sobreposto.

### KPI (componente assinatura)
Barra de acento vertical de 4px colada na borda esquerda, rótulo de 11px em
caixa alta, e o número em peso 800 tabular que encolhe com a tela. A cor do
acento e a cor do número vêm da mesma variante semântica, para o bloco ler como
uma coisa só.

### Estado vazio
Texto de 14px em tinta fraca, centralizado, com 48px de respiro vertical. Sem
ilustração e sem moldura — o vazio é informação, não ocasião.

### Tag "Aguardando liberação" (exceção documentada)
Amarelo neon `#fbff00` pulsando, por pedido explícito do cliente: o card fica
parado no funil até o financeiro liberar, e precisa dar na vista de longe num
board cheio. É a única animação infinita autorizada no sistema, e ela respeita
`prefers-reduced-motion` — fica neon, para de pulsar.

## Do's and Don'ts

### Do:
- **Do** usar `tabular-nums` em toda coluna de número; já é global no `body`, mas
  confirme em qualquer tabela ou gráfico novo.
- **Do** abrir toda página de conteúdo com `PageHeader` — o título e a régua
  verde de cota são o que dizem ao operador onde ele está.
- **Do** manter a superfície plana em repouso e reservar sombra para hover, foco
  e sobreposição real.
- **Do** derivar a cor de um destaque da própria semântica do dado. No gráfico de
  funil, o brilho de hover usa a cor da barra (`--neon`), nunca uma cor fixa:
  verde sobre barra laranja mentiria sobre a etapa.
- **Do** deixar tabela larga rolar dentro do próprio bloco.
- **Do** honrar `prefers-reduced-motion` em qualquer movimento novo.

### Don't:
- **Don't** usar vermelho como cor de marca ou de destaque decorativo — vermelho
  é perigo e erro, e só.
- **Don't** descer texto funcional abaixo de 11px, em lugar nenhum.
- **Don't** combinar borda de 1px com sombra larga e difusa no mesmo elemento.
- **Don't** aninhar card dentro de card. Se um bloco precisa de subdivisão, use
  espaçamento, peso de tipo ou uma linha de 1px.
- **Don't** usar preto puro `#000` nem cinza sem tinta — o preto desta marca é
  grafite `#23272a`.
- **Don't** trazer o amadeirado da marca (`#a9713f`, `#c98a4a`) para dentro do
  sistema: ele representa o **produto** (a face acabada do forro), não a
  identidade, e dentro do OS não significa nada.
- **Don't** introduzir uma segunda família tipográfica. A hierarquia sai de peso
  e tamanho dentro da Archivo.
- **Don't** adicionar animação infinita. A tag de liberação é exceção pedida pelo
  cliente, não precedente.

## O step `micro` (10px) — por que ele existe

Documentado em 01/09/2026, depois de uma varredura: `text-[10px]` aparece **31
vezes em 13 arquivos**, sempre com a mesma intenção, e não como desleixo.

Ele cobre dois usos, e só estes dois:

| Uso | Assinatura |
|---|---|
| **Selo** | `rounded px-1.5 py-0.5 uppercase font-bold` — o chip de status do card, a tarja de atraso, o selo do documento |
| **Microlegenda** | a sublinha de um campo, o multiplicador embaixo do markup, o rótulo de faixa |

**Por que não subir tudo para `label` (11px):** o detector apontava os 10px como
fora da rampa, e a saída óbvia seria trocar os 31. Isso engordaria todo selo do
sistema e mudaria a densidade de treze telas — uma mudança visual real, feita
para satisfazer um documento incompleto. O degrau existia no código e faltava
aqui; o documento é que estava atrasado.

**Onde NÃO usar:** qualquer texto que a pessoa precise LER para decidir. 10px é
tamanho de etiqueta, não de informação. Valor em reais, nome de cliente,
mensagem de erro e qualquer número que entre numa conta usam `body` ou acima.
