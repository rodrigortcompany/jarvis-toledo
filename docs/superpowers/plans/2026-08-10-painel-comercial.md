# Painel Comercial — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ligar os onze indicadores comerciais numa tela em `/painel/comercial/painel`, alimentada pelo domínio `painel-comercial` que já existe e nunca foi consumido.

**Architecture:** Um Server Component faz uma passada de leitura em sete tabelas, entrega listas prontas ao domínio (que não faz I/O) e distribui números já calculados para onze blocos isolados. O filtro de período vive na query string. Nenhuma aritmética de dinheiro no `.tsx`.

**Tech Stack:** Next.js 15 (App Router, Server Components), TypeScript, Supabase (service role via `@/lib/data`), Vitest, Tailwind.

**Spec:** `docs/superpowers/specs/2026-08-09-painel-comercial-design.md`

## Global Constraints

- **Imports absolutos** (`@/...`). Nunca relativos — Constitution Art. VI.
- **Sem `any`.** Use tipos ou `unknown` com type guard.
- **Domínio não faz I/O.** `src/domain/*` recebe listas e devolve números.
- **Nenhuma conta de dinheiro no `.tsx`.** Todo número vem de função de domínio.
- **`numeric` do Postgres chega como string.** Sempre normalizar com `Number()` antes de somar.
- **Guard:** `guardComercial()` — PCP; admin sempre passa.
- **Rótulo de etapa vem de `toledo_etapas_funil.rotulo`**, nunca da chave interna.
- **Ciclo vermelho-verde obrigatório** em toda função nova ou alterada: escrever teste → ver FALHAR → implementar → ver PASSAR → commit.
- **Gate antes de cada commit:** `npx tsc --noEmit && npx vitest run`. Use `set -e` — cadeia com `echo` no meio não interrompe.
- Comentários e mensagens de commit em **português**.

---

### Task 1: Faturamento passa a usar a competência do DRE

O sistema tem **duas regras** para dizer em que mês um pedido caiu. O DRE usa `noPeriodo` (`vendido_em ?? liberado_em ?? criado_em`); `faturamentoDoPeriodo` usa só `liberado_em`. Hoje concordam porque `vendido_em` está nulo nos 4 pedidos — o importador de PDF preenche esse campo, e no dia em que preencher o mesmo pedido cai em meses diferentes nas duas telas.

**Files:**
- Modify: `src/domain/painel-comercial.ts` (interface `PedidoBI`, função `faturamentoDoPeriodo`)
- Test: `src/domain/painel-comercial.test.ts`

**Interfaces:**
- Consumes: `noPeriodo(p: DatasDoPedido, inicioMs: number, fimMs: number): boolean` de `@/domain/competencia`
- Produces: `PedidoBI` ganha `vendido_em?: string | null` e `criado_em?: string | null`. `faturamentoDoPeriodo(pedidos, iniMs, fimMs): Faturamento` mantém a assinatura.

- [ ] **Step 1: Escrever o teste que falha**

Em `src/domain/painel-comercial.test.ts`, acrescente:

```ts
describe('faturamento usa a MESMA competência do DRE', () => {
  /**
   * 🔴 Duas regras para o mesmo mês é como o Kaique vê dois faturamentos.
   * O DRE atribui por `vendido_em ?? liberado_em ?? criado_em`.
   */
  const AGO = [Date.parse('2026-08-01T00:00:00-03:00'), Date.parse('2026-09-01T00:00:00-03:00')] as const
  const SET = [Date.parse('2026-09-01T00:00:00-03:00'), Date.parse('2026-10-01T00:00:00-03:00')] as const

  it('vendido em agosto e liberado em setembro cai em AGOSTO, como no DRE', () => {
    const p: PedidoBI = {
      id: '1', valor_total: 1000, vendedor_id: null,
      vendido_em: '2026-08-28T10:00:00-03:00',
      liberado_em: '2026-09-02T10:00:00-03:00',
    }
    expect(faturamentoDoPeriodo([p], AGO[0], AGO[1]).total).toBe(1000)
    expect(faturamentoDoPeriodo([p], SET[0], SET[1]).total).toBe(0)
  })

  it('sem vendido_em, a liberação manda — comportamento de hoje, preservado', () => {
    const p: PedidoBI = {
      id: '1', valor_total: 500, vendedor_id: null,
      vendido_em: null, liberado_em: '2026-08-10T10:00:00-03:00',
    }
    expect(faturamentoDoPeriodo([p], AGO[0], AGO[1]).total).toBe(500)
  })

  it('orçamento NÃO liberado nunca é receita, mesmo com vendido_em preenchido', () => {
    const p: PedidoBI = {
      id: '1', valor_total: 900, vendedor_id: null,
      vendido_em: '2026-08-05T10:00:00-03:00', liberado_em: null,
    }
    expect(faturamentoDoPeriodo([p], AGO[0], AGO[1]).total).toBe(0)
    expect(faturamentoDoPeriodo([p], AGO[0], AGO[1]).pedidos).toBe(0)
  })
})
```

- [ ] **Step 2: Rodar e ver FALHAR**

```bash
npx vitest run src/domain/painel-comercial.test.ts
```

Esperado: o primeiro teste falha (`expected 0 to be 1000`) — hoje a função só olha `liberado_em`, então o pedido cai em setembro.

- [ ] **Step 3: Implementar**

Em `src/domain/painel-comercial.ts`, acrescente o import e os dois campos, e troque o filtro:

```ts
import { noPeriodo } from '@/domain/competencia'
```

```ts
export interface PedidoBI {
  id: string
  valor_total: number | null
  /** Liberação do financeiro — sem ela não há receita. */
  liberado_em: string | null
  vendedor_id: string | null
  /**
   * Data explícita da venda; só o importador do ERP preenche.
   *
   * 🔴 Entra aqui porque o MÊS do faturamento sai de `noPeriodo`, a mesma
   * função do DRE. Sem estes dois campos o painel atribuiria o pedido a um mês
   * e o DRE a outro, e ninguém saberia qual dos dois olhar.
   */
  vendido_em?: string | null
  criado_em?: string | null
}
```

```ts
export function faturamentoDoPeriodo(pedidos: PedidoBI[], iniMs: number, fimMs: number): Faturamento {
  // Duas condições, e as duas importam: só pedido LIBERADO é receita, e a
  // COMPETÊNCIA decide em que mês ele cai (a mesma regra do DRE).
  const liberados = pedidos.filter((p) => p.liberado_em != null && noPeriodo(p, iniMs, fimMs))
  const total = r2(liberados.reduce((a, p) => a + n(p.valor_total), 0))
  // Divisão só quando há o que dividir: ticket de um mês sem venda é 0, não NaN.
  return { total, pedidos: liberados.length, ticketMedio: liberados.length > 0 ? r2(total / liberados.length) : 0 }
}
```

- [ ] **Step 4: Rodar e ver PASSAR**

```bash
npx vitest run src/domain/painel-comercial.test.ts
```

Esperado: todos verdes, inclusive os 18 que já existiam.

- [ ] **Step 5: Confirmar o ciclo vermelho-verde**

Reverta o filtro para `noIntervalo(p.liberado_em, iniMs, fimMs)`, rode o teste, confirme que **falha**, e restaure. Teste que nunca ficou vermelho não prova nada.

- [ ] **Step 6: Commit**

```bash
npx tsc --noEmit && npx vitest run
git add src/domain/painel-comercial.ts src/domain/painel-comercial.test.ts
git commit -m "fix(bi): faturamento passa a usar a competencia do DRE

Duas regras para o mesmo mes: o DRE atribui por vendido_em ?? liberado_em ??
criado_em; faturamentoDoPeriodo usava so liberado_em. Hoje concordam porque
vendido_em esta nulo nos 4 pedidos — o importador de PDF preenche esse campo,
e no dia em que preencher o mesmo pedido cai em meses diferentes nas duas
telas, sem nenhum dos dois estar errado."
```

---

### Task 2: `valorPorAtividadeGlobal`

Indicador 11: quanto vale cada toque que o time deu.

**Files:**
- Modify: `src/domain/painel-comercial.ts`
- Test: `src/domain/painel-comercial.test.ts`

