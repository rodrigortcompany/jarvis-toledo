# SPEC — Kanban de Produção (PCP)

> **Módulo:** PCP / Produção — PLANO §3.1 (Fase 1)
> **Rota:** `src/app/painel/pcp/` (page + `actions.ts`)
> **Fontes:** `DOCUMENTACAO_DO_SISTEMA.md` §3.3, `TRANSCRICAO_CRUZADA_com_prints.md`
> (falas 00:46–01:46, 03:45–04:25, 07:59–08:14, 14:42–14:53) e 24 dos 43 prints da
> pasta `03_Kanban_Producao` analisados um a um (014–033b, 075–080, 124–128, 146–147).
> Original: TELHAS PRIME v2.1 (`192.168.100.51:3001`).

---

## 1. Conceito e escopo

Tela central da fábrica. Mostra as **ordens de produção (OP)** em colunas de status,
com **agrupamento duplo** (data prometida → tipo de telha) e totalizadores de m² em
todos os níveis. m² é a moeda universal (CONVENTIONS #9).

- **1 card = 1 OP** (`toledo_ordens_producao`). Pedido misto gera N OPs (PLANO §3.2);
  no original 1 card = 1 pedido, aqui o card exibe o nº do PEDIDO (chave visível em
  todos os módulos) e os itens da OP.
- Papéis: página e ações exigem `await exigirPapel('pcp', 'producao')` (admin passa).
  Cancelar e Prioridade: só `pcp` (e admin). Demais papéis não acessam a rota.
- Fase 1: **sem realtime** — refresh automático a cada 30 s (client wrapper com
  `router.refresh()`; pausar durante drag/modal). SSE é fase 4.

---

## 2. Layout (de cima para baixo)

1. **PageHeader** — título "Produção", sub "Kanban do PCP". Ações à direita:
   botão laranja `+ Adicionar Pedido (PDF)` → rota do importador ponte (§3.8 do
   plano, spec própria; aqui é só o link).
2. **4 KPIs** (componente `Kpi`), lado a lado.
3. **Barra de filtros** (um `Card`).
4. **Board** com as colunas.
5. **Rodapé "Relatórios de Produção"** (paridade com print 029b): botões
   `Dia · Semana · Mês · Ano` + `Exportar Excel` + `Exportar PDF`. Fase 1: pode ser
   só o link para o Dashboard KPI com o período; exportação real na spec do dashboard.

---

## 3. Colunas

### 3.1 O que os prints mostram (fato)

Nos 24 prints analisados o board tem **exatamente 2 colunas**: `PENDENTE` e
`EM PRODUÇÃO`, lado a lado, cada uma com ~metade da largura, rolagem **vertical**
da página inteira (sem scroll horizontal). O print `029b_t01m35s` mostra o **fim da
página**: o rodapé "Relatórios de Produção" (`Dia · Semana · Mês · Ano` +
`Exportar Excel` verde + `Exportar PDF` vermelho) aparece imediatamente abaixo das
duas colunas — **não existe terceira coluna visível em nenhum print da pasta**.
Verificação independente (19/07) cobriu prints de todos os momentos da call
(00m47s a 19m00s, incluindo 025, 028b, 029b, 030–033b, 075–080, 124–128, 146–147):
nenhum mostra terceira coluna. O print `147_t19m00s` mostra um tooltip de aba
`Produtos · Telhas Prime (localhost:3010)` — é **outro app**, não uma coluna.

No original, o botão `✓ Finalizado` **remove o card do board**: "quando ele vem da
produção e dá o finalizado aqui, ele já vai lá por das entregas e vai pra esse
dashboard" (transcrição 01:36–01:41). Finalizados vivem no Dashboard KPI
(`finalizados.html`) e no Controle de Entregas.

### 3.2 A dúvida EXPEDIÇÃO (documentada)

A `DOCUMENTACAO_DO_SISTEMA.md` §3.3 lista `PENDENTE · EM PRODUÇÃO · EXPEDIÇÃO ⚠️`
("aparece uma quarta coluna nos prints com scroll — leitura não 100% confiável no
vídeo"). **Nenhum print da pasta confirma** coluna EXPEDIÇÃO nem quarta coluna.
A pergunta já está na lista do plano (Parte 7, item 2) → `DECISOES.md`.

**Decisão desta spec (até resposta do cliente):**

| Coluna | Conteúdo | Observação |
|---|---|---|
| `PENDENTE` | OP `status = 'PENDENTE'` | fila impressa esperando a produção escolher |
| `EM PRODUÇÃO` | OP `status = 'EM_PRODUCAO'` | com carimbo de entrada |
| `FINALIZADO` | OP `status = 'FINALIZADO'` com `finalizado_ts` nos **últimos 7 dias** + link "ver todos → Dashboard" | conforme PLANO §3.1; DIVERGÊNCIA do original (lá o card some do board) — ver §12 |
| `EXPEDIÇÃO` | **NÃO implementar** | se o cliente confirmar que existe, entra entre EM PRODUÇÃO e FINALIZADO em spec revisada |

Cabeçalho de coluna: barra azul-marinho arredondada, ícone + nome em caixa alta à
esquerda, badge cinza à direita com a **contagem de cards** (`2`, `12`).

---

## 4. Agrupamento duplo (copiar exato)

Dentro de cada coluna, dois níveis, nesta ordem:

### Nível 1 — Data prometida (`toledo_pedidos.previsao_producao`)
Barra azul-escura arredondada:

```
[ícone calendário] 17/07/2026                    [pill] 5,90 m²
```

- Texto: data `dd/mm/aaaa` via `fmtData` (America/Sao_Paulo).
- Pill à direita (cinza-azulado, texto branco): total de m² do grupo no formato
  `5,90 m²` (`fmtNum`, 2 casas, vírgula, "m²" minúsculo).
- Grupos ordenados por data **ascendente**.
- OP sem data prometida: grupo final "SEM DATA" (não existe no original; caso possível
  no nosso modelo — pedido importado sem previsão).

### Nível 2 — Tipo de telha (nome do produto)
Barra clara com borda esquerda colorida (cor por tipo, §9):

```
TELHA GALVALUME SIMPLES                                   5,90 M²
```

- Texto = **nome do produto em caixa alta** (nos prints o nível 2 é o nome completo:
  `TELHA FORRO AÇO BRANCO`, `TELHA SANDUICHE TRADICIONAL`,
  `TELHA FORRO AÇO AMADEIRADO RÚSTICO`…), não a categoria.
- Total à direita em cinza: `217,80 M²` ("M²" MAIÚSCULO nos prints — manter).
- A soma dos subgrupos **fecha com o total da data** (conferido nos prints:
  20/07 = 6,00 + 217,80 + 22,17 = 245,97 ✓; 21/07 = 37,50 + 90,00 = 127,50 ✓;
  23/07 = 97,60 + 193,04 = 290,64 ✓). Teste de domínio obrigatório.
- **Fixtures reais para seeds/testes** (lidos card a card nos prints 023–028b):
  20/07 → `TELHA FORRO AÇO BRANCO 6,00 M²` (ped 13332, 3 telhas, 30 mm) +
  `TELHA SANDUICHE TRADICIONAL 217,80 M²` (ped 13348: 2 · 2,40 m² · 30 mm, tag
  CERÂMICA; ped 13338: 41 · 215,40 m² · 30 mm) +
  `TELHA FORRO AÇO AMADEIRADO ESCURO 3D 22,17 M²` (ped 13268, 5 · 50 mm);
  21/07 → `AMADEIRADO CLARO 37,50 M²` (ped 13321, 5 · 50 mm) +
  `SANDUICHE TRADICIONAL 90,00 M²` (ped 13329).
- O **mesmo produto pode virar subgrupo em datas diferentes** e com espessuras
  diferentes (AMADEIRADO ESCURO 3D: 22,17 m² · 50 mm no 20/07 e 29,10 m² · 30 mm
  do ped 13315 em outra data) — chave do subgrupo = nome do produto DENTRO da data.

### Grupo especial — ATRASADOS (topo da coluna)
Nos prints, o pedido atrasado (13289, prometido 15/07, "2 DIAS ATRÁS") **não fica
sob barra de data**: aparece **no topo da coluna EM PRODUÇÃO**, agrupado por
**categoria de telha**, numa barra cinza-ardósia mais escura com pill rico:

```
TELHAS SIMPLES                    [pill] 1 PED · 51 TELHAS · 288,50 M²
```

Formato exato do pill: `N PED · N TELHAS · N,NN M²` (separador ` · `, tudo caixa
alta). Regra: OPs cuja data prometida < hoje saem dos grupos de data e sobem para
grupos de categoria (`TELHAS SIMPLES`, `TELHAS SANDUICHE`, `TELHAS FORRO`…) no topo
da coluna, um grupo por categoria.

> **Divergência plano × prints:** o PLANO §3.1 cita `TELHAS SIMPLES — 1 PED · 51
> TELHAS · 288,50 M²` como o totalizador do nível "tipo". Nos prints esse formato
> completo só aparece no **grupo de atrasados/categoria**; o nível tipo dentro da
> data mostra apenas `N,NN M²`. **Decisão:** usar o formato completo
> `N PED · N TELHAS · N,NN M²` em TODOS os cabeçalhos de nível 2 e no grupo de
> atrasados (superset — atende o plano e melhora a leitura; nº de telhas =
> `totalTelhas()` das medidas).

### Ordenação dos cards dentro do subgrupo
1. `prioridade = true` primeiro; 2. nº do pedido ascendente.

---

## 5. Card (anatomia completa)

```
┌──────────────────────────────────────────────────────────────┐
│ Pedido 13289  [SIMPLES]                       [! 2 DIAS ATRÁS]│  ← título + pill tipo + badge
│ (ícone pessoa) Jose de Arimateia Veras Aguiar                 │  ← cliente
│ ┃ TELHA GALVALUME SIMPLES                                     │  ← barra do produto
│ [PRETO]                                                       │  ← tag de cor (condicional)
│ (caixa) 51   (régua) 288,50 m²   (esp) 0 mm                   │  ← métricas
│ > Produção: 16/07/2026, 17:07:10                              │  ← carimbo (só EM PRODUÇÃO+)
│ [Aguardando] [Produção] [Finalizado] [Prioridade] [X]         │  ← ações
└──────────────────────────────────────────────────────────────┘
```

Linha a linha:

1. **Título:** `Pedido {numero}` (negrito, azul-marinho) + pill cinza pequena com a
   categoria do produto (`SIMPLES`, `SANDUICHE`, `FORRO`, `TRAPÉZIO 40`…). Nos
   prints a pill só aparece no card do grupo de atrasados; aqui: **sempre** (custo
   zero, ajuda a fábrica multi-produto — recado do Rafael em 03:33).
2. **Badge de estado no canto sup. direito** (regras em §6).
3. **Cliente:** ícone de pessoa (roxo) + nome em cinza.
4. **Barra do produto:** por item da OP, barra cinza-clara com borda esquerda azul,
   nome do produto em caixa alta. OP com N itens = N barras (com métricas por item).
5. **Tag de cor** (condicional, §6): pill escura com texto branco (`PRETO`,
   `CERÂMICA`, `BRANCO`…).
6. **Métricas** (ícones laranja): qtd de telhas (`Σ toledo_medidas.quantidade` via
   `totalTelhas`) · área `288,50 m²` (`area_m2` do item, `fmtNum`) · espessura
   `30 mm` (`isolante_espessura_mm`; **`0 mm` quando sem isolante** — paridade).
7. **Carimbo de produção** (só quando `entrada_ts` preenchido):
   `Produção: 16/07/2026, 17:07:10` — `fmtData(entrada_ts, true)` + segundos.
   No FINALIZADO, acrescentar linha `Finalizado: …` com `finalizado_ts`.
8. **Ações** (§7).

Fundo do card (§9 para hex): branco padrão; **creme-amarelado com borda esquerda
âmbar grossa** quando "para hoje"; **contorno vermelho-claro** quando atrasado.

---

## 6. Tags e badges — QUANDO cada uma aparece

| Elemento | Condição | Visual |
|---|---|---|
| Badge `HOJE` | data prometida = hoje (America/Sao_Paulo) e OP não finalizada | pill amarela, ícone relógio, texto marrom-escuro; card fica creme com borda âmbar |
| Badge `N DIAS ATRÁS` | data prometida < hoje e OP não finalizada; N = dias corridos de atraso (`2 DIAS ATRÁS`; usar `1 DIA ATRÁS` no singular) | pill vermelha com ícone alerta, texto branco; contorno do card vermelho-claro; OP sobe pro grupo de atrasados (§4) |
| Badge `PRIORIDADE` | `toledo_pedidos.prioridade = true` | pill laranja com ícone chama, texto branco; card com borda esquerda laranja. **Extrapolação**: nenhum print mostra card priorizado; visual definido por nós seguindo a linguagem dos demais badges |
| Tag de cor (`PRETO`, `CERÂMICA`, …) | item tem `cor` definida OU `pintura_face`+`pintura_cor` (pintura eletrostática também exibe a cor). "Se ele é preto em cima, ele já cria o destaque" (01:20) | pill escura, texto branco caixa alta; cor de fundo mapeada por cor (§9) |
| Tag `COM FILME` | `com_filme = true` (regra da tela de receitas do original) | pill azul-clara, texto azul-escuro |
| Pill categoria no título | sempre | pill cinza pequena |

Tags extras futuras: `toledo_produtos.regras_destaque` (JSONB) permite criar
destaque novo **sem código** (PLANO §0.3 — "cada tag existe porque a produção
errava aquilo"). O card renderiza qualquer regra `{quando, texto, cor}` — fase 1 já
lê o campo, tela de edição fica pra spec de produtos.

---

## 7. Ações

### 7.1 Botões por card (paridade com o original)

| Botão | Efeito | Permissão |
|---|---|---|
| `Aguardando` (cinza, ícone pausa) | `EM_PRODUCAO → PENDENTE` (voltar pra fila; permitido em `status.ts`) | pcp, producao |
| `Produção` (azul, ícone play) | `PENDENTE → EM_PRODUCAO`; grava `entrada_ts` | pcp, producao |
| `Finalizado` (verde, ícone check) | `EM_PRODUCAO → FINALIZADO`; grava `finalizado_ts`; dispara consumo teórico (spec estoque) | pcp, producao |
| `Prioridade` (laranja, ícone chama, sem fundo) | toggle `toledo_pedidos.prioridade` | pcp |
| `X` (vermelho, sem fundo) | **Cancelar com motivo** (§7.3) | pcp |

Nos prints os **5 botões aparecem em todos os cards nas duas colunas**, sem estado
desabilitado (o card EM PRODUÇÃO ainda mostra `Produção` azul). Manter a paridade:
todos visíveis; transição no-op/inválida responde com mensagem, não some botão.

Toda transição: server action em `actions.ts` com `exigirPapel` no topo →
`podeTransicionarOP(de, para)` → update → `registrarEventoStatus({entidade:'ordem_producao', …})`
→ `auditar` → `revalidatePath('/painel/pcp')`. Violação de transição: mensagem em
português no topo do board (CONVENTIONS §Padrão de forms).

### 7.2 Drag-and-drop e ação em massa

- **Drag:** card arrastável entre colunas (client component). Drop = mesma server
  action dos botões; transição inválida volta o card + mensagem.
- **Ação em massa** (call 08:03 — "escolhe todas as forros e põe pra produção"):
  o original não mostra a UI de seleção nos prints; definimos:
  1. Checkbox no canto sup. esquerdo do card (visível em hover/touch).
  2. Botão no cabeçalho de cada subgrupo tipo: `Selecionar grupo`.
  3. Com N > 0 selecionados, barra fixa inferior:
     `N pedidos · X,XX m² selecionados  [Produção] [Finalizado] [Limpar]`.
  4. Execução por OP com validação individual; ao final, resumo:
     `7 movidos · 1 bloqueado (Pedido 13341: transição não permitida)`.
     Cada OP movida gera seu próprio `registrarEventoStatus` + `auditar`.

### 7.3 Cancelar com motivo (melhoria sobre o original)

No original o `X` só remove. Aqui (PLANO §3.1): modal obrigatório —

- Select de motivo: `ERRO DE LANÇAMENTO | CLIENTE CANCELOU | PEDIDO DUPLICADO | OUTRO`
  + texto livre (obrigatório se OUTRO).
- Grava `status = 'CANCELADO'` na OP + `registrarEventoStatus(motivo)` + `auditar`.
- Card some do board; histórico permanece em `toledo_eventos_status`.
- **PENDÊNCIA TÉCNICA:** `toledo_ordens_producao.status` hoje só aceita
  `PENDENTE|EM_PRODUCAO|FINALIZADO` (check constraint) e `TRANSICOES_OP` em
  `src/domain/status.ts` não tem `CANCELADO`. Requer:
  1. migration `00X_op_cancelado.sql` (alterar o check);
  2. extensão de `TRANSICOES_OP` (`PENDENTE→CANCELADO`, `EM_PRODUCAO→CANCELADO`)
     com testes novos em `domain.test.ts` — **não reescrever o resto do módulo**.

---

## 8. KPIs do topo e filtros

### 8.1 KPIs (4 cards, valores de referência dos prints)

| KPI | Definição | Print (17/07) | Visual |
|---|---|---|---|
| `PENDENTES` | nº de OPs `PENDENTE` + Σ m² | `2 · 271,40 m²` | card branco, borda esq. azul-marinho |
| `EM PRODUÇÃO` | nº de OPs `EM_PRODUCAO` + Σ m² | `12 · 1185,17 m²` | card branco, borda esq. azul |
| `ATRASADOS` | OPs **não finalizadas** com data prometida < hoje + Σ m² (cruza as duas colunas) | `1 · 288,50 m²` | fundo rosa-claro, borda e número vermelhos |
| `PARA HOJE` | OPs **não finalizadas** com data prometida = hoje + Σ m² (cruza colunas; conferido: 5,90 + 9,00 = 14,90 ✓) | `2 · 14,90 m²` | fundo amarelo-claro, borda âmbar, número âmbar |

Formato: rótulo pequeno caixa alta com ponto colorido, número grande, linha de m²
embaixo. Usar `Kpi` de `ui.tsx` (variantes de cor por `BadgeVariante`).
FINALIZADO **não** tem KPI (paridade).

Cross-checks dos prints (usar como teste): KPI `PENDENTES 2 · 271,40 m²` = soma
exata da coluna (ped 13346 5,90 + ped 13118 265,50); badge de contagem no header
da coluna (`2`, `12`) = mesmo número do KPI correspondente.

### 8.2 Filtros (barra única, paridade)

`[Buscar nº pedido] [dd/mm/aaaa] [Todos os tipos ▾] [Filtrar] [Limpar]`
e à direita os atalhos `Entregas` (roxo — fase 3, desabilitado com tooltip até lá) e
`Dashboard KPI` (verde → rota do dashboard).

- **Busca:** nº do pedido (paridade). Melhoria barata: aceitar nome do cliente no
  mesmo campo (placeholder `Buscar nº pedido ou cliente`).
- **Data:** date picker; filtra pelo grupo de data prometida.
- **Tipo:** select com os tipos de `toledo_produtos.tipo`
  (`Trapézio 100 | Trapézio 25 | Trapézio 40 | Sanduíche | Forro | Outro`) —
  é o que habilita o fluxo "todas as forro → produção" junto da ação em massa.
- Implementação: querystring (`?q=&data=&tipo=`), processada server-side; `Filtrar`
  submete, `Limpar` volta pra rota limpa. KPIs **não** mudam com filtro (retratam o
  todo — comportamento do original).

---

## 9. Cores e estilo (hex aproximados, Tailwind slate/orange)

| Elemento | Hex aprox. | Tailwind |
|---|---|---|
| Barra de coluna / botão Filtrar | `#1e293b` | slate-800 |
| Barra de grupo data | `#334155` | slate-700 |
| Pill de total (data/categoria) | `#64748b` | slate-500 |
| Barra grupo atrasados/categoria | `#475569` (ícone lavanda `#c4b5fd`) | slate-600 / violet-300 |
| Sub-header tipo: fundo | `#f1f5f9` texto `#0f172a` | slate-100 / slate-900 |
| Card padrão | fundo `#ffffff`, borda `#e2e8f0` | white / slate-200 |
| Card HOJE | fundo `#fefce8`, borda esq. 4px `#f59e0b` | yellow-50 / amber-500 |
| Badge HOJE | fundo `#fde047`, texto `#713f12` | yellow-300 / yellow-900 |
| Card atrasado | contorno `#fca5a5` | red-300 |
| Badge N DIAS ATRÁS | fundo `#dc2626`, texto branco | red-600 |
| Badge/borda PRIORIDADE | `#f97316` | orange-500 |
| Barra do produto | fundo `#f1f5f9`, borda esq. `#3b82f6` | slate-100 / blue-500 |
| Tag PRETO | fundo `#262626` | neutral-800 |
| Tag CERÂMICA | fundo `#7f1d1d` | red-900 |
| Botão Produção | `#3b82f6` | blue-500 |
| Botão Finalizado | `#22c55e` | green-500 |
| Botão Aguardando | fundo `#f1f5f9`, texto `#475569` | slate-100/600 |
| X cancelar | texto `#dc2626` | red-600 |
| Ícones de métricas | `#f97316` | orange-500 |
| KPI atrasados | fundo `#fef2f2`, acento `#ef4444` | red-50 / red-500 |
| KPI para hoje | fundo `#fefce8`, acento `#f59e0b` | yellow-50 / amber-500 |
| Atalho Entregas | `#9333ea` | purple-600 |
| Atalho/botão Dashboard, Exportar Excel | `#16a34a` | green-600 |
| Exportar PDF | `#dc2626` | red-600 |
| Borda esq. do sub-header tipo | cor por tipo (donut do dashboard): sanduíche `#3b82f6`, forro branco `#94a3b8`, amadeirado claro `#d4a373`, amadeirado escuro `#92400e`, rústico `#b45309`, simples/galvalume `#64748b` | — |

Componentes: `Card`, `Badge`, `Btn`, `Kpi`, `Vazio`, `cls` de `src/components/ui.tsx`.
Tailwind puro, sem lib de UI (CONVENTIONS #5). Coluna vazia: `Vazio` com
"Nenhum pedido nesta etapa".

---

## 10. Regras puras (novo `src/domain/kanban.ts` + testes)

Sem imports de Next/Supabase (CONVENTIONS §Arquitetura):

- `agruparKanban(ops, hoje)` → estrutura coluna → grupos (atrasados por categoria
  no topo; datas ascendentes; tipo dentro da data) com totais `{peds, telhas, m2}`.
- `badgeDoCard(dataPrometida, status, hoje)` → `'HOJE' | {diasAtras: n} | null`
  (datas no fuso America/Sao_Paulo; **proibido `setDate(0)`/aritmética manual** —
  comparar strings `yyyy-mm-dd` geradas via `Intl` com timeZone).
- `formatarTotalizador({peds, telhas, m2})` → `"1 PED · 51 TELHAS · 288,50 M²"`.
- Testes: somas de subgrupo fecham com o grupo de data (casos reais dos prints:
  245,97 / 127,50 / 290,64); pedido 13315 (6 telhas de 4,85 = 29,10 m² —
  bate com o golden test de `area.ts`); singular `1 DIA ATRÁS`; virada de dia SP.

Consultas (server component, via `db()`): OPs com join em `toledo_pedidos`
(numero, previsao_producao, prioridade, cliente), `toledo_op_itens` →
`toledo_itens_pedido` (+ produto, cor, isolante, area_m2) → `toledo_medidas`
(quantidade p/ `totalTelhas`).

---

## 11. Aceite (Fase 1)

- [ ] Board com PENDENTE / EM PRODUÇÃO / FINALIZADO (7 dias); sem coluna EXPEDIÇÃO.
- [ ] Agrupamento duplo com os textos exatos: data `17/07/2026` + pill `5,90 m²`;
      tipo/categoria `N PED · N TELHAS · N,NN M²`; atrasados no topo por categoria.
- [ ] Somas de subgrupos fecham com o grupo (teste automatizado).
- [ ] Badges HOJE / N DIAS ATRÁS / PRIORIDADE conforme §6; tag de cor condicional.
- [ ] KPIs cruzando colunas (ATRASADOS e PARA HOJE) com n + m².
- [ ] Filtros por nº, data e tipo via querystring; Limpar reseta.
- [ ] Botões + drag + ação em massa; toda transição gera EVENTO_STATUS + auditoria.
- [ ] Cancelar exige motivo e vira CANCELADO (após migration da pendência §7.3).
- [ ] Refresh automático 30 s; datas via `fmtData`; números via `fmtNum`.
- [ ] `exigirPapel('pcp','producao')` na page e em toda server action.

---

## 12. Divergências e pendências registradas

| # | Item | Fonte | Situação |
|---|---|---|---|
| 1 | Coluna EXPEDIÇÃO não aparece em nenhum print; doc do sistema marca ⚠️ | prints × DOCUMENTACAO §3.3 | NÃO implementar; pergunta aberta em `DECISOES.md` (PLANO Parte 7 item 2) |
| 2 | Original não tem coluna FINALIZADO (card sai do board); plano fixa 3 colunas | prints/transcrição 01:36 × PLANO §3.1 | Seguimos o plano: coluna FINALIZADO com janela de 7 dias |
| 3 | Formato `N PED · N TELHAS · M²` só aparece no grupo de atrasados nos prints; plano cita como totalizador do nível tipo | prints × PLANO §3.1 | Formato completo adotado em todos os cabeçalhos de nível 2 (superset) |
| 4 | `CANCELADO` não existe no check da OP nem em `TRANSICOES_OP` | schema 001 / `status.ts` | Pendência: migration + extensão do domínio com testes (§7.3) |
| 5 | UI da ação em massa não capturada nos prints (só a fala 08:03) | transcrição | UI definida por nós (§7.2) |
| 6 | Visual do card com PRIORIDADE ativa não capturado | prints | Visual definido por nós (§6) |
| 7 | Pill de categoria no título só visível no card atrasado | prints | Adotada em todos os cards |
| 8 | Rodapé "Relatórios de Produção" existe no original (print 029b) e o plano não o cita no §3.1 | prints × PLANO | Mantido como link/atalho (§2 item 5) |
