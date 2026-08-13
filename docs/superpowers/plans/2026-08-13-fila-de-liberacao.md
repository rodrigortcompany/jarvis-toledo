# Fila de Liberação — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A liberação do financeiro passa a viver num lugar só — a fila do cockpit — mostrando só quem foi de fato ganho, e com o que é preciso para decidir sem abrir o pedido.

**Architecture:** A regra "quem está aguardando liberação" sai de dentro do cockpit e vira função de domínio, consumida pela fila (cockpit), pela tarja (contas a receber) e pelo aviso do detalhe. O botão de liberar existe num único lugar.

**Tech Stack:** Next.js 15 (App Router, Server Components), TypeScript, Supabase (service role via `@/lib/data`), Vitest, Tailwind.

**Spec:** `docs/superpowers/specs/2026-08-13-fila-de-liberacao-design.md`

## Global Constraints

- **Imports absolutos** (`@/...`). Nunca relativos — Constitution Art. VI.
- **Sem `any`.** Use tipos ou `unknown` com type guard.
- **Domínio não faz I/O.** `src/domain/*` recebe listas e devolve resposta.
- **Nenhuma conta de dinheiro no `.tsx`.** Todo número vem de função de domínio.
- **`numeric` do Postgres chega como string.** Normalize com `Number()` antes de somar.
- **Ciclo vermelho-verde obrigatório** em toda função nova ou alterada: escrever teste → ver FALHAR → implementar → ver PASSAR → commit.
- **Gate antes de cada commit:** `set -e; npx tsc --noEmit; npx vitest run`. Cadeia com `echo` no meio não interrompe.
- Comentários e mensagens de commit em **português**.
- NÃO faça push. NÃO faça deploy. NÃO rode `git checkout` em arquivo.

## O que já existe (não redescubra)

- `situacaoLiberacao(v: { etapa, temPedido, liberadoEm })` em `src/domain/crm.ts` — devolve `'N_A' | 'AGUARDANDO' | 'LIBERADO'`. **A regra correta já está aqui.**
- `src/domain/pendencia-liberacao.test.ts` — 5 testes guardando essa regra, inclusive um que confere a consulta de `app/painel/avisos.tsx`. **Ele não cobre o cockpit** — foi por isso que o cockpit escapou.
- `app/painel/avisos.tsx:70` — `pendentesDeLiberacao()`, a consulta CERTA: lê `toledo_negocios` com `eq('etapa','VENDIDO')`, pega os `pedido_id`, e filtra `toledo_pedidos` por `is('liberado_em', null)`.
- `conferirEntrada({ combinada, recebida })` em `src/domain/pagamento.ts` — devolve `{ situacao: 'SEM_ACORDO'|'ABAIXO'|'OK', falta }`.
- `bloqueiaLiberacao(estado)` em `src/domain/aprovacao-desconto.ts` — trava por desconto pendente.
- `podeLiberarProducao(perfil)` em `src/domain/fechamento-venda.ts` — quem pode liberar.

---

### Task 1: A regra sai do cockpit e vira domínio

Hoje a fila do cockpit é montada inline com `.is('liberado_em', null)` — e orçamento, por definição, tem `liberado_em` nulo. Todo orçamento do funil vira pendência do financeiro.

**Files:**
- Modify: `src/domain/crm.ts`
- Test: `src/domain/pendencia-liberacao.test.ts`

**Interfaces:**
- Produces:
  - `interface CandidatoLiberacao { pedido_id: string; etapa: string; liberado_em: string | null }`
  - `aguardandoLiberacao(candidatos: CandidatoLiberacao[]): string[]` — devolve os `pedido_id` que estão de fato aguardando

- [ ] **Step 1: Escrever o teste que falha**

Acrescente ao fim de `src/domain/pendencia-liberacao.test.ts`:

```ts
describe('a lista de quem aguarda liberação', () => {
  /**
   * 🔴 A regra existia como TEXTO NESTE ARQUIVO e a consulta do cockpit era
   * montada inline, sem passar por ela. Resultado em 13/08/2026: o cockpit
   * anunciava "5 orçamentos aguardando sua liberação" e só UM tinha sido ganho
   * — inclusive um de R$ 5,76 milhões que ninguém fechou.
   *
   * Regra que não é código vale onde alguém lembrou.
   */
  it('só entra quem foi GANHO e ainda não foi liberado', () => {
    const r = aguardandoLiberacao([
      { pedido_id: 'p1', etapa: 'VENDIDO', liberado_em: null },
      { pedido_id: 'p2', etapa: 'ORCAMENTO', liberado_em: null },
      { pedido_id: 'p3', etapa: 'NEGOCIACAO', liberado_em: null },
      { pedido_id: 'p4', etapa: 'VENDIDO', liberado_em: '2026-08-04T18:50:00Z' },
    ])
    expect(r).toEqual(['p1'])
  })

  it('lista vazia não quebra', () => {
    expect(aguardandoLiberacao([])).toEqual([])
  })

  /** Perdido não aguarda nada — a venda não aconteceu. */
  it('perdido fica de fora', () => {
    expect(aguardandoLiberacao([{ pedido_id: 'p1', etapa: 'PERDIDO', liberado_em: null }])).toEqual([])
  })
})
```

Acrescente `aguardandoLiberacao` ao `import` do topo do arquivo (ele já importa de `./crm`).

- [ ] **Step 2: Rodar e ver FALHAR**

```bash
npx vitest run src/domain/pendencia-liberacao.test.ts
```

Esperado: `aguardandoLiberacao is not a function`. Cole a saída no relatório.

- [ ] **Step 3: Implementar em `src/domain/crm.ts`**

Acrescente logo depois de `situacaoLiberacao`:

```ts
export interface CandidatoLiberacao {
  pedido_id: string
  /** Etapa do NEGÓCIO, não do pedido. */
  etapa: string
  liberado_em: string | null
}

/**
 * Quem está de fato aguardando a liberação do financeiro.
 *
 * 🔴 A REGRA VIVIA NUM TESTE. `situacaoLiberacao` sempre soube responder isto
 * para UM card; faltava a versão de lista, e cada tela montava a sua consulta.
 * O cockpit montava `.is('liberado_em', null)` — e orçamento, por definição,
 * tem `liberado_em` nulo. Em 13/08/2026 ele anunciava 5 pendências e só uma era
 * venda; as outras quatro eram orçamento que ninguém fechou, incluindo um de
 * R$ 5,76 milhões.
 *
 * ⚠️ Com 2 mil orçamentos por mês seriam 2 mil avisos. Quem olha a pilha para
 * de olhar, e a venda que está DE FATO travada some no meio.
 *
 * Reusa `situacaoLiberacao` de propósito: uma regra, um lugar.
 */
export function aguardandoLiberacao(candidatos: CandidatoLiberacao[]): string[] {
  return candidatos
    .filter((c) => situacaoLiberacao({ etapa: c.etapa as EtapaFunil, temPedido: true, liberadoEm: c.liberado_em }) === 'AGUARDANDO')
    .map((c) => c.pedido_id)
}
```

⚠️ Confira o nome real do tipo de etapa em `crm.ts` (`EtapaFunil`) antes de usar o cast. Se `situacaoLiberacao` aceitar `string`, tire o cast.

- [ ] **Step 4: Rodar e ver PASSAR**

```bash
npx vitest run src/domain/pendencia-liberacao.test.ts
```

- [ ] **Step 5: Gate e commit**

```bash
set -e
npx tsc --noEmit
npx vitest run
git add src/domain/crm.ts src/domain/pendencia-liberacao.test.ts
git commit -m "feat(financeiro): a regra de quem aguarda liberacao vira dominio

Ela existia como TEXTO num teste, e cada tela montava a propria consulta. O
cockpit montava .is('liberado_em', null) — e orcamento, por definicao, tem
liberado_em nulo. Anunciava 5 pendencias com 1 venda de verdade; as outras
quatro eram orcamento que ninguem fechou, incluindo um de R\$ 5,76 milhoes.

Reusa situacaoLiberacao, que ja sabia responder isso para UM card. Faltava a
versao de lista — e e nessa falta que cada tela improvisou a sua."
```

---

### Task 2: O cockpit passa a usar a regra

**Files:**
- Modify: `src/app/painel/financeiro/page.tsx:145-170`
- Test: `src/domain/pendencia-liberacao.test.ts`

**Interfaces:**
- Consumes: `aguardandoLiberacao` da Task 1

- [ ] **Step 1: Escrever a guarda que falha**