**Interfaces:**
- Produces: `valorPorAtividadeGlobal(faturado: number, atividadesRealizadas: number): number | null`

- [ ] **Step 1: Escrever o teste que falha**

```ts
describe('R$ por atividade', () => {
  it('divide o faturamento pelas atividades realizadas', () => {
    expect(valorPorAtividadeGlobal(30000, 60)).toBe(500)
  })

  /**
   * ⚠️ `null`, não zero e não Infinity. "Não dá para dividir" é uma resposta
   * diferente de "cada atividade vale nada" — e a tela precisa poder mostrar
   * "sem atividade no período" em vez de R$ 0,00.
   */
  it('sem atividade, devolve null', () => {
    expect(valorPorAtividadeGlobal(30000, 0)).toBeNull()
    expect(valorPorAtividadeGlobal(30000, -3)).toBeNull()
    expect(valorPorAtividadeGlobal(30000, Number.NaN)).toBeNull()
  })

  it('mês sem faturamento vale zero por atividade, e isso é um número real', () => {
    expect(valorPorAtividadeGlobal(0, 40)).toBe(0)
  })

  it('arredonda em centavos', () => {
    expect(valorPorAtividadeGlobal(1000, 3)).toBe(333.33)
  })
})
```

- [ ] **Step 2: Rodar e ver FALHAR**

```bash
npx vitest run src/domain/painel-comercial.test.ts -t "R\$ por atividade"
```

Esperado: `valorPorAtividadeGlobal is not defined`.

- [ ] **Step 3: Implementar**

```ts
// ─── R$ por atividade ───────────────────────────────────────────────────────

/**
 * Quanto de faturamento cada atividade realizada gerou.
 *
 * PEDIDO (Rodrigo, 09/08/2026): "quanto vale cada atividade" — um número só,
 * para saber se aumentar esforço está virando dinheiro.
 *
 * ⚠️ O divisor inclui atividade marcada à mão, que o Thiago já apontou ser
 * inflada. A tela imprime a ressalva ao lado do número; usar só o verificável
 * ignoraria visita, reunião e WhatsApp de verdade.
 */
export function valorPorAtividadeGlobal(faturado: number, atividadesRealizadas: number): number | null {
  if (!Number.isFinite(atividadesRealizadas) || atividadesRealizadas <= 0) return null
  return r2(n(faturado) / atividadesRealizadas)
}
```

- [ ] **Step 4: Rodar e ver PASSAR**

```bash
npx vitest run src/domain/painel-comercial.test.ts
```

- [ ] **Step 5: Commit**

```bash
npx tsc --noEmit && npx vitest run
git add src/domain/painel-comercial.ts src/domain/painel-comercial.test.ts
git commit -m "feat(bi): R\$ por atividade — quanto vale cada toque do time

Zero atividade devolve null, nao zero nem Infinity: 'nao da para dividir' e
resposta diferente de 'cada atividade vale nada'."
```

---

### Task 3: `atividadesPorUsuarioEFunil`

Indicador 10: atividades por pessoa × tipo de funil (Novo / Recorrência).

**Files:**
- Modify: `src/domain/painel-comercial.ts` (interfaces `AtividadeBI` e `NegocioBI`)
- Test: `src/domain/painel-comercial.test.ts`

**Interfaces:**
- Consumes: `noIntervalo(iso, iniMs, fimMs): boolean` (mesmo arquivo)
- Produces:
  - `AtividadeBI` ganha `negocio_id?: string | null`
  - `NegocioBI` ganha `tipo_funil?: string | null`
  - `interface AtividadePorUsuarioFunil { usuario_id: string; funil: string; concluidas: number; planejadas: number }`
  - `atividadesPorUsuarioEFunil(atividades: AtividadeBI[], negocios: NegocioBI[], iniMs: number, fimMs: number): AtividadePorUsuarioFunil[]`

- [ ] **Step 1: Escrever o teste que falha**

```ts
describe('atividades por usuário e por funil', () => {
  const INI = Date.parse('2026-08-01T00:00:00-03:00')
  const FIM = Date.parse('2026-09-01T00:00:00-03:00')

  const NEGOCIOS: NegocioBI[] = [
    { id: 'n1', etapa: 'LEAD', vendedor_id: 'u1', valor_estimado: 0, criado_em: '2026-08-01T09:00:00-03:00', tipo_funil: 'NOVO' },
    { id: 'n2', etapa: 'LEAD', vendedor_id: 'u1', valor_estimado: 0, criado_em: '2026-08-01T09:00:00-03:00', tipo_funil: 'RECORRENCIA' },
  ]
  const at = (usuario_id: string | null, negocio_id: string | null, concluida: boolean): AtividadeBI => ({
    usuario_id, negocio_id, tipo: 'LIGACAO', concluida, ts: '2026-08-10T10:00:00-03:00',
  })

  it('separa a mesma pessoa por tipo de funil', () => {
    const r = atividadesPorUsuarioEFunil(
      [at('u1', 'n1', true), at('u1', 'n1', true), at('u1', 'n2', true)],
      NEGOCIOS, INI, FIM,
    )
    expect(r).toEqual([
      { usuario_id: 'u1', funil: 'NOVO', concluidas: 2, planejadas: 0 },
      { usuario_id: 'u1', funil: 'RECORRENCIA', concluidas: 1, planejadas: 0 },
    ])
  })

  it('conta concluída e planejada separadamente', () => {
    const r = atividadesPorUsuarioEFunil([at('u1', 'n1', true), at('u1', 'n1', false)], NEGOCIOS, INI, FIM)
    expect(r[0]).toEqual({ usuario_id: 'u1', funil: 'NOVO', concluidas: 1, planejadas: 1 })
  })

  /**
   * ⚠️ Atividade órfã não pode sumir da conta. Ela existe, alguém gastou tempo
   * nela — some do relatório é pior que aparecer num balde chamado SEM FUNIL.
   */
  it('atividade sem negócio e sem dono aparece, num balde próprio', () => {
    const r = atividadesPorUsuarioEFunil([at(null, null, true)], NEGOCIOS, INI, FIM)
    expect(r).toEqual([{ usuario_id: 'SEM DONO', funil: 'SEM FUNIL', concluidas: 1, planejadas: 0 }])
  })

  it('atividade fora do período não entra', () => {
    const fora: AtividadeBI = { usuario_id: 'u1', negocio_id: 'n1', tipo: 'LIGACAO', concluida: true, ts: '2026-07-10T10:00:00-03:00' }
    expect(atividadesPorUsuarioEFunil([fora], NEGOCIOS, INI, FIM)).toEqual([])
  })
})
```

- [ ] **Step 2: Rodar e ver FALHAR**

```bash
npx vitest run src/domain/painel-comercial.test.ts -t "atividades por usuário e por funil"
```

Esperado: `atividadesPorUsuarioEFunil is not defined`.

- [ ] **Step 3: Implementar**

Acrescente os campos nas interfaces existentes:

```ts
export interface NegocioBI {
  id: string
  etapa: string
  vendedor_id: string | null
  valor_estimado: number | null
  criado_em: string
  ganho_em?: string | null
  perdido_em?: string | null
  motivo_perda?: string | null
  /** NOVO | RECORRENCIA — separa prospecção de cliente que já compra. */
  tipo_funil?: string | null
  /**
   * Documento gerado por este negócio.
   *
   * ⚠️ É POR AQUI que o ciclo de venda acha o pedido. Casar por vendedora faria
   * qualquer pedido dela virar o pedido deste negócio, e a conta mediria a
   * distância entre coisas sem relação.
   */
  pedido_id?: string | null
}

export interface AtividadeBI {
  usuario_id: string | null
  tipo: string
  concluida: boolean
  /** Quando foi concluída ou agendada — o que põe a atividade no período. */
  ts: string
  /** Negócio a que pertence; é por ele que se descobre o tipo de funil. */
  negocio_id?: string | null
}
```

E a função:

