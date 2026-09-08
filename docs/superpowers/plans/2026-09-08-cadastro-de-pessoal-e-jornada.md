# Cadastro de pessoal e jornada — a porta que falta no RH

> **O problema.** O módulo de RH lê `toledo_rh_funcionarios` e `toledo_rh_jornadas`
> em cinco lugares e **nunca escreve neles**. Grep confirma: zero `insert`,
> `update` ou `upsert` nessas tabelas no sistema inteiro. As duas estão vazias, e
> sem elas a importação de ponto casa zero documentos e o espelho vira folga
> todo dia. Foi construído o telhado antes da porta.
>
> **Já existe e está pronto** (não reimplementar):
> - Tabelas da migration 071. `toledo_rh_funcionarios`: `nome`, `cpf` (único
>   quando não nulo), `matricula`, `profile_id` (FK opcional para
>   `toledo_profiles.user_id`), `cargo_id` (FK `toledo_cargos`), `cargo_texto`,
>   `setor`, `admissao` (NOT NULL), `demissao`, `salario`, `jornada_id`,
>   `ferias_inicio_aquisitivo`, `telefone`, `observacao`, `ativo`.
>   `toledo_rh_jornadas`: `nome`, `horarios` jsonb, `carga_semanal_min`, `ativo`.
> - `src/app/painel/rh/shared.ts` — `guardaRh()`, `funcionarios()`, `jornadas()`,
>   `encargos()`. Os tipos `FuncionarioRow`, `JornadaRow`, `HorarioDoDia`.
> - `src/domain/rh/jornada.ts` — `minutosDoRelogio(v)` devolve `null` para lixo,
>   `relogioDeMinutos(min)`.
> - `src/domain/rh/custo-pessoal.ts` — `situacaoFerias`, `custoMensal`.
> - `src/app/painel/rh/page.tsx` — a lista que vai ganhar o botão de cadastrar.
>
> **Espelhe o padrão de:** `src/app/painel/equipe/actions.ts` +
> `src/app/painel/equipe/nova/form.tsx` (criar pessoa) e
> `src/app/painel/cadastros/margens/actions.ts` (validação e auditoria).

## Global Constraints

Valem para as duas tarefas. O revisor recebe estas linhas.

1. **Português nos nomes de domínio e em toda a UI.** Comentários em português.
2. **Comentário explica POR QUÊ, nunca o quê.** Consequência invisível abre com
   `🔴` e diz o que quebra se for feito do outro jeito. Sem comentário decorativo.
3. **Nunca inventar dado.** Ausência é `null` e a tela diz que não sabe. Zero e
   string vazia são AFIRMAÇÕES e não substituem "não informado". Em especial:
   salário vazio é `null`, nunca `0` — `0` diria que a pessoa trabalha de graça e
   entraria no custo da folha.
4. **TDD na parte pura.** Teste antes, e o teste precisa MORDER. Rodar e colar a
   saída no report.
5. **Sem `any`.** `npx tsc --noEmit` limpo.
6. **Imports absolutos** (`@/...`) no código de produção.
7. **Domínio puro é `src/domain/**`**: sem Next, sem Supabase, sem I/O.
8. **Server action valida no servidor**, sempre. Validação de tela é conveniência.
9. **Toda tela e toda action passam por `guardaRh()`** — RH mostra salário.
10. **O gate é `npx tsc --noEmit`, `npx vitest run <arquivo>` E `npm run build`.**
    🔴 `tsc` NÃO pega assinatura inválida de página do Next: um `export` a mais
    num `page.tsx` compila no tsc e quebra o build. Já aconteceu neste módulo.
11. Commit com mensagem em português explicando a DECISÃO.

---

## Task 1 — Cadastro de jornada

**Vem primeiro:** o funcionário aponta para uma jornada, e cadastrar pessoa sem
ter jornada obriga a voltar depois.

**Arquivos novos:** `src/domain/rh/horarios-jornada.ts` + `.test.ts`,
`src/app/painel/rh/jornadas/page.tsx`, `.../jornadas/form.tsx`,
`.../jornadas/actions.ts`.

### O domínio (puro, testado)

