# Importação de ponto (AFD) — do arquivo do relógio ao espelho

> **Contexto.** O ponto da Toledo NÃO é batido no sistema. O relógio da fábrica
> é o REP oficial; ele exporta um AFD, e o sistema **lê** esse arquivo para
> tratar os dados. Ferramenta de análise não precisa de registro no INPI.
>
> **Já existe e está testado** (não reimplementar):
> - `src/domain/rh/afd.ts` — `lerAFD(conteudo)`, `detectarLeiaute`,
>   `somenteDigitos(v, ultimos?)`. Devolve `LeituraAFD` com `leiaute`
>   ('P671'|'P1510'), `tipoDocumento` ('CPF'|'PIS'), `empregador`, `marcacoes`
>   (`{nsr, dia, minuto, documento, linha}`), `documentos: Set<string>`,
>   `primeiroDia`, `ultimoDia`, `problemas: string[]`.
> - `src/domain/rh/jornada.ts` — `apurarDia({marcacoes, previstoMin,
>   intervaloPrevistoMin, previstas?})` → `DiaApurado`.
>   `minutosDoRelogio`, `relogioDeMinutos`.
> - `src/domain/rh/custo-pessoal.ts` — provisões e férias.
> - `src/app/painel/rh/shared.ts` — `guardaRh()`, `funcionarios()`,
>   `jornadas()`, `encargos()`, `beneficiosPorFuncionario()`.
> - Tabelas (migration 071): `toledo_rh_funcionarios` (com `cpf`),
>   `toledo_rh_marcacoes` (`funcionario_id, dia, minuto, origem, ajustada_por,
>   ajuste_motivo`), `toledo_rh_jornadas` (`horarios` jsonb, 0=dom..6=sáb, com
>   `{entrada, saidaAlmoco, voltaAlmoco, saida}`), `toledo_rh_ocorrencias`.

## Global Constraints

Valem para TODAS as tarefas. O revisor recebe estas linhas.

1. **Português nos nomes de domínio e em toda a UI.** Comentários em português.
2. **Comentário explica POR QUÊ, nunca o quê.** Onde a decisão tem consequência
   invisível (dado errado com cara de certo), abrir com `🔴` e dizer o que
   quebra se for feito do outro jeito. Sem comentário decorativo.
3. **Nunca inventar dado.** Ausência é `null` e a tela diz que não sabe. Zero e
   string vazia são AFIRMAÇÕES e não podem substituir "não informado".
4. **TDD:** teste antes da implementação, e o teste precisa MORDER — asserção
   que passa com o código quebrado não conta. Rodar e colar a saída no report.
5. **Sem `any`.** Tipos explícitos. `npx tsc --noEmit` limpo é obrigatório.
6. **Imports absolutos** (`@/...`), nunca relativos que subam diretório.
7. **Domínio puro é `src/domain/**`: sem Next, sem Supabase, sem I/O.**
8. **Server action valida no servidor.** Nunca confiar em valor vindo do
   navegador para decisão de dado. O que sobe é escolha, não cálculo.
9. **Toda tela deste plano passa por `guardaRh()`** — RH mostra salário.
10. **Não rodar `npm run build` sem necessidade** (é lento); `npx tsc --noEmit`
    e `npx vitest run <arquivo>` são o gate de cada tarefa.
11. Ao terminar, commitar com mensagem em português explicando a DECISÃO, não a
    lista de arquivos.

---

## Task 1 — Casar o documento do arquivo com o funcionário

**Arquivo novo:** `src/domain/rh/casar-funcionarios.ts` + `.test.ts`
**Domínio puro.**

O AFD identifica a pessoa por **CPF** (leiaute 671) ou **PIS** (leiaute 1510), e
o cadastro (`toledo_rh_funcionarios`) só tem `cpf`. Esta tarefa resolve o
casamento e, principalmente, **o que fazer quando não casa**.

### Assinatura exata

```ts
export interface PessoaDoCadastro {
  id: string
  nome: string
  cpf: string | null
  matricula: string | null
}

export type StatusCasamento = 'CASADO' | 'NAO_ENCONTRADO' | 'AMBIGUO'

export interface Casamento {
  /** O documento como veio no arquivo, com zeros à esquerda. */
  documento: string
  status: StatusCasamento
  /** Preenchido só quando `status === 'CASADO'`. */
  funcionarioId: string | null
  funcionarioNome: string | null
  /** Quantas marcações do arquivo pertencem a este documento. */
  marcacoes: number
  /** Em AMBIGUO, os candidatos que empataram. */
  candidatos: { id: string; nome: string }[]
}

export function casarDocumentos(v: {
  documentos: Map<string, number>   // documento → quantas marcações
  cadastro: PessoaDoCadastro[]
  tipoDocumento: 'CPF' | 'PIS'
}): Casamento[]

/** Resumo para a tela decidir se dá para importar. */
export function resumoDoCasamento(cs: Casamento[]): {
  casados: number
  naoEncontrados: number
  ambiguos: number
  marcacoesCasadas: number
  marcacoesOrfas: number
  podeImportar: boolean
}
```