```ts
// ─── Atividades por usuário e funil ─────────────────────────────────────────

export interface AtividadePorUsuarioFunil {
  usuario_id: string
  /** NOVO | RECORRENCIA | SEM FUNIL */
  funil: string
  concluidas: number
  planejadas: number
}

/**
 * Quem tocou o quê, separado por tipo de funil.
 *
 * PEDIDO (Rodrigo, 09/08/2026): "atividades por usuário por funil".
 *
 * ⚠️ Atividade órfã (sem dono ou sem negócio) cai em `SEM DONO` / `SEM FUNIL`
 * em vez de ser descartada. Alguém gastou tempo nela; sumir do relatório é pior
 * do que aparecer num balde identificado — e um balde com número alto é sinal
 * de dado sujo, que é informação útil.
 */
export function atividadesPorUsuarioEFunil(
  atividades: AtividadeBI[],
  negocios: NegocioBI[],
  iniMs: number,
  fimMs: number,
): AtividadePorUsuarioFunil[] {
  const funilDoNegocio = new Map(negocios.map((x) => [x.id, x.tipo_funil ?? 'SEM FUNIL']))
  const mapa = new Map<string, AtividadePorUsuarioFunil>()

  for (const a of atividades) {
    if (!noIntervalo(a.ts, iniMs, fimMs)) continue
    const usuario_id = a.usuario_id ?? 'SEM DONO'
    const funil = (a.negocio_id ? funilDoNegocio.get(a.negocio_id) : null) ?? 'SEM FUNIL'
    const chave = `${usuario_id}|${funil}`
    const linha = mapa.get(chave) ?? { usuario_id, funil, concluidas: 0, planejadas: 0 }
    if (a.concluida) linha.concluidas++
    else linha.planejadas++
    mapa.set(chave, linha)
  }

  return [...mapa.values()].sort(
    (a, b) => a.usuario_id.localeCompare(b.usuario_id) || a.funil.localeCompare(b.funil),
  )
}
```

- [ ] **Step 4: Rodar e ver PASSAR**

```bash
npx vitest run src/domain/painel-comercial.test.ts
```

- [ ] **Step 5: Commit**

```bash
npx tsc --noEmit && npx vitest run
git add src/domain/painel-comercial.ts src/domain/painel-comercial.test.ts
git commit -m "feat(bi): atividades por usuario e por tipo de funil

Atividade orfa cai em SEM DONO / SEM FUNIL em vez de sumir: alguem gastou
tempo nela, e balde cheio e sinal de dado sujo — que e informacao."
```

---

### Task 4: Separar atividade verificável de atividade marcada à mão

O Thiago apontou que as meninas marcam WhatsApp como feito sem enviar. Ligação tem duração registrada pela central; tarefa marcada à mão só tem o clique.

**Files:**
- Modify: `src/domain/painel-comercial.ts` (`AtividadesBI`, `atividadesDoPeriodo`)
- Test: `src/domain/painel-comercial.test.ts`

**Interfaces:**
- Produces:
  - `interface LigacaoBI { usuario_id: string | null; duracao_seg: number | null; ts: string }`
  - `AtividadesBI` ganha `verificaveis: number` e `totalRealizado: number`
  - `atividadesDoPeriodo(atividades: AtividadeBI[], ligacoes: LigacaoBI[], iniMs: number, fimMs: number): AtividadesBI` — **a assinatura muda: ganha `ligacoes` como 2º parâmetro**

- [ ] **Step 1: Escrever o teste que falha**

```ts
describe('atividade verificável × marcada à mão', () => {
  const INI = Date.parse('2026-08-01T00:00:00-03:00')
  const FIM = Date.parse('2026-09-01T00:00:00-03:00')
  const noPrazo = '2026-08-10T10:00:00-03:00'

  const manual = (concluida: boolean): AtividadeBI => ({ usuario_id: 'u1', tipo: 'WHATSAPP', concluida, ts: noPrazo })
  const ligacao = (duracao_seg: number | null): LigacaoBI => ({ usuario_id: 'u1', duracao_seg, ts: noPrazo })

  it('ligação com duração é verificável; tarefa marcada é manual', () => {
    const r = atividadesDoPeriodo([manual(true), manual(true)], [ligacao(42)], INI, FIM)
    expect(r.concluidas).toBe(2)
    expect(r.verificaveis).toBe(1)
    expect(r.totalRealizado).toBe(3)
  })

  /**
   * ⚠️ Ligação que não completou não é atividade verificada — é tentativa.
   * Contar como feita seria o mesmo vício que ela existe para denunciar.
   */
  it('ligação sem duração não conta como verificável', () => {
    const r = atividadesDoPeriodo([], [ligacao(0), ligacao(null)], INI, FIM)
    expect(r.verificaveis).toBe(0)
    expect(r.totalRealizado).toBe(0)
  })

  it('ligação fora do período não entra', () => {
    const velha: LigacaoBI = { usuario_id: 'u1', duracao_seg: 60, ts: '2026-07-01T10:00:00-03:00' }
    expect(atividadesDoPeriodo([], [velha], INI, FIM).verificaveis).toBe(0)
  })

  it('o que já funcionava continua: planejadas e quebra por tipo', () => {
    const r = atividadesDoPeriodo([manual(true), manual(false)], [], INI, FIM)
    expect(r.concluidas).toBe(1)
    expect(r.planejadas).toBe(1)
    expect(r.porTipo).toEqual([{ tipo: 'WHATSAPP', concluidas: 1, planejadas: 1 }])
  })
})
```

- [ ] **Step 2: Rodar e ver FALHAR**

```bash
npx vitest run src/domain/painel-comercial.test.ts
```

Esperado: erro de tipo/valor — a função ainda tem 3 parâmetros e não conhece `verificaveis`. **Os testes antigos de `atividadesDoPeriodo` também vão falhar**, porque a assinatura mudou; corrija-os no Step 3 acrescentando `[]` como segundo argumento.

- [ ] **Step 3: Implementar**

```ts
/** Ligação registrada pela central (`toledo_ligacoes`). */
export interface LigacaoBI {
  usuario_id: string | null
  /** Segundos de conversa. Zero ou nulo = não completou. */
  duracao_seg: number | null
  /** Encerramento da ligação — o que a põe no período. */
  ts: string
}

export interface AtividadesBI {
  /** Marcadas à mão em `toledo_atividades_crm`. Só existe o clique. */
  concluidas: number
  planejadas: number
  porTipo: { tipo: string; concluidas: number; planejadas: number }[]
  /** Ligações com duração registrada — o sistema SABE que aconteceram. */
  verificaveis: number
  /** `concluidas + verificaveis`. É o divisor do R$ por atividade. */
  totalRealizado: number
}
```

```ts
export function atividadesDoPeriodo(
  atividades: AtividadeBI[],
  ligacoes: LigacaoBI[],
  iniMs: number,
  fimMs: number,
): AtividadesBI {
  const doPeriodo = atividades.filter((a) => noIntervalo(a.ts, iniMs, fimMs))
  const mapa = new Map<string, { c: number; p: number }>()
  for (const a of doPeriodo) {
    const at = mapa.get(a.tipo) ?? { c: 0, p: 0 }
    if (a.concluida) at.c++
    else at.p++
    mapa.set(a.tipo, at)
  }

  const concluidas = doPeriodo.filter((a) => a.concluida).length
  // ⚠️ Duração ZERO não é ligação feita, é tentativa. Contar como verificada
  // seria repetir o vício que esta separação existe para denunciar.
  const verificaveis = ligacoes.filter((l) => noIntervalo(l.ts, iniMs, fimMs) && n(l.duracao_seg) > 0).length

  return {
    concluidas,
    planejadas: doPeriodo.filter((a) => !a.concluida).length,
    porTipo: [...mapa.entries()]
      .map(([tipo, x]) => ({ tipo, concluidas: x.c, planejadas: x.p }))
      .sort((a, b) => b.concluidas + b.planejadas - (a.concluidas + a.planejadas)),
    verificaveis,
    totalRealizado: concluidas + verificaveis,
  }
}
```

- [ ] **Step 4: Corrigir as chamadas antigas no teste**

Os testes que já existiam chamam `atividadesDoPeriodo(atividades, ini, fim)`. Acrescente `[]` como segundo argumento em cada um.

- [ ] **Step 5: Rodar e ver PASSAR**

```bash
npx vitest run src/domain/painel-comercial.test.ts
```

- [ ] **Step 6: Commit**

