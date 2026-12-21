# Custo Congelado na Venda + Origem Fiscal da Compra — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gravar o custo real de cada item **no momento em que a venda fecha**, e marcar cada compra de bobina como com nota ou sem nota — para o DRE nunca reescrever o passado.

**Architecture:** Duas colunas novas no item (`custo_liquido_m`, `custo_bruto_m`) preenchidas no mesmo ponto onde o preço já é gravado, e uma coluna de origem fiscal na entrada de estoque. O domínio ganha uma função pura que decide qual custo vale para um relatório — a congelada quando existe, a de hoje só quando não existe, e **nunca em silêncio**.

**Tech Stack:** Next.js 15 App Router · Supabase (Postgres) · TypeScript · Vitest

## Global Constraints

- **Constitution Art. IV — No Invention:** onde falta dado do Kaique, o código sinaliza; não chuta.
- **Imports absolutos** (`@/domain/...`), nunca relativos — Constitution Art. VI.
- **Sem `any`.** `unknown` + type guard quando necessário.
- **Toda mutação em server action passa por `exigirPapel` no topo e `auditar()` no fim** — `docs/CONVENTIONS.md`.
- **Dinheiro em `numeric` no Postgres chega como STRING no JS.** Sempre `Number(...)` antes de somar.
- **Migration vai para `supabase/migrations/` E é aplicada** — as 056/057/058 não foram versionadas e viraram buraco; não repetir.
- **Cada task termina com `npm test` verde e commit.**

---

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `supabase/migrations/063_custo_congelado_e_origem_fiscal.sql` | Colunas novas + backfill explícito de nulo |
| `src/domain/custo-historico.ts` | **Novo.** Decide qual custo vale num relatório e diz de onde veio |
| `src/domain/custo-historico.test.ts` | **Novo.** Trava a regra |
| `src/app/painel/crm/actions.ts` | Grava o custo ao salvar item do orçamento |
| `src/app/painel/pedidos/shared.ts` | Carrega o custo do orçamento para o item do pedido |
| `src/app/painel/estoque/actions.ts` | Marca a origem fiscal na entrada de bobina |

---

### Task 1: A regra de qual custo vale

**Files:**
- Create: `src/domain/custo-historico.ts`
- Test: `src/domain/custo-historico.test.ts`

**Interfaces:**
- Produces: `custoDoRelatorio(v: EntradaCusto): CustoResolvido` e o tipo `OrigemDoCusto = 'CONGELADO' | 'CADASTRO_HOJE' | 'INDISPONIVEL'`

- [ ] **Step 1: Write the failing test**

```ts
// src/domain/custo-historico.test.ts
import { describe, it, expect } from 'vitest'
import { custoDoRelatorio } from './custo-historico'

describe('qual custo vale num relatório', () => {
  it('🔴 o custo CONGELADO na venda manda, mesmo com o cadastro mudado', () => {
    // Kaique, 18/08: "se alterar, o sistema tem que manter o que foi para trás
    // daquela data. Senão distorce todo o período."
    expect(custoDoRelatorio({ congelado: 52.57, deHoje: 61.03 })).toEqual({
      valor: 52.57,
      origem: 'CONGELADO',
      confiavel: true,
    })
  })

  it('sem custo congelado, usa o de hoje mas MARCA que é estimativa', () => {
    // Venda anterior à migration. O número aparece, mas o relatório tem que
    // poder dizer "esta linha é estimada" — senão o total mistura fato e chute.
    expect(custoDoRelatorio({ congelado: null, deHoje: 61.03 })).toEqual({
      valor: 61.03,
      origem: 'CADASTRO_HOJE',
      confiavel: false,
    })
  })

  it('🔴 sem nenhum dos dois devolve INDISPONIVEL, não zero', () => {
    // Zero é um número: entra na soma e vira margem de 100%. Ausência tem que
    // ser ausência.
    expect(custoDoRelatorio({ congelado: null, deHoje: null })).toEqual({
      valor: null,
      origem: 'INDISPONIVEL',
      confiavel: false,
    })
  })

  it('custo congelado ZERO é um valor legítimo, não ausência', () => {
    // Item de brinde, amostra. Zero congelado é decisão; null é falta de dado.
    expect(custoDoRelatorio({ congelado: 0, deHoje: 61.03 })).toEqual({
      valor: 0,
      origem: 'CONGELADO',
      confiavel: true,
    })
  })

  it('aceita o numeric do Postgres, que chega como string', () => {
    expect(custoDoRelatorio({ congelado: '52.57', deHoje: null }).valor).toBe(52.57)
  })

  it('string que não é número vira INDISPONIVEL, não NaN', () => {
    expect(custoDoRelatorio({ congelado: 'abc', deHoje: null }).origem).toBe('INDISPONIVEL')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/toledo && npx vitest run src/domain/custo-historico.test.ts`