### Regras (cada uma precisa de teste)

- **Comparar por dígitos, pelos 11 últimos.** O leiaute reserva 12 posições
  para um CPF de 11 dígitos: ele chega com zero à esquerda. Usar
  `somenteDigitos(doc, 11)` dos DOIS lados. Teste: `'012345678901'` do arquivo
  casa com `'123.456.789-01'` do cadastro.
- **Funcionário sem CPF cadastrado nunca casa** — e não vira `AMBIGUO`. Ele
  simplesmente não é candidato.
- **Dois funcionários com o mesmo CPF → `AMBIGUO`**, com os dois em
  `candidatos`. 🔴 Escolher o primeiro poria o ponto de uma pessoa na ficha de
  outra, e ninguém confere ponto alheio.
- **`tipoDocumento === 'PIS'` → tudo `NAO_ENCONTRADO`**, porque o cadastro não
  guarda PIS. 🔴 Casar PIS contra a coluna de CPF acharia coincidência de
  dígitos, o que é pior que não achar. Teste explícito.
- `podeImportar` é `true` quando existe **ao menos um** casado. Arquivo com
  parte casada e parte órfã é importável — as órfãs ficam de fora e a tela
  mostra.
- `marcacoesOrfas` = soma das marcações de documentos `NAO_ENCONTRADO` +
  `AMBIGUO`.
- Lista vazia devolve resumo zerado com `podeImportar: false`.

---

## Task 2 — Migration: histórico de importações

**Arquivo novo:** `supabase/migrations/072_rh_importacoes_de_ponto.sql`
**Aplicar** com o MCP Supabase (`apply_migration`, banco da época, hoje desativado)
**e** salvar o arquivo com o mesmo SQL.

```sql
create table if not exists public.toledo_rh_importacoes (
  id uuid primary key default gen_random_uuid(),
  arquivo_nome text not null,
  leiaute text,
  primeiro_dia date,
  ultimo_dia date,
  marcacoes_lidas integer not null default 0,
  marcacoes_gravadas integer not null default 0,
  marcacoes_orfas integer not null default 0,
  problemas jsonb not null default '[]'::jsonb,
  importado_por uuid references public.toledo_profiles(user_id) on delete set null,
  importado_em timestamptz not null default now(),
  constraint toledo_rh_imp_leiaute_ck check (leiaute is null or leiaute in ('P671','P1510'))
);
```

E em `toledo_rh_marcacoes`, ligar a marcação à importação que a trouxe:

```sql
alter table public.toledo_rh_marcacoes
  add column if not exists importacao_id uuid references public.toledo_rh_importacoes(id) on delete set null;
```

**🔴 A chave que impede duplicata** — subir o mesmo arquivo duas vezes é o erro
mais provável desta tela, e marcação duplicada vira hora extra que ninguém
trabalhou:

```sql
create unique index if not exists toledo_rh_marc_unica
  on public.toledo_rh_marcacoes (funcionario_id, dia, minuto);
```

O cabeçalho do arquivo `.sql` deve explicar: por que o índice único existe, e
que `importacao_id` é nulo em marcação lançada à mão.

---

## Task 3 — Server actions: pré-visualizar e confirmar

**Arquivo novo:** `src/app/painel/rh/ponto/actions.ts`

### `previsualizarAFD(formData: FormData)`

Recebe o arquivo (`campo 'arquivo'`), **não grava nada**. Devolve:

```ts
export interface PreviaImportacao {
  ok: boolean
  erro?: string
  arquivoNome: string
  leiaute: 'P671' | 'P1510' | null
  tipoDocumento: 'CPF' | 'PIS' | null
  primeiroDia: string | null
  ultimoDia: string | null
  totalMarcacoes: number
  casamentos: Casamento[]
  resumo: ReturnType<typeof resumoDoCasamento>
  problemas: string[]
}
```

- Ler o arquivo como texto **latin-1 / ISO-8859-1** — o anexo do AFD determina
  esse encoding. 🔴 Ler como UTF-8 corrompe acento em nome de empregador e pode
  deslocar posição em arquivo com caractere acentuado.