```bash
npx tsc --noEmit && npx vitest run
git add src/domain/painel-comercial.ts src/domain/painel-comercial.test.ts
git commit -m "feat(bi): separa atividade verificavel de marcada a mao

Ligacao tem duracao registrada pela central — o sistema sabe que aconteceu.
Tarefa marcada a mao so tem o clique, e o Thiago apontou que as meninas marcam
WhatsApp como feito sem enviar. Ligacao com duracao ZERO nao conta: e
tentativa, e conta-la seria repetir o vicio que a separacao denuncia."
```

---

### Task 5: Leitura do painel e recorte de período

Uma passada em sete tabelas, mais a função que lê o período da URL sem quebrar com lixo.

**Files:**
- Create: `src/domain/periodo.ts`
- Create: `src/domain/periodo.test.ts`
- Create: `src/app/painel/comercial/painel/dados.ts`
- Modify: `src/domain/select-completo.test.ts`

**Interfaces:**
- Consumes: `db()` de `@/lib/data`; todos os tipos `*BI` das Tasks 1-4
- Produces:
  - `interface Periodo { iniMs: number; fimMs: number; rotulo: string; de: string; ate: string }`
  - `periodoDoFiltro(de: string | undefined, ate: string | undefined, hojeISO: string): Periodo`
  - `interface DadosPainel { negocios: NegocioBI[]; pedidos: PedidoBI[]; atividades: AtividadeBI[]; ligacoes: LigacaoBI[]; eventos: EventoEtapaBI[]; nomePorUsuario: Map<string, string>; etapas: { chave: string; rotulo: string; ordem: number; ativo: boolean; sistema: boolean }[] }`
  - `carregarPainelComercial(): Promise<DadosPainel>`

- [ ] **Step 1: Escrever o teste do período**

Crie `src/domain/periodo.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { periodoDoFiltro } from '@/domain/periodo'

describe('recorte de período da URL', () => {
  const HOJE = '2026-08-10'

  it('sem filtro, últimos 30 dias', () => {
    const p = periodoDoFiltro(undefined, undefined, HOJE)
    expect(p.de).toBe('2026-07-11')
    expect(p.ate).toBe('2026-08-10')
    expect(p.rotulo).toBe('Últimos 30 dias')
  })

  it('respeita o que veio na URL', () => {
    const p = periodoDoFiltro('2026-08-01', '2026-08-31', HOJE)
    expect(p.de).toBe('2026-08-01')
    expect(p.ate).toBe('2026-08-31')
  })

  /**
   * ⚠️ `?de=abacaxi` cai no padrão em vez de quebrar a tela. Relatório é
   * leitura: URL torta não pode virar erro 500 na cara do Kaique.
   */
  it('lixo na URL cai no padrão', () => {
    expect(periodoDoFiltro('abacaxi', '2026-08-31', HOJE).de).toBe('2026-07-11')
    expect(periodoDoFiltro('2026-13-45', undefined, HOJE).de).toBe('2026-07-11')
  })

  it('data invertida é corrigida em vez de devolver período vazio', () => {
    const p = periodoDoFiltro('2026-08-31', '2026-08-01', HOJE)
    expect(p.de).toBe('2026-08-01')
    expect(p.ate).toBe('2026-08-31')
  })

  /** O fim é EXCLUSIVO no cálculo, senão a virada do dia conta duas vezes. */
  it('o dia final entra inteiro no intervalo', () => {
    const p = periodoDoFiltro('2026-08-01', '2026-08-01', HOJE)
    expect(p.fimMs - p.iniMs).toBe(86_400_000)
  })
})
```

- [ ] **Step 2: Rodar e ver FALHAR**

```bash
npx vitest run src/domain/periodo.test.ts
```

Esperado: `Cannot find module '@/domain/periodo'`.

- [ ] **Step 3: Implementar `src/domain/periodo.ts`**

```ts
/**
 * RECORTE DE PERÍODO dos relatórios.
 *
 * Vive no domínio, e não na página, porque a regra "fim exclusivo" precisa ser
 * a mesma em todo relatório — `noIntervalo` e `noPeriodo` já comparam
 * `>= ini && < fim`, e um dia a mais ou a menos aqui faria a virada do mês
 * contar duas vezes.
 *
 * Fuso da fábrica (-03:00) explícito: `new Date('2026-08-01')` ancora em UTC e
 * voltaria um dia no horário de Brasília.
 */
export interface Periodo {
  iniMs: number
  /** EXCLUSIVO — o último dia entra inteiro, o seguinte não. */
  fimMs: number
  rotulo: string
  de: string
  ate: string
}

const DIA = 86_400_000
const ehData = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(`${s}T12:00:00-03:00`))

function somaDias(iso: string, dias: number): string {
  return new Date(Date.parse(`${iso}T12:00:00-03:00`) + dias * DIA).toLocaleDateString('en-CA', {
    timeZone: 'America/Sao_Paulo',
  })
}

/**
 * Lê o par `?de=&ate=`. Qualquer coisa fora de YYYY-MM-DD cai no padrão de 30
 * dias — relatório é leitura, e URL torta não pode virar erro na tela.
 */
export function periodoDoFiltro(de: string | undefined, ate: string | undefined, hojeISO: string): Periodo {
  const hoje = ehData(String(hojeISO)) ? hojeISO : new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })

  const dOk = de != null && ehData(de)
  const aOk = ate != null && ehData(ate)
  let dIni = dOk ? de! : somaDias(hoje, -30)
  let dFim = aOk ? ate! : hoje
  // Invertido é engano de digitação, não pedido de período vazio.
  if (dIni > dFim) [dIni, dFim] = [dFim, dIni]

  return {
    iniMs: Date.parse(`${dIni}T00:00:00-03:00`),
    fimMs: Date.parse(`${dFim}T00:00:00-03:00`) + DIA,
    rotulo: dOk || aOk ? `${dIni} a ${dFim}` : 'Últimos 30 dias',
    de: dIni,
    ate: dFim,
  }
}
```

- [ ] **Step 4: Rodar e ver PASSAR**

```bash
npx vitest run src/domain/periodo.test.ts
```

- [ ] **Step 5: Escrever a leitura em `src/app/painel/comercial/painel/dados.ts`**