Expected: FAIL — `Failed to resolve import "./custo-historico"`

- [ ] **Step 3: Write minimal implementation**

```ts
// src/domain/custo-historico.ts
/**
 * QUAL CUSTO VALE QUANDO O RELATÓRIO PERGUNTA.
 *
 * Kaique, 18/08/2026: "ele tem que considerar sempre o custo do produto de
 * acordo com a data que foi fechada. Porque pode variar de um mês para o outro.
 * O custo do aço subiu 30%. Se alterar, o sistema tem que manter o que foi para
 * trás daquela data — senão distorce todo o período para trás."
 *
 * 🔴 O DEFEITO QUE ISTO EVITA: até 21/08/2026 o item guardava só o PREÇO
 * (`preco_m2`, `preco_metro`). O custo era recalculado do cadastro toda vez que
 * alguém perguntava — então o DRE de julho sairia com a bobina de agosto, e a
 * margem histórica mudaria sozinha a cada reajuste de aço. Ninguém notaria: os
 * dois números parecem certos.
 *
 * ⚠️ `confiavel: false` NÃO é detalhe de exibição. É o que permite ao relatório
 * separar fato de estimativa e dizer isso na tela. Somar as duas coisas num
 * total sem marcar é o modo de falha desta função.
 */

export type OrigemDoCusto = 'CONGELADO' | 'CADASTRO_HOJE' | 'INDISPONIVEL'

export interface EntradaCusto {
  /** O custo gravado na hora da venda. `null` em venda anterior à migration. */
  congelado: number | string | null | undefined
  /** O custo que o cadastro daria HOJE. Só vale como estimativa. */
  deHoje: number | string | null | undefined
}

export interface CustoResolvido {
  valor: number | null
  origem: OrigemDoCusto
  /** `true` só quando o número é o que valia na data da venda. */
  confiavel: boolean
}

/** `numeric` do Postgres chega como string; string inválida NÃO vira 0. */
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

export function custoDoRelatorio(v: EntradaCusto): CustoResolvido {
  const congelado = num(v.congelado)
  // ⚠️ `!== null`, não truthy: custo ZERO é decisão (brinde, amostra), e
  // `if (congelado)` cairia no cadastro de hoje justamente nesse caso.
  if (congelado !== null) return { valor: congelado, origem: 'CONGELADO', confiavel: true }

  const hoje = num(v.deHoje)
  if (hoje !== null) return { valor: hoje, origem: 'CADASTRO_HOJE', confiavel: false }

  // Zero entraria na soma e viraria margem de 100%. Ausência é ausência.
  return { valor: null, origem: 'INDISPONIVEL', confiavel: false }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/toledo && npx vitest run src/domain/custo-historico.test.ts`
Expected: PASS — 6 tests

- [ ] **Step 5: Commit**

```bash
git add src/domain/custo-historico.ts src/domain/custo-historico.test.ts
git commit -m "feat(toledo): regra de qual custo vale num relatório [call 18/08]"
```

---

### Task 2: A migration — colunas de custo no item e origem fiscal na compra