Acrescente ao `describe('a lista de quem aguarda liberação')`:

```ts
/**
 * ⚠️ A guarda de `avisos.tsx` (acima neste arquivo) existe desde 05/08 e não
 * cobria o cockpit — que é exatamente por onde o bug voltou. Toda tela que
 * monta a fila passa a ser conferida aqui.
 */
it('o COCKPIT usa a regra de domínio, não uma consulta própria', () => {
  const src = readFileSync(join(__dirname, '..', 'app/painel/financeiro/page.tsx'), 'utf8')
  expect(src).toContain('aguardandoLiberacao(')
  // O sintoma exato: filtrar só por liberação, sem olhar a etapa.
  const bloco = src.slice(src.indexOf('Fila de liberação'), src.indexOf('Semáforo'))
  expect(bloco).toContain("eq('etapa', 'VENDIDO')")
})
```

- [ ] **Step 2: Rodar e ver FALHAR**

```bash
npx vitest run src/domain/pendencia-liberacao.test.ts
```

- [ ] **Step 3: Trocar a consulta do cockpit**

Em `src/app/painel/financeiro/page.tsx`, substitua o bloco `// ── Fila de liberação ──` (a consulta atual, que hoje é só `.is('liberado_em', null)`) por:

```ts
  // ── Fila de liberação ──
  // 🔴 SÓ VENDA GANHA. A consulta antiga era `.is('liberado_em', null)` — e
  // orçamento, por definição, tem `liberado_em` nulo, então todo orçamento do
  // funil virava pendência do financeiro (13/08/2026: 5 anunciados, 1 real,
  // incluindo um de R$ 5,76 milhões que ninguém fechou).
  //
  // Mesmo caminho de `avisos.tsx`: os negócios GANHOS dizem quais documentos
  // entram; o domínio decide quem de fato aguarda.
  const { data: ganhosRaw } = await db()
    .from('toledo_negocios')
    .select('pedido_id, etapa, fechamento_forma_pagamento, entrada_valor')
    .eq('etapa', 'VENDIDO')
    .not('pedido_id', 'is', null)
    .limit(200)
  const ganhos = ((ganhosRaw ?? []) as unknown as {
    pedido_id: string
    etapa: string
    fechamento_forma_pagamento: string | null
    entrada_valor: number | string | null
  }[])

  const { data: docsRaw } = ganhos.length
    ? await db()
        .from('toledo_pedidos')
        .select('id, numero, criado_em, valor_total, liberado_em, desconto_aprovacao, desconto_solicitado_pct, cliente:cliente_id(nome)')
        .in('id', ganhos.map((g) => g.pedido_id))
        .limit(200)
    : { data: [] }
  const docs = ((docsRaw ?? []) as unknown as {
    id: string
    numero: number
    criado_em: string
    valor_total: number | string | null
    liberado_em: string | null
    desconto_aprovacao: string | null
    desconto_solicitado_pct: number | string | null
    cliente: { nome: string } | null
  }[])

  const etapaPorPedido = new Map(ganhos.map((g) => [g.pedido_id, g.etapa]))
  const idsAguardando = new Set(
    aguardandoLiberacao(
      docs.map((d) => ({ pedido_id: d.id, etapa: etapaPorPedido.get(d.id) ?? '', liberado_em: d.liberado_em })),
    ),
  )
```

E troque a montagem de `aguardandoLiberacao` (a variável local que hoje mapeia `liberacaoRaw`) para partir de `docs.filter((d) => idsAguardando.has(d.id))`, mantendo o cálculo de `total`, `pago` e `saldo` como está.

⚠️ **Renomeie a variável local** se ela colidir com a função importada. Sugestão: `filaLiberacao`. O `tsc` acusa; corrija seguindo o erro.

- [ ] **Step 4: Rodar e ver PASSAR**

```bash
set -e
npx tsc --noEmit
npx vitest run src/domain/pendencia-liberacao.test.ts
```

- [ ] **Step 5: Conferir contra o banco**

```bash
npm run build 2>&1 | grep -E "Compiled successfully|Failed"
```

- [ ] **Step 6: Commit**