```ts
// Leitura do Painel Comercial — UMA passada nas sete tabelas que alimentam os
// onze indicadores. Sem cálculo: converte linha de banco em tipo de domínio e
// entrega. Quem faz conta é `src/domain/painel-comercial`.

import { db } from '@/lib/data'
import type {
  AtividadeBI,
  EventoEtapaBI,
  LigacaoBI,
  NegocioBI,
  PedidoBI,
} from '@/domain/painel-comercial'

export interface EtapaDoPainel {
  chave: string
  rotulo: string
  ordem: number
  ativo: boolean
  sistema: boolean
}

export interface DadosPainel {
  negocios: NegocioBI[]
  pedidos: PedidoBI[]
  atividades: AtividadeBI[]
  ligacoes: LigacaoBI[]
  eventos: EventoEtapaBI[]
  /** user_id → nome, para a tabela de desempenho não mostrar uuid. */
  nomePorUsuario: Map<string, string>
  etapas: EtapaDoPainel[]
}

/** `numeric` do Postgres chega como string; nunca confiar no tipo do driver. */
const num = (v: unknown): number | null => {
  if (v == null) return null
  const x = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(x) ? x : null
}

/**
 * ⚠️ LÊ TUDO, FILTRA DEPOIS. O período é aplicado pelas funções de domínio, não
 * pela query: o ciclo de venda precisa do negócio criado ANTES do recorte para
 * medir a duração, e filtrar no banco esconderia justamente esses.
 *
 * Com o volume atual (8 negócios, 53 atividades) é irrelevante. Se um dia
 * passar de alguns milhares, o corte entra aqui — e aí tem que entrar com a
 * mesma regra em todas as sete leituras, senão os blocos divergem entre si.
 */
export async function carregarPainelComercial(): Promise<DadosPainel> {
  // Consulta que falha devolve `data: null` → `?? []` → o bloco daquele
  // indicador aparece vazio, e o resto da tela continua de pé. Relatório é
  // leitura: uma tabela indisponível não pode derrubar as outras dez.
  const svc = db()
  const [negRes, pedRes, ativRes, ligRes, evtRes, perfRes, etapaRes] = await Promise.all([
    svc.from('toledo_negocios').select('id, etapa, vendedor_id, valor_estimado, criado_em, ganho_em, perdido_em, motivo_perda, tipo_funil, pedido_id').limit(5000),
    svc.from('toledo_pedidos').select('id, valor_total, liberado_em, vendido_em, criado_em, vendedor_id').limit(5000),
    svc.from('toledo_atividades_crm').select('usuario_id, tipo, concluida, concluida_em, data_tarefa, ts, negocio_id').limit(20000),
    svc.from('toledo_ligacoes').select('usuario_id, duracao_seg, encerrada_em, criado_em').limit(20000),
    svc.from('toledo_eventos_status').select('entidade_id, de, para, ts').eq('entidade', 'negocio').limit(20000),
    svc.from('toledo_profiles').select('user_id, nome'),
    svc.from('toledo_etapas_funil').select('chave, rotulo, ordem, ativo, sistema').order('ordem'),
  ])

  type L = Record<string, unknown>

  return {
    negocios: ((negRes.data ?? []) as L[]).map((r) => ({
      id: String(r.id),
      etapa: String(r.etapa),
      vendedor_id: (r.vendedor_id as string | null) ?? null,
      valor_estimado: num(r.valor_estimado),
      criado_em: String(r.criado_em),
      ganho_em: (r.ganho_em as string | null) ?? null,
      perdido_em: (r.perdido_em as string | null) ?? null,
      motivo_perda: (r.motivo_perda as string | null) ?? null,
      tipo_funil: (r.tipo_funil as string | null) ?? null,
      pedido_id: (r.pedido_id as string | null) ?? null,
    })),
    pedidos: ((pedRes.data ?? []) as L[]).map((r) => ({
      id: String(r.id),
      valor_total: num(r.valor_total),
      liberado_em: (r.liberado_em as string | null) ?? null,
      vendido_em: (r.vendido_em as string | null) ?? null,
      criado_em: (r.criado_em as string | null) ?? null,
      vendedor_id: (r.vendedor_id as string | null) ?? null,
    })),
    // A atividade entra no período pela data que ela REPRESENTA: concluída usa
    // a conclusão; pendente usa a data agendada. `ts` (criação) é o último
    // recurso — sem isso, tarefa criada em julho para agosto cairia em julho.
    atividades: ((ativRes.data ?? []) as L[]).map((r) => ({
      usuario_id: (r.usuario_id as string | null) ?? null,
      tipo: String(r.tipo),
      concluida: Boolean(r.concluida),
      ts: String(r.concluida_em ?? r.data_tarefa ?? r.ts),
      negocio_id: (r.negocio_id as string | null) ?? null,
    })),
    ligacoes: ((ligRes.data ?? []) as L[]).map((r) => ({
      usuario_id: (r.usuario_id as string | null) ?? null,
      duracao_seg: num(r.duracao_seg),
      ts: String(r.encerrada_em ?? r.criado_em),
    })),
    eventos: ((evtRes.data ?? []) as L[]).map((r) => ({
      entidade_id: String(r.entidade_id),
      de: (r.de as string | null) ?? null,
      para: String(r.para),
      ts: String(r.ts),
    })),
    nomePorUsuario: new Map(((perfRes.data ?? []) as L[]).map((r) => [String(r.user_id), String(r.nome ?? '—')])),
    etapas: ((etapaRes.data ?? []) as L[]).map((r) => ({
      chave: String(r.chave),
      rotulo: String(r.rotulo),
      ordem: Number(r.ordem) || 0,
      ativo: r.ativo !== false,
      sistema: Boolean(r.sistema),
    })),
  }
}
```

- [ ] **Step 6: Guardar os selects contra campo faltando**

Em `src/domain/select-completo.test.ts`, acrescente:

```ts
describe('o painel comercial pede tudo que ele lê', () => {
  const codigo = fonte('app/painel/comercial/painel/dados.ts')

  it('negócio traz o tipo de funil e as datas de fecho', () => {
    const sel = selectComAncora(codigo, 'toledo_negocios', 'valor_estimado')
    for (const c of ['tipo_funil', 'ganho_em', 'perdido_em', 'motivo_perda', 'criado_em', 'pedido_id']) expect(sel).toContain(c)
  })

  /** Sem `vendido_em` o faturamento volta a divergir do DRE (Task 1). */
  it('pedido traz as três datas da competência', () => {
    const sel = selectComAncora(codigo, 'toledo_pedidos', 'valor_total')
    for (const c of ['liberado_em', 'vendido_em', 'criado_em']) expect(sel).toContain(c)
  })

  it('atividade traz negócio e as datas que a põem no período', () => {
    const sel = selectComAncora(codigo, 'toledo_atividades_crm', 'concluida')
    for (const c of ['negocio_id', 'concluida_em', 'data_tarefa']) expect(sel).toContain(c)
  })

  /** Sem duração, toda ligação vira "não verificável" e o indicador zera. */
  it('ligação traz a duração', () => {
    expect(selectComAncora(codigo, 'toledo_ligacoes', 'usuario_id')).toContain('duracao_seg')
  })
})
```

- [ ] **Step 7: Rodar tudo**

```bash
set -e
npx tsc --noEmit
npx vitest run
```

- [ ] **Step 8: Commit**

```bash
git add src/domain/periodo.ts src/domain/periodo.test.ts src/app/painel/comercial/painel/dados.ts src/domain/select-completo.test.ts
git commit -m "feat(bi): leitura do painel comercial e recorte de periodo

Uma passada nas sete tabelas, sem calculo — quem faz conta e o dominio.

Le TUDO e filtra depois: o ciclo de venda precisa do negocio criado ANTES do
recorte para medir a duracao, e filtrar no banco esconderia justamente esses.

A atividade entra no periodo pela data que REPRESENTA: concluida usa a
conclusao, pendente usa a data agendada. Sem isso, tarefa criada em julho para
agosto cairia em julho.

URL torta (?de=abacaxi) cai no padrao de 30 dias em vez de quebrar a tela."
```

---

### Task 6: A página, o filtro e os quatro KPIs de topo

**Files:**
- Create: `src/app/painel/comercial/painel/page.tsx`
- Create: `src/app/painel/comercial/painel/filtro.tsx`
- Modify: `src/app/painel/comercial/page.tsx` (card novo no hub)

**Interfaces:**
- Consumes: `carregarPainelComercial()`, `periodoDoFiltro()`, `faturamentoDoPeriodo()`, `cicloDeVenda()`, `taxaConversao()`, `valorPorAtividadeGlobal()`, `atividadesDoPeriodo()`, `guardComercial()`
- Produces: a rota `/painel/comercial/painel`

- [ ] **Step 1: Criar o filtro de período**

`src/app/painel/comercial/painel/filtro.tsx`:

```tsx
// Filtro de período do Painel Comercial. Server Component: os atalhos são
// LINKS, não estado de client — a URL vira o recorte, e o Kaique manda o link
// pronto para o Thiago.

import Link from 'next/link'
import { cls } from '@/components/ui'

const BASE = '/painel/comercial/painel'

export function FiltroPeriodo({ de, ate, hoje }: { de: string; ate: string; hoje: string }) {
  const dia = (iso: string, n: number) =>
    new Date(Date.parse(`${iso}T12:00:00-03:00`) + n * 86_400_000).toLocaleDateString('en-CA', {
      timeZone: 'America/Sao_Paulo',
    })
  const mes = (offset: number) => {
    const [a, m] = hoje.split('-').map(Number)
    const ini = new Date(Date.UTC(a, m - 1 + offset, 1))
    const fim = new Date(Date.UTC(a, m + offset, 0))
    return { de: ini.toISOString().slice(0, 10), ate: fim.toISOString().slice(0, 10) }
  }

  const atalhos = [
    { rotulo: '30 dias', de: dia(hoje, -30), ate: hoje },
    { rotulo: 'Mês atual', ...mes(0) },
    { rotulo: 'Mês passado', ...mes(-1) },
    { rotulo: '90 dias', de: dia(hoje, -90), ate: hoje },
  ]

  return (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      {atalhos.map((a) => {
        const ativo = a.de === de && a.ate === ate
        return (
          <Link
            key={a.rotulo}
            href={`${BASE}?de=${a.de}&ate=${a.ate}`}
            className={cls(
              'rounded-lg border px-3 py-1.5 text-sm font-semibold transition',
              ativo ? 'border-verde bg-verde/10 text-verde-escuro' : 'border-gray-200 bg-white text-gray-600 hover:border-verde/40',
            )}
          >
            {a.rotulo}
          </Link>
        )
      })}
      <form action={BASE} className="ml-auto flex items-center gap-2">
        <input type="date" name="de" defaultValue={de} className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm" />
        <span className="text-xs text-gray-400">até</span>
        <input type="date" name="ate" defaultValue={ate} className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm" />
        <button type="submit" className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50">
          Aplicar
        </button>
      </form>
    </div>
  )
}
```