```ts
export const DIAS_SEMANA = [
  { indice: '0', nome: 'Domingo', curto: 'Dom' },
  … até '6' / 'Sábado' / 'Sáb'
] as const

/** O que o formulário manda, por dia. Campo vazio = não trabalha. */
export interface HorarioDoFormulario {
  entrada?: string | null
  saidaAlmoco?: string | null
  voltaAlmoco?: string | null
  saida?: string | null
}

export type ProblemaJornada = { dia: string; erro: string }

export function validarHorarios(
  form: Record<string, HorarioDoFormulario>,
): { ok: true; horarios: Record<string, HorarioDoFormulario>; cargaSemanalMin: number }
 | { ok: false; problemas: ProblemaJornada[] }

/** Minutos previstos num dia, a partir do horário. `0` = folga. */
export function minutosPrevistos(h: HorarioDoFormulario | undefined): number
```

### Regras (cada uma com teste que morde)

- **Dia com os quatro campos vazios é FOLGA** e sai do objeto gravado — não vira
  `{entrada: null, …}`. 🔴 Guardar a chave com nulos faria o espelho tratar como
  jornada incompleta em vez de folga, e o dia apareceria com "cadastro
  incompleto" para sempre. Os dois estados já são distinguidos em
  `espelho-ponto.ts`; a escrita tem que respeitar a mesma fronteira.
- **Entrada e saída são obrigatórias juntas.** Só entrada, ou só saída, é
  problema com o nome do dia — não se completa sozinho.
- **Almoço é os dois ou nenhum.** Só `saidaAlmoco` sem `voltaAlmoco` é erro.
- **Hora inválida é erro, não meia-noite.** Use `minutosDoRelogio` de
  `@/domain/rh/jornada` (devolve `null` para lixo).
- **Saída antes da entrada** só é válida se for turno virado — aceite e calcule
  atravessando a meia-noite (`saida < entrada` ⇒ `+1440`). Teste com 22:00→06:00
  dando 480 min.
- **Volta do almoço antes da saída para o almoço** é erro sempre.
- `cargaSemanalMin` = soma dos sete dias.
- Jornada sem NENHUM dia preenchido é erro ("uma jornada precisa de pelo menos um
  dia de trabalho").

### A tela

Lista as jornadas com nome, carga semanal legível (`44h00`) e quantos
funcionários usam cada uma. Formulário com uma linha por dia da semana e os
quatro campos de hora. Mostra a carga calculada ao lado de cada dia e o total.

Ações: criar, editar, e **desativar em vez de apagar** — jornada apagada
deixaria funcionário órfão. Se alguém tentar desativar uma jornada em uso, avise
quantos funcionários dependem dela e não bloqueie (é decisão de quem cadastra).

---

## Task 2 — Cadastro de funcionário

**Arquivos novos:** `src/app/painel/rh/funcionarios/novo/page.tsx`,
`.../funcionarios/[id]/page.tsx`, `.../funcionarios/form.tsx`,
`.../funcionarios/actions.ts`. E o botão "Cadastrar funcionário" em
`src/app/painel/rh/page.tsx`.

### Campos

Obrigatórios: **nome** e **admissão**. Todo o resto é opcional e vazio grava
`null`.

Opcionais: CPF, matrícula, cargo (do cadastro `toledo_cargos` OU texto livre),
setor, salário, jornada, telefone, observação, `ferias_inicio_aquisitivo`,
`profile_id` (vincular a um usuário do sistema).

### Regras (com teste na parte pura — extraia a validação para
`src/domain/rh/cadastro-funcionario.ts`)

- **CPF: valide o dígito verificador.** 🔴 CPF errado não casa com o AFD e o
  ponto da pessoa some sem erro nenhum — é o defeito mais provável deste
  cadastro, e o mais silencioso. Guarde só dígitos.
- **CPF duplicado** tem índice único no banco: trate o erro e diga *quem* já tem
  aquele CPF, não "erro ao salvar".
- **Salário vazio grava `null`, nunca `0`.**
- **Demissão anterior à admissão** é erro.
- **`ferias_inicio_aquisitivo` vazio**: a tela deve deixar claro que, em branco,
  o cálculo de férias usa a data de admissão (é o que `rh/page.tsx` já faz).
- **Cargo:** se escolher do cadastro, grava `cargo_id` e `cargo_texto` fica
  `null`; se digitar, o inverso. 🔴 Gravar os dois faria duas fontes para o mesmo
  campo, e a tela teria que escolher uma — foi assim que o preço do sistema já
  divergiu da planilha uma vez.
- **Desativar em vez de apagar.** Funcionário com marcação de ponto não pode
  sumir: o espelho do mês passado deixaria de existir.

### O que a tela precisa mostrar ao editar

A situação de férias (`situacaoFerias` já existe) e o custo mensal daquela
pessoa (`custoMensal`), com o aviso de encargo não configurado que
`rh/page.tsx` já usa.