```bash
git add src/app/painel/financeiro/page.tsx src/domain/pendencia-liberacao.test.ts
git commit -m "fix(financeiro): a fila do cockpit so mostra venda GANHA

A consulta era .is('liberado_em', null), e orcamento tem liberado_em nulo por
definicao — entao todo orcamento do funil virava pendencia do financeiro. Em
13/08 o cockpit anunciava 5 e so 1 era venda; um dos outros quatro era de
R\$ 5,76 milhoes que ninguem fechou.

A guarda de avisos.tsx existia desde 05/08 e nao cobria o cockpit: era por ali
que o bug voltava. Agora ela confere as duas telas.

O contador vai de 5 pra 1. Nao e regressao — e o numero certo aparecendo."
```

---

### Task 3: A fila mostra o que hoje obriga a abrir o pedido

**Files:**
- Modify: `src/app/painel/financeiro/page.tsx` (o bloco de render da fila, hoje em ~L218-260)

**Interfaces:**
- Consumes: `conferirEntrada` de `@/domain/pagamento`, `bloqueiaLiberacao` de `@/domain/aprovacao-desconto`, e os campos que a Task 2 passou a trazer

- [ ] **Step 1: Enriquecer as linhas da fila**

Depois da montagem de `filaLiberacao`, acrescente:

```ts
  // O que a pessoa precisa para decidir sem abrir o pedido.
  const acordoPorPedido = new Map(ganhos.map((g) => [g.pedido_id, g]))
  const linhasFila = filaLiberacao.map((p) => {
    const acordo = acordoPorPedido.get(p.id)
    const combinada = acordo?.entrada_valor != null ? Number(acordo.entrada_valor) : null
    return {
      ...p,
      forma: acordo?.fechamento_forma_pagamento ?? null,
      entrada: conferirEntrada({ combinada, recebida: p.pago }),
      combinada,
      // Desconto acima da alçada TRAVA a liberação no servidor. Mostrar o botão
      // verde e deixar clicar para tomar erro é fazer a pessoa descobrir a
      // regra pelo tropeço.
      travado: bloqueiaLiberacao(p.desconto_aprovacao as Parameters<typeof bloqueiaLiberacao>[0]),
      desconto: p.desconto_solicitado_pct != null ? Number(p.desconto_solicitado_pct) : null,
    }
  })
```

- [ ] **Step 2: Trocar o render da fila**

No `<tbody>` da fila, cada linha passa a ter a coluna do acordo e o botão condicional:

```tsx
{linhasFila.map((p) => (
  <tr key={p.id} className="border-t border-amber-200/60">
    <td className="py-2 font-semibold text-grafite">ORC {p.numero}/26</td>
    <td className="py-2 text-gray-700">{p.cliente}</td>
    <td className="py-2 text-right tnum">{reais(p.total)}</td>
    <td className="py-2 text-right tnum text-verde-escuro">{reais(p.pago)}</td>
    <td className="py-2 text-right tnum font-semibold text-red-700">{reais(p.saldo)}</td>
    <td className="py-2 text-xs">
      {/* O combinado na venda, ao lado do que entrou. */}
      {p.entrada.situacao === 'ABAIXO' && (
        <span className="text-amber-900">
          {p.forma ?? '—'}, entrada R$ {fmtNum(p.combinada ?? 0)} — faltam R$ {fmtNum(p.entrada.falta)}
        </span>
      )}
      {p.entrada.situacao === 'OK' && <span className="text-verde-escuro">entrada acordada recebida</span>}
      {p.entrada.situacao === 'SEM_ACORDO' && <span className="text-gray-400">sem entrada acordada</span>}
      <span className="ml-2 text-gray-400">· espera desde {fmtData(p.criado_em)}</span>
    </td>
    <td className="py-2 text-right">
      {p.travado ? (
        <span className="text-xs font-semibold text-red-700" title="A aprovação do desconto vem antes da liberação.">
          🔒 desconto de {p.desconto ?? '—'}% aguardando aprovação
        </span>
      ) : (
        <form action={liberarPedido}>
          <input type="hidden" name="pedido_id" value={p.id} />
          <BtnSubmit variante={p.saldo > 0 || p.entrada.situacao === 'ABAIXO' ? 'perigo' : 'primario'}>
            {p.saldo > 0 || p.entrada.situacao === 'ABAIXO' ? 'Liberar mesmo assim' : 'Liberar'}
          </BtnSubmit>
        </form>
      )}
    </td>
  </tr>
))}
```