- [ ] **Step 2: Criar a página com os quatro KPIs**

`src/app/painel/comercial/painel/page.tsx`:

```tsx
// PAINEL COMERCIAL — os onze indicadores que o Kaique pediu (07/08/2026).
//
// ⚠️ NENHUMA CONTA AQUI. Todo número vem de `src/domain/painel-comercial`. Três
// bugs de 08/08 foram de ligação solta — função certa, testada, e o caminho
// real não passava por ela. `ligacoes-do-dominio.test.ts` falha se aparecer
// aritmética de dinheiro neste arquivo.

import Link from 'next/link'
import { Card, Kpi, PageHeader } from '@/components/ui'
import { fmtNum } from '@/lib/data'
import { guardComercial } from '@/app/painel/comercial/shared'
import { carregarPainelComercial } from './dados'
import { FiltroPeriodo } from './filtro'
import { periodoDoFiltro } from '@/domain/periodo'
import { hojeSP } from '@/domain/kanban'
import {
  atividadesDoPeriodo,
  cicloDeVenda,
  faturamentoDoPeriodo,
  taxaConversao,
  valorPorAtividadeGlobal,
  type PedidoBI,
} from '@/domain/painel-comercial'

export default async function PainelComercialPage({
  searchParams,
}: {
  searchParams: Promise<{ de?: string; ate?: string }>
}) {
  await guardComercial()
  const sp = await searchParams
  const hoje = hojeSP()
  const periodo = periodoDoFiltro(sp.de, sp.ate, hoje)
  const d = await carregarPainelComercial()

  const fat = faturamentoDoPeriodo(d.pedidos, periodo.iniMs, periodo.fimMs)
  const ativ = atividadesDoPeriodo(d.atividades, d.ligacoes, periodo.iniMs, periodo.fimMs)
  const porAtividade = valorPorAtividadeGlobal(fat.total, ativ.totalRealizado)
  const conversao = taxaConversao(d.negocios, periodo.iniMs, periodo.fimMs)

  // ⚠️ O ELO É `negocio.pedido_id`, NUNCA o vendedor. Casar por vendedora
  // faria QUALQUER pedido dela virar o pedido daquele negócio, e o ciclo de
  // venda mediria a distância entre coisas que não têm relação.
  const pedidoPorId = new Map(d.pedidos.map((p) => [p.id, p]))
  const pedidoPorNegocio = new Map(
    d.negocios
      .map((neg) => [neg.id, neg.pedido_id ? pedidoPorId.get(neg.pedido_id) : undefined] as const)
      .filter((par): par is readonly [string, PedidoBI] => par[1] != null),
  )
  const ciclo = cicloDeVenda(d.negocios, pedidoPorNegocio, periodo.iniMs, periodo.fimMs)

  return (
    <div>
      <PageHeader
        titulo="Painel Comercial"
        sub={`${periodo.rotulo} · números crus, sem régua de qualidade — os patamares dependem do Kaique`}
        acoes={
          <Link
            href="/painel/comercial"
            className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            ← Comercial
          </Link>
        }
      />

      <FiltroPeriodo de={periodo.de} ate={periodo.ate} hoje={hoje} />

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi titulo="Faturamento" valor={`R$ ${fmtNum(fat.total)}`} sub={`${fat.pedidos} pedido(s) liberado(s)`} v="verde" />
        <Kpi titulo="Ticket médio" valor={`R$ ${fmtNum(fat.ticketMedio)}`} sub="por pedido liberado" />
        <Kpi
          titulo="Ciclo de venda"
          valor={ciclo.amostra > 0 ? `${fmtNum(ciclo.medianaDias, 0)} dias` : '—'}
          sub={ciclo.amostra > 0 ? `mediana · média ${fmtNum(ciclo.mediaDias, 0)} · ${ciclo.amostra} venda(s)` : 'ainda sem histórico'}
        />
        <Kpi
          titulo="R$ por atividade"
          valor={porAtividade != null ? `R$ ${fmtNum(porAtividade)}` : '—'}
          sub={porAtividade != null ? `${ativ.totalRealizado} atividade(s)` : 'sem atividade no período'}
        />
      </div>

      {/* A mediana vem primeiro de propósito: um negócio parado seis meses puxa
          a média sozinho, e é a média que costuma virar meta. */}
      <Card className="mb-5 p-3 text-xs leading-relaxed text-gray-500">
        <strong className="text-gray-700">Como ler:</strong> faturamento é <strong>pedido liberado</strong> — orçamento
        ganho e ainda não liberado não conta, então ganhos e faturamento vão divergir, e isso está certo. O R$ por
        atividade inclui tarefa marcada à mão ({ativ.concluidas}) além das ligações com duração registrada (
        {ativ.verificaveis}); só a segunda o sistema consegue confirmar. Taxa de conversão do período:{' '}
        <strong className="text-gray-700">{fmtNum(conversao)}%</strong>.
      </Card>
    </div>
  )
}
```

- [ ] **Step 3: Usar o formatador que já existe**

`@/lib/data` exporta `fmtNum(n, casas = 2)` e **não tem** `fmtMoeda`. Escreva `R$ ${fmtNum(valor)}` nos quatro KPIs. **Não crie um formatador novo** — dois formatadores de dinheiro divergem no arredondamento, e aí o mesmo valor aparece diferente em duas telas.

- [ ] **Step 4: Acrescentar o card no hub**

Em `src/app/painel/comercial/page.tsx`, no início do array `cards`:

```tsx
    {
      href: '/painel/comercial/painel',
      titulo: 'Painel Comercial',
      sub: 'Faturamento, funil, ciclo de venda, desempenho e atividades — com filtro de período',
    },
```

- [ ] **Step 5: Rodar o gate e ver a página compilar**

```bash
set -e
npx tsc --noEmit
npx vitest run
npm run build 2>&1 | grep -E "Compiled successfully|Failed"
```

- [ ] **Step 6: Commit**

```bash
git add src/app/painel/comercial/painel/ src/app/painel/comercial/page.tsx
git commit -m "feat(bi): Painel Comercial — pagina, filtro de periodo e os 4 KPIs de topo

Filtro por LINK, nao por estado de client: a URL vira o recorte e fica
compartilhavel. Ciclo de venda mostra a MEDIANA primeiro — um negocio parado
seis meses puxa a media sozinho, e e a media que vira meta.

Amostra pequena aparece como '—' com 'ainda sem historico', nao como zero:
zero e um numero e mente."
```

---

### Task 7: Os sete blocos de tabela

Funil, desempenho, perdas, atividades, progressão, avanço e atividades por usuário × funil.

**Files:**
- Create: `src/app/painel/comercial/painel/blocos.tsx`
- Modify: `src/app/painel/comercial/painel/page.tsx`

**Interfaces:**
- Consumes: `saudeDoFunil()`, `desempenhoPorVendedora()`, `perdasPorMotivo()`, `atividadesDoPeriodo()`, `progressaoDeNegocios()`, `negociosQueAvancaram()`, `atividadesPorUsuarioEFunil()`
- Produces: componentes `BlocoFunil`, `BlocoDesempenho`, `BlocoPerdas`, `BlocoAtividades`, `BlocoProgressao`, `BlocoAtividadesPorFunil`

- [ ] **Step 1: Criar os blocos**