- Sem arquivo, arquivo vazio ou `lerAFD` sem leiaute → `ok: false` com `erro`
  em português, e nunca uma prévia vazia que parece sucesso.
- Passa por `guardaRh()`.

### `confirmarImportacao(payload)`

Grava as marcações dos casamentos `CASADO`. Recebe **apenas o conteúdo do
arquivo e o nome** — 🔴 recalcula a leitura e o casamento no servidor. Aceitar a
lista de marcações que o navegador mandou deixaria quem envia o request escolher
o próprio ponto.

- Insere em `toledo_rh_marcacoes` com `origem: 'IMPORTADA'` e `importacao_id`.
- **Idempotente:** usar `upsert` com `onConflict: 'funcionario_id,dia,minuto'` e
  `ignoreDuplicates: true`. Subir o mesmo arquivo de novo não duplica nada.
- Grava a linha em `toledo_rh_importacoes` com os contadores e os `problemas`.
- Devolve `{ ok, gravadas, jaExistiam, orfas, importacaoId }`.
- Passa por `guardaRh()`.

**Teste:** um `.test.ts` cobrindo a montagem do payload de gravação a partir de
`LeituraAFD` + `Casamento[]` — extraia essa transformação para uma função pura
exportada (`marcacoesParaGravar`) e teste ela. Não testar o I/O do Supabase.

---

## Task 4 — Tela de upload com pré-visualização

**Arquivos novos:** `src/app/painel/rh/ponto/page.tsx` (server) +
`src/app/painel/rh/ponto/importar.tsx` (client)

Fluxo em dois passos, **nunca um só**:

1. Escolher o arquivo → chama `previsualizarAFD` → mostra o que vai acontecer
2. Confirmar → chama `confirmarImportacao`

🔴 Importar direto no upload tiraria a única chance de alguém ver que o leiaute
foi detectado errado, ou que 40 marcações são de gente que não está cadastrada.

A prévia mostra, com destaque:

- **O leiaute detectado**, por extenso ("Portaria 671" / "Portaria 1510"), e o
  período do arquivo. 🔴 É a defesa contra data trocada: 07/09 e 09/07 são as
  duas válidas, e ler pelo leiaute errado não dá erro.
- Quantas pessoas o arquivo cobre e quantas casaram.
- **Cada `NAO_ENCONTRADO` e `AMBIGUO` nominalmente**, com o documento e quantas
  marcações se perdem — não um contador agregado. Quem lê precisa saber QUEM
  ficou de fora.
- Os `problemas` do parser, com número de linha.
- O botão de confirmar fica **desabilitado** quando `podeImportar` é `false`.

Usar os componentes de `@/components/ui` (`Card`, `PageHeader`, `Kpi`, `Badge`,
`Btn`, `Vazio`) e os tokens do `DESIGN.md`. Sem cor nova.

Ao final, rodar `/impeccable polish src/app/painel/rh/ponto/importar.tsx` e
relatar o que apareceu (regra da casa: `.claude/rules/impeccable-no-dev-squad.md`).

---

## Task 5 — Espelho de ponto do mês

**Arquivos novos:** `src/app/painel/rh/ponto/espelho/page.tsx` e o que precisar.

Uma pessoa, um mês. Para cada dia: as marcações, o previsto, o apurado.

- Usa `apurarDia` (já existe) com a jornada do funcionário
  (`toledo_rh_jornadas.horarios`, chave `0`=domingo..`6`=sábado). Dia sem
  horário na jornada é folga (`previstoMin: 0`).
- Monta `previstas` a partir da jornada quando os quatro horários existem —
  🔴 sem isso `apurarDia` não consegue verificar o teto de 5 min POR MARCAÇÃO e
  devolve `porMarcacaoVerificado: false`. A tela precisa refletir essa diferença,
  não afirmar "dentro da tolerância" quando só metade da lei foi conferida.
- **Turno virado:** marcação do dia seguinte com minuto baixo que pertence ao
  turno da véspera. Nesta tarefa, NÃO remontar: mostrar cada dia como está e
  deixar o dia com marcação ímpar aparecer como pendente. Remontagem é decisão
  de jornada e fica para depois — **e a tela deve dizer isso** onde o caso
  aparecer, em vez de silenciar.
- Somar no rodapé: trabalhado, extras, atrasos, noturno, faltas, dias pendentes.
- Destacar, com cor de atenção: `pendente`, `falta`, `intervaloIrregular`.

Selecionar funcionário e mês por query string (`?f=<id>&m=AAAA-MM`).