**Files:**
- Create: `supabase/migrations/063_custo_congelado_e_origem_fiscal.sql`

**Interfaces:**
- Produces: `toledo_negocio_produtos.custo_liquido_m`, `.custo_bruto_m`, `.custo_congelado_em` · `toledo_itens_pedido.custo_liquido_m`, `.custo_bruto_m` · `toledo_movimentacao_estoque.origem_fiscal`

- [ ] **Step 1: Escrever a migration**

```sql
-- CONGELAR O CUSTO NA VENDA E MARCAR A ORIGEM FISCAL DA COMPRA
--
-- Kaique, 18/08/2026: "ele tem que considerar sempre o custo de acordo com a
-- data que foi fechada. Se alterar, o sistema tem que manter o que foi para trás
-- — senão distorce todo o período para trás."
--
-- E: "quando eu fizer a compra da bobina, eu tenho que mencionar com nota ou sem
-- nota, para eu saber dois estoques."
--
-- ⚠️ NULO É DE PROPÓSITO nas linhas antigas. Preencher com o custo de hoje seria
-- inventar história: aquela venda foi fechada com outro custo, e ninguém sabe
-- qual. `custo-historico.ts` trata o nulo como estimativa e MARCA a linha.

begin;

-- ── Custo congelado no item do orçamento ───────────────────────────────────
alter table public.toledo_negocio_produtos
  add column if not exists custo_liquido_m numeric(12,4),
  add column if not exists custo_bruto_m   numeric(12,4),
  add column if not exists custo_congelado_em timestamptz;

comment on column public.toledo_negocio_produtos.custo_liquido_m is
  'Custo por metro COM crédito de imposto, na data em que o item foi salvo. Nunca recalcular.';
comment on column public.toledo_negocio_produtos.custo_bruto_m is
  'Custo por metro SEM crédito, na data em que o item foi salvo. Nunca recalcular.';
comment on column public.toledo_negocio_produtos.custo_congelado_em is
  'Quando o custo foi congelado. Nulo = item anterior à migration 063.';

-- ── O mesmo no item do pedido, que é o que o DRE lê ────────────────────────
alter table public.toledo_itens_pedido
  add column if not exists custo_liquido_m numeric(12,4),
  add column if not exists custo_bruto_m   numeric(12,4);

comment on column public.toledo_itens_pedido.custo_liquido_m is
  'Copiado do item do orçamento na geração do pedido. Fonte do DRE.';

-- ── Origem fiscal da entrada de estoque ────────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_type where typname = 'toledo_origem_fiscal') then
    create type toledo_origem_fiscal as enum ('COM_NOTA', 'SEM_NOTA');
  end if;
end $$;

alter table public.toledo_movimentacao_estoque
  add column if not exists origem_fiscal toledo_origem_fiscal;

comment on column public.toledo_movimentacao_estoque.origem_fiscal is
  'Como a mercadoria ENTROU. Sem nota não tem crédito de imposto — é o que separa os dois estoques do DRE. Nulo em movimento anterior à 063.';

commit;
```

- [ ] **Step 2: Conferir que a tabela de estoque tem esse nome**

Run:
```bash
cd apps/toledo && export $(grep -E '^(NEXT_PUBLIC_SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY)=' .env.local | xargs) && \
curl -sS -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/toledo_movimentacao_estoque?select=*&limit=1"
```
Expected: JSON com as colunas. **Se der `PGRST205`, a tabela tem outro nome** — descobrir com
`curl "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/" | python3 -c "import json,sys;print([k for k in json.load(sys.stdin)['paths'] if 'estoque' in k])"`
e corrigir a migration antes de aplicar.

- [ ] **Step 3: Aplicar a migration**

Aplicar via MCP do Supabase (`apply_migration`, banco da época, hoje desativado, nome `custo_congelado_e_origem_fiscal`) com o corpo do Step 1.

- [ ] **Step 4: Verificar que as colunas existem**