`src/app/painel/comercial/painel/blocos.tsx`. Cada bloco recebe dados **já calculados** — nenhum chama função de domínio, nenhum faz conta.

```tsx
// Blocos do Painel Comercial. Cada um recebe números PRONTOS e só desenha.
// Nenhuma conta aqui: quem calcula é `src/domain/painel-comercial`.

import { Card, Tabela, Td, Th, Vazio } from '@/components/ui'
import { fmtNum } from '@/lib/data'
import type {
  AtividadePorUsuarioFunil,
  AtividadesBI,
  DesempenhoVendedora,
  EtapaFunilBI,
  MotivoPerdaBI,
  ProgressaoBI,
} from '@/domain/painel-comercial'

/** Título + explicação. A explicação não é enfeite: dois blocos daqui contam
 *  coisas parecidas e diferentes, e sem a frase viram "bug" todo mês. */
function Bloco({ titulo, nota, children }: { titulo: string; nota?: string; children: React.ReactNode }) {
  return (
    <Card className="p-4">
      <h2 className="text-sm font-bold uppercase tracking-wide text-gray-700">{titulo}</h2>
      {nota && <p className="mb-3 mt-0.5 text-xs text-gray-500">{nota}</p>}
      {children}
    </Card>
  )
}

const rotuloDe = (etapas: Map<string, string>, chave: string) => etapas.get(chave) ?? chave

export function BlocoFunil({ linhas, etapas }: { linhas: EtapaFunilBI[]; etapas: Map<string, string> }) {
  const total = linhas.reduce((a, l) => a + l.negocios, 0)
  return (
    <Bloco titulo="Saúde do funil" nota="Foto de AGORA: onde os negócios abertos estão parados. Ganho e perdido já saíram.">
      {total === 0 ? (
        <Vazio msg="Nenhum negócio aberto." />
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Etapa</Th>
              <Th className="text-right">Negócios</Th>
              <Th className="text-right">Valor</Th>
              <Th className="text-right">Fatia</Th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.etapa} className="hover:bg-gray-50">
                <Td className="font-medium">{rotuloDe(etapas, l.etapa)}</Td>
                <Td className="text-right tabular-nums">{l.negocios}</Td>
                <Td className="text-right tabular-nums">R$ {fmtNum(l.valor)}</Td>
                <Td className="text-right tabular-nums text-gray-500">{fmtNum(l.fatia)}%</Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </Bloco>
  )
}

export function BlocoDesempenho({
  linhas,
  nomes,
}: {
  linhas: DesempenhoVendedora[]
  nomes: Map<string, string>
}) {
  return (
    <Bloco titulo="Desempenho por vendedora" nota="Faturamento é pedido liberado; ganhos são o que ela fechou no funil. Divergem, e está certo.">
      {linhas.length === 0 ? (
        <Vazio msg="Ainda sem histórico no período." />
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Vendedora</Th>
              <Th className="text-right">Ganhos</Th>
              <Th className="text-right">Perdidos</Th>
              <Th className="text-right">Conversão</Th>
              <Th className="text-right">Faturado</Th>
              <Th className="text-right">R$/atividade</Th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.vendedor_id} className="hover:bg-gray-50">
                <Td className="font-medium">{nomes.get(l.vendedor_id) ?? '—'}</Td>
                <Td className="text-right tabular-nums">{l.ganhos}</Td>
                <Td className="text-right tabular-nums">{l.perdidos}</Td>
                <Td className="text-right tabular-nums">{fmtNum(l.conversao)}%</Td>
                <Td className="text-right tabular-nums">R$ {fmtNum(l.faturado)}</Td>
                <Td className="text-right tabular-nums text-gray-500">R$ {fmtNum(l.valorPorAtividade)}</Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </Bloco>
  )
}

export function BlocoPerdas({ linhas }: { linhas: MotivoPerdaBI[] }) {
  return (
    <Bloco titulo="Por que perdemos" nota="Só negócios marcados como perdidos no período.">
      {linhas.length === 0 ? (
        <Vazio msg="Nenhuma perda registrada no período." />
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Motivo</Th>
              <Th className="text-right">Negócios</Th>
              <Th className="text-right">Valor</Th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.motivo} className="hover:bg-gray-50">
                <Td className="font-medium">{l.motivo}</Td>
                <Td className="text-right tabular-nums">{l.negocios}</Td>
                <Td className="text-right tabular-nums">R$ {fmtNum(l.valor)}</Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </Bloco>
  )
}

export function BlocoAtividades({ dados }: { dados: AtividadesBI }) {
  return (
    <Bloco
      titulo="Atividades"
      nota={`${dados.verificaveis} verificada(s) pela central de ligações · ${dados.concluidas} marcada(s) à mão`}
    >
      {dados.porTipo.length === 0 ? (
        <Vazio msg="Ainda sem histórico no período." />
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Tipo</Th>
              <Th className="text-right">Concluídas</Th>
              <Th className="text-right">Planejadas</Th>
            </tr>
          </thead>
          <tbody>
            {dados.porTipo.map((l) => (
              <tr key={l.tipo} className="hover:bg-gray-50">
                <Td className="font-medium">{l.tipo}</Td>
                <Td className="text-right tabular-nums">{l.concluidas}</Td>
                <Td className="text-right tabular-nums text-gray-500">{l.planejadas}</Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </Bloco>
  )
}

export function BlocoProgressao({
  linhas,
  avancaram,
  etapas,
}: {
  linhas: ProgressaoBI[]
  avancaram: number
  etapas: Map<string, string>
}) {
  return (
    <Bloco
      titulo="Progressão e avanço"
      nota={`${avancaram} negócio(s) avançaram no período. A tabela conta PASSAGENS: um negócio que percorreu quatro etapas aparece quatro vezes.`}
    >
      {linhas.length === 0 ? (
        <Vazio msg="Ainda sem histórico no período." />
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Etapa alcançada</Th>
              <Th className="text-right">Vezes</Th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.etapa} className="hover:bg-gray-50">
                <Td className="font-medium">{rotuloDe(etapas, l.etapa)}</Td>
                <Td className="text-right tabular-nums">{l.vezes}</Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </Bloco>
  )
}

export function BlocoAtividadesPorFunil({
  linhas,
  nomes,
}: {
  linhas: AtividadePorUsuarioFunil[]
  nomes: Map<string, string>
}) {
  return (
    <Bloco titulo="Atividades por pessoa e funil" nota="Novo = prospecção. Recorrência = cliente que já compra.">
      {linhas.length === 0 ? (
        <Vazio msg="Ainda sem histórico no período." />
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Pessoa</Th>
              <Th>Funil</Th>
              <Th className="text-right">Concluídas</Th>
              <Th className="text-right">Planejadas</Th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={`${l.usuario_id}|${l.funil}`} className="hover:bg-gray-50">
                <Td className="font-medium">{nomes.get(l.usuario_id) ?? l.usuario_id}</Td>
                <Td className="text-gray-500">{l.funil}</Td>
                <Td className="text-right tabular-nums">{l.concluidas}</Td>
                <Td className="text-right tabular-nums text-gray-500">{l.planejadas}</Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </Bloco>
  )
}
```

- [ ] **Step 2: Ligar os blocos na página**

Em `page.tsx`, depois do card "Como ler", acrescente os cálculos e a grade:

```tsx
  const etapasAbertas = d.etapas.filter((e) => e.ativo && !e.sistema).map((e) => e.chave)
  const rotuloEtapa = new Map(d.etapas.map((e) => [e.chave, e.rotulo]))
  const ordemEtapas = [...d.etapas].sort((a, b) => a.ordem - b.ordem).map((e) => e.chave)

  const funil = saudeDoFunil(d.negocios, etapasAbertas)
  const desempenho = desempenhoPorVendedora(d.negocios, d.pedidos, d.atividades, periodo.iniMs, periodo.fimMs)
  const perdas = perdasPorMotivo(d.negocios, periodo.iniMs, periodo.fimMs)
  const progressao = progressaoDeNegocios(d.eventos, periodo.iniMs, periodo.fimMs)
  const avancaram = negociosQueAvancaram(d.eventos, ordemEtapas, periodo.iniMs, periodo.fimMs)
  const porFunil = atividadesPorUsuarioEFunil(d.atividades, d.negocios, periodo.iniMs, periodo.fimMs)
```