⚠️ Confira o nome real do componente de botão em uso no arquivo (`BtnSubmit` ou outro) e a assinatura de `variante` antes de escrever. Siga o que já está lá.

Acrescente a coluna nova ao `<thead>`: `<th>Acordo</th>`.

- [ ] **Step 3: A fila cai sozinha, e diz que caiu**

A spec exige: *"consulta que falha derruba a fila, não o cockpit, e diz que falhou em vez de mostrar zero. Zero e 'não consegui ler' são coisas diferentes"*.

Hoje as duas consultas usam `const { data } = await` e descartam o `error` — falha vira lista vazia, e a fila some como se não houvesse nada a liberar. Capture o erro nas duas leituras da Task 2:

```ts
  const { data: ganhosRaw, error: erroGanhos } = await db()...
  const { data: docsRaw, error: erroDocs } = ganhos.length ? await db()... : { data: [], error: null }
  const filaFalhou = Boolean(erroGanhos || erroDocs)
```

E no render, antes do bloco da fila:

```tsx
{filaFalhou && (
  <Card className="mb-6 border-l-4 border-l-red-500 p-3 text-sm text-red-700">
    Não deu para carregar a fila de liberação. O que aparece abaixo pode estar incompleto — recarregue antes de
    concluir que não há nada a liberar.
  </Card>
)}
```

⚠️ A fila continua renderizando o que conseguiu ler. Sumir com ela esconderia também o que deu certo; mostrar zero calado seria pior ainda, porque "não há o que liberar" e "não consegui perguntar" viram a mesma tela.

- [ ] **Step 4: Gate**

```bash
set -e
npx tsc --noEmit
npx vitest run
npm run build 2>&1 | tail -20
```

O build é obrigatório: `tsc` não pega erro de Server Component.

- [ ] **Step 5: Commit**

```bash
git add src/app/painel/financeiro/page.tsx
git commit -m "feat(financeiro): a fila mostra o que hoje obriga a abrir o pedido

Ela respondia QUANTO (total, pago, saldo) e nao respondia SE PODE. Agora traz
o combinado na venda ao lado do que entrou, ha quanto tempo espera, e trava
com o motivo quando o desconto acima da alcada ainda nao foi aprovado —
bloqueiaLiberacao ja barrava no servidor, e a fila mostrava o botao verde do
mesmo jeito, fazendo a pessoa descobrir a regra pelo tropeco.

O botao diz 'Liberar' quando o pagamento esta em dia e 'Liberar mesmo assim' so
quando ha saldo ou entrada faltando. Aviso de excecao usado sempre vira ruido."
```

---

### Task 4: O botão sai do detalhe, e Contas a receber ganha a tarja

**Files:**
- Modify: `src/app/painel/pedidos/[id]/detalhe.tsx` (bloco "Liberação do financeiro", ~L660-685)
- Modify: `src/app/painel/financeiro/a-receber/page.tsx`
- Test: `src/domain/pendencia-liberacao.test.ts`

- [ ] **Step 1: Escrever a guarda que falha**

```ts
/**
 * 🔴 UM ENDEREÇO PARA A DECISÃO.
 *
 * Liberar manda cortar bobina. Dois botões em duas telas é o padrão de caminho
 * paralelo que custou quatro correções na semana de 11 a 13/08 — um deles
 * sempre acaba com uma regra a menos.
 *
 * O detalhe continua sendo onde se CONFERE; o cockpit é onde se DECIDE.
 */
it('o detalhe do pedido não libera — só o cockpit', () => {
  const src = readFileSync(join(__dirname, '..', 'app/painel/pedidos/[id]/detalhe.tsx'), 'utf8')
  expect(src).not.toContain('action={liberarPedido}')
})

/** ⚠️ O override de produção é OUTRA ação e continua onde está. */
it('o override de produção continua no detalhe', () => {
  const src = readFileSync(join(__dirname, '..', 'app/painel/pedidos/[id]/detalhe.tsx'), 'utf8')
  expect(src).toContain('enviarParaProducao')
})
```

- [ ] **Step 2: Rodar e ver FALHAR**

```bash
npx vitest run src/domain/pendencia-liberacao.test.ts
```

- [ ] **Step 3: Trocar o bloco do detalhe**