Run:
```bash
cd apps/toledo && export $(grep -E '^(NEXT_PUBLIC_SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY)=' .env.local | xargs) && \
curl -sS -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/toledo_negocio_produtos?select=custo_liquido_m,custo_bruto_m,custo_congelado_em&limit=1"
```
Expected: `[{"custo_liquido_m":null,"custo_bruto_m":null,"custo_congelado_em":null}]` — nulo é o esperado.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/063_custo_congelado_e_origem_fiscal.sql
git commit -m "feat(toledo): colunas de custo congelado e origem fiscal [call 18/08]"
```

---

### Task 3: Gravar o custo ao salvar o item do orçamento

**Files:**
- Modify: `src/app/painel/crm/actions.ts` — nas DUAS actions que gravam item (`adicionarProdutoNegocio` e `salvarEdicaoProduto`, hoje nas linhas ~591 e ~773, onde `medidas` é filtrado)

**Interfaces:**
- Consumes: `composicaoDaTelha` e `carregarCatalogo`, que essas actions **já usam** para calcular o preço
- Produces: linhas de `toledo_negocio_produtos` com `custo_liquido_m` e `custo_bruto_m` preenchidos

- [ ] **Step 1: Localizar onde o preço já é calculado**

Run: `cd apps/toledo && grep -n "composicaoDaTelha\|precoCalculado\|custo" src/app/painel/crm/actions.ts | head -20`

O custo **já é calculado** nessas actions para formar o preço — a composição devolve `custo.totalLiquido` e `custo.totalBruto`. A tarefa é **gravar** o que já existe, não calcular de novo.

- [ ] **Step 2: Write the failing test**

```ts
// qa/custo-congelado.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
const H = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' }
const U = `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1`