```tsx
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <BlocoFunil linhas={funil} etapas={rotuloEtapa} />
        <BlocoProgressao linhas={progressao} avancaram={avancaram} etapas={rotuloEtapa} />
        <BlocoDesempenho linhas={desempenho} nomes={d.nomePorUsuario} />
        <BlocoPerdas linhas={perdas} />
        <BlocoAtividades dados={ativ} />
        <BlocoAtividadesPorFunil linhas={porFunil} nomes={d.nomePorUsuario} />
      </div>
```

Acrescente os imports correspondentes no topo.

- [ ] **Step 3: Rodar o gate**

```bash
set -e
npx tsc --noEmit
npx vitest run
npm run build 2>&1 | grep -E "Compiled successfully|Failed"
```

- [ ] **Step 4: Commit**

```bash
git add src/app/painel/comercial/painel/
git commit -m "feat(bi): os sete blocos do Painel Comercial

Cada bloco recebe numero PRONTO e so desenha — nenhum chama funcao de dominio
nem faz conta.

Cada um carrega a frase que evita a duvida recorrente: o funil e FOTO de agora;
progressao conta PASSAGEM e avanco conta NEGOCIO; faturamento e pedido
liberado, entao diverge de 'ganhos' e esta certo.

Bloco sem dado diz 'ainda sem historico', nao zero."
```

---

### Task 8: Guardas contra regressão e varredura contra o banco real

**Files:**
- Modify: `src/domain/ligacoes-do-dominio.test.ts`
- Create: `qa/painel-comercial.test.ts`

**Interfaces:**
- Consumes: tudo das Tasks 1-7

- [ ] **Step 1: Guardar que a página não faz conta**

Em `src/domain/ligacoes-do-dominio.test.ts`:

```ts
describe('o Painel Comercial não faz conta na tela', () => {
  const pagina = fonte('app/painel/comercial/painel/page.tsx')
  const blocos = fonte('app/painel/comercial/painel/blocos.tsx')

  /**
   * 🔴 Três bugs de 08/08 foram de ligação solta: a função existia, estava
   * certa, e o caminho real não passava por ela. A tela chama o domínio.
   */
  it('a página chama as funções de domínio', () => {
    for (const f of [
      'faturamentoDoPeriodo(', 'cicloDeVenda(', 'saudeDoFunil(', 'desempenhoPorVendedora(',
      'perdasPorMotivo(', 'atividadesDoPeriodo(', 'progressaoDeNegocios(', 'negociosQueAvancaram(',
      'atividadesPorUsuarioEFunil(', 'valorPorAtividadeGlobal(', 'periodoDoFiltro(',
    ]) {
      expect(pagina).toContain(f)
    }
  })

  /**
   * Divisão ou multiplicação em cima de dinheiro no `.tsx` é conta que escapou
   * do domínio — e conta em dois lugares é conta que vai divergir.
   */
  it('os blocos não dividem nem multiplicam nada', () => {
    for (const proibido of ['/ 100', '* 100', 'reduce((a', '.toFixed(']) {
      expect(blocos).not.toContain(proibido)
    }
  })
})
```

- [ ] **Step 2: Rodar e confirmar o ciclo vermelho-verde**

```bash
npx vitest run src/domain/ligacoes-do-dominio.test.ts
```

Depois, para provar que morde: troque `faturamentoDoPeriodo(` por `faturamentoDESLIGADO(` na página, rode, confirme que **falha**, e restaure com `git checkout -- <arquivo>`.

⚠️ **Antes do `git checkout`, confirme que o arquivo não tem trabalho não commitado** — em 08/08 esse comando levou junto alterações pendentes e um commit foi ao ar quebrado.

- [ ] **Step 3: Varredura contra o banco real**

Crie `qa/painel-comercial.test.ts`:

```ts
/**
 * O FATURAMENTO DO PAINEL TEM QUE BATER COM O DO DRE.
 *
 * Os dois leem `toledo_pedidos` e atribuem o mês pela mesma competência desde
 * a Task 1. Se divergirem, o Kaique vê dois faturamentos e nenhum dos dois
 * parece errado — foi assim que a tela de metas quebrou em julho, com duas
 * bases na mesma tela.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { faturamentoDoPeriodo, type PedidoBI } from '@/domain/painel-comercial'
import { noPeriodo } from '@/domain/competencia'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)

let pedidos: PedidoBI[] = []

beforeAll(async () => {
  const r = await fetch(
    `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/toledo_pedidos?select=id,valor_total,liberado_em,vendido_em,criado_em,vendedor_id`,
    { headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` } },
  )
  pedidos = (await r.json()) as PedidoBI[]
})

describe('painel × DRE, contra o banco real', () => {
  const INI = Date.parse('2026-01-01T00:00:00-03:00')
  const FIM = Date.parse('2027-01-01T00:00:00-03:00')

  it('o total do painel é o mesmo que o DRE somaria', () => {
    const doPainel = faturamentoDoPeriodo(pedidos, INI, FIM).total
    // A conta do DRE: pedido liberado, competência no período.
    const doDre = pedidos
      .filter((p) => p.liberado_em != null && noPeriodo(p, INI, FIM))
      .reduce((a, p) => a + Number(p.valor_total ?? 0), 0)
    expect(doPainel).toBeCloseTo(Math.round(doDre * 100) / 100, 2)
  })

  it('orçamento aberto não entra no faturamento', () => {
    const abertos = pedidos.filter((p) => p.liberado_em == null)
    // eslint-disable-next-line no-console
    console.log(`\n  ℹ️  ${abertos.length} orçamento(s) aberto(s), fora do faturamento por decisão de 04/08.\n`)
    const soAbertos = faturamentoDoPeriodo(abertos, INI, FIM)
    expect(soAbertos.total).toBe(0)
  })
})
```

- [ ] **Step 4: Rodar a varredura**

```bash
npm run qa
```

- [ ] **Step 5: Gate completo e commit**

```bash
set -e
npx tsc --noEmit
npx vitest run
npm run build 2>&1 | grep -E "Compiled successfully|Failed"
git add src/domain/ligacoes-do-dominio.test.ts qa/painel-comercial.test.ts
git commit -m "test(bi): guardas do Painel Comercial

Ligacao: a pagina chama as 11 funcoes de dominio, e os blocos nao dividem nem
multiplicam nada — conta em dois lugares e conta que vai divergir.

Varredura contra o banco: o faturamento do painel tem que bater com o que o DRE
somaria no mesmo periodo. Se divergirem, o Kaique ve dois faturamentos e
nenhum parece errado — foi assim que a tela de metas quebrou em julho."
```

- [ ] **Step 6: Deploy e verificação**

```bash
# O token fica em ~/.vercel-token; o deploy.sh lê de lá se a variável não estiver setada.
./deploy.sh
curl -s https://toledo.rtcompany.com.br/api/health
curl -s -o /dev/null -w "%{http_code}\n" https://toledo.rtcompany.com.br/painel/comercial/painel
```

Esperado: `{"ok":true,...}` e HTTP 307 (redireciona para login, que é o comportamento correto sem sessão).

⚠️ **Não afirme "está no ar" sem rodar estes dois comandos e ler a saída.** Commit não é deploy; deploy não é domínio apontado.

---

## Notas para quem executar

**O que NÃO fazer:**

- Não filtrar por período dentro das queries de `dados.ts`. O ciclo de venda precisa do negócio criado antes do recorte.
- Não criar um segundo formatador de dinheiro. Use o que existe em `@/lib/data`.
- Não usar a chave da etapa (`LEAD`, `VENDIDO`) na tela. O Kaique renomeou para "Novo lead" e "Ganho", e os rótulos vêm do cadastro.
- Não pôr régua de qualidade (verde/amarelo/vermelho) em nenhum indicador. Ficou decidido mostrar número cru até o Kaique cravar os patamares.
- Não mostrar zero onde não há dado. "Ainda sem histórico" é diferente de zero.

**Se um teste antigo quebrar:** provavelmente é a assinatura de `atividadesDoPeriodo`, que ganhou `ligacoes` como segundo parâmetro na Task 4. Acrescente `[]` nas chamadas antigas.