Em `detalhe.tsx`, no bloco "Liberação do financeiro", substitua o `<form action={liberarPedido}>` por:

```tsx
<Link
  href="/painel/financeiro"
  className="inline-flex items-center rounded-lg border border-amber-400 bg-white px-3.5 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-50"
>
  Liberar no cockpit do financeiro →
</Link>
```

Mantenha tudo que já está ali: o aviso de aguardando, a trava do desconto, e o bloco de "Combinado na venda × Recebido" (adicionado em 13/08). Só o botão sai.

Remova o `liberarPedido` do `import` se ele ficar sem uso — o `tsc` acusa.

⚠️ **NÃO toque** no bloco "Produção" nem em `enviarParaProducao`. É outra ação.

- [ ] **Step 4: A tarja em Contas a receber**

Em `src/app/painel/financeiro/a-receber/page.tsx`, depois do `<PageHeader>`, acrescente:

```tsx
{/* Liberar é AUTORIZAR, não receber — por isso aqui é só a tarja, e o botão
    vive no cockpit. Esta tela é carteira, aging e DSO: dinheiro de pedido JÁ
    liberado. */}
{nAguardando > 0 && (
  <Card className="mb-4 border-amber-300 bg-amber-50/60 p-3 text-sm">
    <span className="font-semibold text-amber-900">
      {nAguardando} venda(s) aguardando liberação
    </span>
    <span className="text-amber-800"> — elas ainda não são carteira.{' '}</span>
    <Link href="/painel/financeiro" className="font-semibold text-verde-escuro underline">
      Liberar no cockpit
    </Link>
  </Card>
)}
```

E monte `nAguardando` com a MESMA função de domínio — copie o padrão da consulta da Task 2 (negócios `VENDIDO` → `aguardandoLiberacao`). Não escreva uma terceira consulta com regra própria.

- [ ] **Step 5: Gate**

```bash
set -e
npx tsc --noEmit
npx vitest run
npm run build 2>&1 | tail -20
```

- [ ] **Step 6: Commit**

```bash
git add src/app/painel/pedidos/[id]/detalhe.tsx src/app/painel/financeiro/a-receber/page.tsx src/domain/pendencia-liberacao.test.ts
git commit -m "feat(financeiro): a liberacao passa a ter um endereco so

O botao sai do detalhe do orcamento. Liberar manda cortar bobina — dois botoes
em duas telas e o padrao de caminho paralelo que custou quatro correcoes de 11
a 13/08, e um deles sempre acaba com uma regra a menos.

O detalhe continua sendo onde se CONFERE (o aviso, a trava do desconto e o
combinado x recebido ficam) e ganha o link pro cockpit, que e onde se DECIDE.

Contas a receber ganha so uma tarja: liberar e autorizar, nao receber, e aquela
tela e carteira, aging e DSO — dinheiro de pedido JA liberado.

O override de producao NAO se move: e outra acao, do PCP, sobre um pedido
especifico que ja esta sendo trabalhado."
```

---

### Task 5: Varredura contra o banco real

**Files:**
- Create: `qa/fila-liberacao.test.ts`

- [ ] **Step 1: Escrever a varredura**

Crie `qa/fila-liberacao.test.ts`:

```ts
/**
 * A FILA DO COCKPIT CONTRA O BANCO DE VERDADE.
 *
 * 13/08/2026: o cockpit anunciava 5 pendências e só UMA era venda ganha — as
 * outras quatro eram orçamento que ninguém fechou, incluindo um de R$ 5,76
 * milhões. A consulta filtrava `liberado_em is null`, e orçamento tem
 * `liberado_em` nulo por definição.
 *
 * 🔴 SÓ LEITURA. Diferente dos outros testes de `qa/`, este não cria nem apaga
 * nada: a fila é conferida contra o dado que já existe no banco de produção.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { aguardandoLiberacao } from '@/domain/crm'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)

async function sel<T>(tabela: string, query: string): Promise<T[]> {
  const r = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${tabela}?${query}`, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
  })
  if (!r.ok) throw new Error(`${tabela}: ${r.status} ${await r.text()}`)
  return r.json()
}

interface NegocioRow { pedido_id: string | null; etapa: string }
interface PedidoRow { id: string; numero: number; liberado_em: string | null }

let negocios: NegocioRow[] = []
let pedidos: PedidoRow[] = []