describe('🔴 todo item novo nasce com o custo congelado', () => {
  it('nenhum item criado depois da migration 063 fica sem custo', async () => {
    // A migration entrou em 21/08/2026. Item criado DEPOIS disso sem
    // `custo_liquido_m` é venda que o DRE nunca vai conseguir relatar.
    const r = await fetch(
      `${U}/toledo_negocio_produtos?select=id,created_at,custo_liquido_m&created_at=gte.2026-08-21&custo_liquido_m=is.null`,
      { headers: H },
    )
    const semCusto = (await r.json()) as { id: string; created_at: string }[]
    expect(
      semCusto.map((x) => `${x.id.slice(0, 8)} de ${x.created_at.slice(0, 10)}`),
      'item novo sem custo congelado — o DRE não vai poder relatar estas vendas',
    ).toEqual([])
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd apps/toledo && npx vitest run --config vitest.e2e.config.ts qa/custo-congelado.test.ts`
Expected: PASS trivialmente (não há item novo ainda). **Criar um item pelo sistema e rodar de novo** — aí ele FALHA, porque a action ainda não grava.

- [ ] **Step 4: Gravar o custo nas duas actions**

Em `src/app/painel/crm/actions.ts`, onde o `insert`/`update` de `toledo_negocio_produtos` monta o payload, acrescentar:

```ts
        // 🔴 O CUSTO CONGELA AQUI, e nunca mais muda.
        //
        // Kaique, 18/08/2026: "se alterar, o sistema tem que manter o que foi
        // para trás daquela data — senão distorce todo o período."
        //
        // O custo JÁ foi calculado acima para formar o preço; aqui ele só é
        // gravado. Recalcular na hora do relatório faria o DRE de julho sair com
        // a bobina de agosto, e a margem histórica mudaria sozinha a cada
        // reajuste de aço — sem ninguém notar, porque os dois números parecem
        // certos.
        custo_liquido_m: comp.ok ? comp.custo.totalLiquido : null,
        custo_bruto_m: comp.ok ? comp.custo.totalBruto : null,
        custo_congelado_em: comp.ok ? new Date().toISOString() : null,
```

⚠️ `comp` é o resultado de `composicaoDaTelha` que a action já tem em mãos. Se o nome da variável local for outro, usar o nome real — **não** chamar `composicaoDaTelha` de novo.

⚠️ **Item livre sem composição fica com custo nulo, de propósito**: não há de onde tirar o custo, e inventar zero viraria margem de 100% no DRE.

- [ ] **Step 5: Criar um item pelo sistema e rodar o teste**

Criar um produto num negócio pela tela e rodar:
`cd apps/toledo && npx vitest run --config vitest.e2e.config.ts qa/custo-congelado.test.ts`
Expected: PASS — e conferir o valor no banco:
```bash
curl -sS -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/toledo_negocio_produtos?select=custo_liquido_m,custo_bruto_m,preco_metro&order=created_at.desc&limit=1"
```
Expected: `custo_liquido_m` menor que `preco_metro` (o preço é custo × markup).

- [ ] **Step 6: Commit**

```bash
git add src/app/painel/crm/actions.ts qa/custo-congelado.test.ts
git commit -m "feat(toledo): congela o custo ao salvar item do orçamento [call 18/08]"
```

---

### Task 4: Levar o custo do orçamento para o item do pedido

**Files:**
- Modify: `src/app/painel/pedidos/shared.ts` — onde os itens do pedido são criados a partir do orçamento

**Interfaces:**
- Consumes: `toledo_negocio_produtos.custo_liquido_m` / `.custo_bruto_m` (Task 3)
- Produces: `toledo_itens_pedido.custo_liquido_m` / `.custo_bruto_m` — a fonte que o DRE vai ler

- [ ] **Step 1: Localizar a criação do item do pedido**

Run: `cd apps/toledo && grep -n "toledo_itens_pedido" src/app/painel/pedidos/shared.ts | head`

- [ ] **Step 2: Write the failing test**

```ts
// qa/custo-congelado.test.ts — acrescentar ao arquivo da Task 3
describe('🔴 o custo atravessa do orçamento para o pedido', () => {
  it('item de pedido criado depois da 063 carrega o custo do orçamento', async () => {
    // Se o custo parar no orçamento, o DRE — que lê o PEDIDO — fica cego.
    const r = await fetch(
      `${U}/toledo_itens_pedido?select=id,custo_liquido_m,pedido:pedido_id(criado_em)&custo_liquido_m=is.null`,
      { headers: H },
    )
    const linhas = (await r.json()) as { id: string; pedido: { criado_em: string } | null }[]
    const novos = linhas.filter((l) => (l.pedido?.criado_em ?? '') >= '2026-08-21')
    expect(novos.map((x) => x.id.slice(0, 8)), 'item de pedido novo sem custo').toEqual([])
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd apps/toledo && npx vitest run --config vitest.e2e.config.ts qa/custo-congelado.test.ts`
Expected: gerar um pedido a partir de um orçamento novo e ver FAIL.

- [ ] **Step 4: Copiar o custo na geração do pedido**

No `select` que lê `toledo_negocio_produtos`, acrescentar `custo_liquido_m, custo_bruto_m`. No payload do `insert` em `toledo_itens_pedido`:

```ts
      // 🔴 O CUSTO ATRAVESSA — não é recalculado.
      //
      // O DRE lê o PEDIDO, não o orçamento. Se o custo parasse lá atrás, o
      // relatório voltaria a perguntar ao cadastro de hoje e o problema inteiro
      // voltaria pela porta dos fundos.
      custo_liquido_m: p.custo_liquido_m ?? null,
      custo_bruto_m: p.custo_bruto_m ?? null,
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd apps/toledo && npx vitest run --config vitest.e2e.config.ts qa/custo-congelado.test.ts`
Expected: PASS — os dois testes.

- [ ] **Step 6: Commit**

```bash
git add src/app/painel/pedidos/shared.ts qa/custo-congelado.test.ts
git commit -m "feat(toledo): custo congelado atravessa para o item do pedido [call 18/08]"
```

---

### Task 5: Marcar a origem fiscal na entrada de estoque

**Files:**
- Modify: `src/app/painel/estoque/actions.ts` — a action de entrada
- Modify: a tela de entrada de estoque (achar com o grep do Step 1)

**Interfaces:**
- Produces: `toledo_movimentacao_estoque.origem_fiscal` preenchido em toda entrada nova

- [ ] **Step 1: Localizar a entrada de estoque**

Run: `cd apps/toledo && grep -rn "toledo_movimentacao_estoque" src/app/painel/estoque/ | head`

- [ ] **Step 2: Write the failing test**

```ts
// src/domain/origem-fiscal.test.ts
import { describe, it, expect } from 'vitest'
import { origemFiscalValida, ROTULO_ORIGEM_FISCAL } from './origem-fiscal'

describe('origem fiscal da entrada', () => {
  it('aceita só os dois valores que existem', () => {
    expect(origemFiscalValida('COM_NOTA')).toBe(true)
    expect(origemFiscalValida('SEM_NOTA')).toBe(true)
    expect(origemFiscalValida('TALVEZ')).toBe(false)
    expect(origemFiscalValida('')).toBe(false)
    expect(origemFiscalValida(null)).toBe(false)
  })

  it('cada uma tem rótulo em português para a tela', () => {
    expect(ROTULO_ORIGEM_FISCAL.COM_NOTA).toBe('Com nota')
    expect(ROTULO_ORIGEM_FISCAL.SEM_NOTA).toBe('Sem nota')
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd apps/toledo && npx vitest run src/domain/origem-fiscal.test.ts`
Expected: FAIL — módulo não existe

- [ ] **Step 4: Criar o domínio e usar na action**

```ts
// src/domain/origem-fiscal.ts
/**
 * COMO A MERCADORIA ENTROU — com nota ou sem nota.
 *
 * Kaique, 18/08/2026: "quando eu fizer a compra da bobina, eu tenho que
 * mencionar com nota ou sem nota, para eu saber DOIS ESTOQUES: o que eu tenho
 * com nota e o que eu tenho sem nota. Na hora que é sem nota, ele calcula o
 * preço bruto, daí não interfere imposto nenhum."
 *
 * É o que separa as duas linhas do DRE. Sem isso, "vendeu tanto com nota e tanto
 * sem nota" não tem como ser respondido — e ele foi explícito: "não dá para ser
 * tudo misturadão. O estoque é diferente. Da entrada até a saída."
 */
export const ORIGENS_FISCAIS = ['COM_NOTA', 'SEM_NOTA'] as const
export type OrigemFiscal = (typeof ORIGENS_FISCAIS)[number]

export const ROTULO_ORIGEM_FISCAL: Record<OrigemFiscal, string> = {
  COM_NOTA: 'Com nota',
  SEM_NOTA: 'Sem nota',
}

export function origemFiscalValida(v: unknown): v is OrigemFiscal {
  return typeof v === 'string' && (ORIGENS_FISCAIS as readonly string[]).includes(v)
}
```

Na action de entrada, ler do formulário e gravar:

```ts
  const origem = formData.get('origem_fiscal')
  // ⚠️ Não assume COM_NOTA quando vem vazio. Assumir errado aqui contamina o
  // DRE inteiro, e ninguém revisa entrada de estoque antiga.
  if (!origemFiscalValida(origem)) {
    return { ok: false, erro: 'Informe se a compra foi com nota ou sem nota.' }
  }
```

E na tela, um seletor obrigatório com os dois rótulos.

- [ ] **Step 5: Run test to verify it passes**

Run: `cd apps/toledo && npm test`
Expected: PASS — toda a suíte

- [ ] **Step 6: Commit**

```bash
git add src/domain/origem-fiscal.ts src/domain/origem-fiscal.test.ts src/app/painel/estoque/
git commit -m "feat(toledo): origem fiscal na entrada de estoque [call 18/08]"
```

---

### Task 6: A conferência para de comparar duas réguas em silêncio

**Files:**
- Modify: `src/app/painel/pedidos/[id]/detalhe.tsx:352` — onde `extratoDoPreco` recalcula
- Modify: `src/app/painel/pedidos/[id]/conferencia-preco.tsx` — a tela que mostra

**Interfaces:**
- Consumes: `custoDoRelatorio` (Task 1) e `custo_liquido_m` do item (Task 4)
- Produces: o extrato passa a carregar `precoVendido` ao lado de `preco`

**Por que esta task existe (Rodrigo, 21/08/2026):**

> "Se mudar o preço no dia de hoje, as vendas/pedidos de ontem ficam com o mesmo
> preço da data de ontem registradas no sistema, sem alterar. Correto?"

Correto — e o **banco já faz isso**: `preco_metro`, `preco_cheio`, `preco_piso` e
`subtotal` são gravados na linha do item, e mudar a margem hoje não os toca.

O furo é a **tela**. `detalhe.tsx:352` recalcula com `margensDoTipo(cat.margens, ...)`
— as margens de HOJE — e mostra esse número na conferência. Num pedido antigo,
depois de qualquer mexida na margem, o botão exibe um preço que **não é o que foi
vendido**, sem dizer que mudou de régua.

Quem abre para conferir vê um número que não bate com a nota e conclui que o
sistema errou. O cálculo está certo; a tela é que compara duas coisas calada.

- [ ] **Step 1: Write the failing test**

```ts
// src/domain/custo-historico.test.ts — acrescentar
describe('conferência: o vendido e a régua de hoje são coisas diferentes', () => {
  it('🔴 quando divergem, a tela precisa dos DOIS números', () => {
    // A margem mudou de 89% para 50% em 18/08. Um pedido de antes foi vendido a
    // 105,20; pela régua de hoje daria 83,41. Mostrar só o segundo faz o
    // conferente achar que o sistema errou.
    const r = compararComOVendido({ vendido: 105.2, peloCadastroDeHoje: 83.41 })
    expect(r.divergem).toBe(true)
    expect(r.vendido).toBe(105.2)
    expect(r.hoje).toBe(83.41)
  })

  it('quando batem, não há o que avisar', () => {
    expect(compararComOVendido({ vendido: 83.41, peloCadastroDeHoje: 83.41 }).divergem).toBe(false)
  })

  it('um centavo de arredondamento não conta como divergência', () => {
    expect(compararComOVendido({ vendido: 83.41, peloCadastroDeHoje: 83.42 }).divergem).toBe(false)
  })

  it('sem preço vendido gravado, não inventa comparação', () => {
    expect(compararComOVendido({ vendido: null, peloCadastroDeHoje: 83.41 }).divergem).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/toledo && npx vitest run src/domain/custo-historico.test.ts`
Expected: FAIL — `compararComOVendido is not exported`

- [ ] **Step 3: Implementar**

```ts
// src/domain/custo-historico.ts — acrescentar

export interface ComparacaoComVendido {
  vendido: number | null
  hoje: number | null
  /** `true` só quando os dois existem e diferem por mais de um centavo. */
  divergem: boolean
}

/**
 * O QUE FOI VENDIDO × O QUE SAIRIA HOJE.
 *
 * A conferência de preço recalcula do cadastro atual — é para isso que ela
 * serve. Mas num pedido antigo, depois de uma mexida na margem, esse número não
 * é o que o cliente pagou. Trocar um pelo outro em silêncio faz o conferente
 * achar que o sistema errou.
 *
 * Um centavo de folga: arredondamento não é divergência.
 */
export function compararComOVendido(v: {
  vendido: number | string | null | undefined
  peloCadastroDeHoje: number | string | null | undefined
}): ComparacaoComVendido {
  const vendido = num(v.vendido)
  const hoje = num(v.peloCadastroDeHoje)
  const divergem = vendido !== null && hoje !== null && Math.abs(vendido - hoje) > 0.015
  return { vendido, hoje, divergem }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/toledo && npx vitest run src/domain/custo-historico.test.ts`
Expected: PASS — 10 tests

- [ ] **Step 5: Usar na tela**

Em `detalhe.tsx:352`, passar o preço gravado adiante:

```ts
      const m = margensDoTipo(cat.margens, cat.margensPorTipo, tipo.id)
      const extrato = extratoDoPreco(r.custo, m, metros, tabela)
      // O preço que o cliente PAGOU vai junto — ver `compararComOVendido`.
      return { ...base, extrato, precoVendido: Number(i.preco_m2) }
```

E em `conferencia-preco.tsx`, quando `compararComOVendido(...).divergem`, uma
tarja âmbar acima do extrato:

```tsx
{cmp.divergem && (
  <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
    Vendido por <strong>{reais(cmp.vendido ?? 0)}</strong>/m. A conta abaixo usa o
    cadastro de <strong>hoje</strong> e daria {reais(cmp.hoje ?? 0)}/m — o preço do
    pedido não muda.
  </p>
)}
```

- [ ] **Step 6: Commit**

```bash
git add src/domain/custo-historico.ts src/domain/custo-historico.test.ts \
  'src/app/painel/pedidos/[id]/detalhe.tsx' 'src/app/painel/pedidos/[id]/conferencia-preco.tsx'
git commit -m "fix(toledo): conferência mostra o vendido ao lado da régua de hoje [call 18/08]"
```

---

### Task 7: Fechar o ciclo — typecheck, build, deploy e verificação na tela

**Files:** nenhum novo

- [ ] **Step 1: Typecheck**

Run: `cd apps/toledo && npx tsc --noEmit`
Expected: saída vazia. Qualquer linha é erro.

- [ ] **Step 2: Suíte completa**

Run: `cd apps/toledo && npm test && npm run qa`
Expected: domínio + tela + e2e, todos verdes.

- [ ] **Step 3: Build e deploy**

Run: `cd apps/toledo && sed -i '' "s/export const VERSAO = 'v10.1'/export const VERSAO = 'v10.2'/" src/lib/versao.ts && npm run build && ./deploy.sh`
Expected: `✓ NO AR`

- [ ] **Step 4: Verificar na tela** (regra `testar-no-navegador-antes-de-entregar`)

Criar um item de orçamento pela tela e conferir no banco que `custo_liquido_m` veio preenchido e é **menor que** `preco_metro`. Fazer uma entrada de estoque e conferir que ela **recusa** sem a origem fiscal.

- [ ] **Step 5: Atualizar o grafo e commitar**

```bash
cd apps/toledo && graphify update .
git add -A && git commit -m "chore(toledo): v10.2 — custo congelado e origem fiscal no ar"
```

---

## Self-Review

**Cobertura da spec (Fatia 1 do roadmap):**

| Requisito da call | Task |
|---|---|
| Custo travado na data da venda (`28:51`) | 1, 2, 3, 4 |
| Compra com nota × sem nota → dois estoques (`14:10`) | 2, 5 |
| Relatório não pode reescrever o passado | 1 (a marca `confiavel`) |

| Preço de ontem não muda ao mexer na margem hoje | ✅ **já funcionava** — o banco grava `preco_metro`; a Task 6 corrige só a TELA de conferência, que recalculava calada |

**Fora do escopo desta fatia, de propósito:** a tela do DRE (Fatia 3), a regra
fiscal por estado (Fatia 2) e tudo de corte e dobra (Fatia 4). Esta fatia só
**captura o dado** — é o que não pode esperar.

**Consistência de tipos:** `custoDoRelatorio` devolve `CustoResolvido`; as colunas
são `numeric(12,4)` e chegam como string, tratadas por `num()` na Task 1.
`OrigemFiscal` é o mesmo `enum` do Postgres e do TypeScript.

**Risco conhecido:** as Tasks 3, 4 e 5 dependem de nomes de variáveis e de tabela
que o plano não pôde fixar sem abrir os arquivos. Cada uma começa com um `grep`
para descobrir o nome real antes de editar — e a Task 2 tem um passo explícito
para o caso de `toledo_movimentacao_estoque` ter outro nome.