beforeAll(async () => {
  negocios = await sel<NegocioRow>('toledo_negocios', 'select=pedido_id,etapa&pedido_id=not.is.null')
  pedidos = await sel<PedidoRow>('toledo_pedidos', 'select=id,numero,liberado_em')
})

describe('fila de liberação × banco real', () => {
  const monta = () => {
    const etapaPorPedido = new Map(negocios.map((n) => [String(n.pedido_id), n.etapa]))
    return aguardandoLiberacao(
      pedidos
        .filter((p) => etapaPorPedido.has(p.id))
        .map((p) => ({ pedido_id: p.id, etapa: etapaPorPedido.get(p.id) ?? '', liberado_em: p.liberado_em })),
    )
  }

  it('tudo que entra na fila é venda GANHA e não liberada', () => {
    const etapaPorPedido = new Map(negocios.map((n) => [String(n.pedido_id), n.etapa]))
    const porId = new Map(pedidos.map((p) => [p.id, p]))
    const fila = monta()
    // eslint-disable-next-line no-console
    console.log(`\n  ℹ️  ${fila.length} venda(s) aguardando liberação de verdade.\n`)
    for (const id of fila) {
      expect(etapaPorPedido.get(id)).toBe('VENDIDO')
      expect(porId.get(id)?.liberado_em).toBeNull()
    }
  })

  /**
   * ⚠️ O teste que teria pego o bug de 13/08. Orçamento em negociação tem
   * `liberado_em` nulo e passava no filtro antigo.
   */
  it('nenhum orçamento em negociação aparece na fila', () => {
    const fila = new Set(monta())
    const emNegociacao = negocios.filter((n) => ['LEAD', 'PROSPECTANDO', 'BRIEFING', 'ORCAMENTO', 'NEGOCIACAO'].includes(n.etapa))
    const vazados = emNegociacao.filter((n) => fila.has(String(n.pedido_id)))
    expect(vazados).toEqual([])
  })

  it('pedido já liberado não volta para a fila', () => {
    const fila = new Set(monta())
    for (const p of pedidos.filter((x) => x.liberado_em != null)) {
      expect(fila.has(p.id)).toBe(false)
    }
  })
})
```

- [ ] **Step 2: Rodar**

```bash
npm run qa
```

Cole a saída no relatório, incluindo quantos negócios entraram em cada conjunto.

Se algum orçamento em negociação aparecer na fila, **NÃO ajuste o teste** — é achado, e é exatamente o que ele existe para pegar. Reporte e pare.

- [ ] **Step 3: Gate completo e commit**

```bash
set -e
npx tsc --noEmit
npx vitest run
npm run qa
npm run build 2>&1 | grep -E "Compiled successfully|Failed"
git add qa/fila-liberacao.test.ts
git commit -m "test(financeiro): varredura da fila de liberacao contra o banco

Le o dado real e confere que a fila devolve so venda ganha e nao liberada. Se
alguem voltar a filtrar por liberado_em sozinho — que foi o bug de 13/08 — ele
fica vermelho.

So leitura: aqui nao ha setup nem limpeza, a fila e conferida contra o que ja
existe no banco."
```

---

## Notas para quem executar

**O que NÃO fazer:**

- Não escrever uma terceira consulta de "quem aguarda liberação". São três telas (cockpit, contas a receber, avisos) e UMA regra — foi a falta dela que causou o bug.
- Não mexer no override de produção (`enviarParaProducao`). É outra ação, de outro setor, e ficou decidido em 12/08 quem pode chamá-la.
- Não mexer em `podeLiberarProducao` nem em quem pode liberar. Fora de escopo.
- Não mostrar quantidade, medidas, cor ou perfil na fila. Quem precisa disso está conferindo o produto, e está a um clique.
- Não remover o bloco "Combinado × Recebido" do detalhe do pedido — ele foi adicionado hoje e continua valendo lá.

**O que esperar:** o contador do cockpit vai de **5 para 1**. É o número certo aparecendo pela primeira vez, não regressão.

**Se um teste antigo quebrar:** provavelmente é a guarda de `avisos.tsx` em `pendencia-liberacao.test.ts`, que confere texto-fonte. Leia o que ela exige antes de mudar qualquer coisa — ela existe desde 05/08 e guarda a mesma regra.
