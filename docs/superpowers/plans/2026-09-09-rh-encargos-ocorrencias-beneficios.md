# RH: encargos, ocorrências e benefícios — o que falta para o módulo servir

> **Onde estamos.** O RH já tem: cadastro de funcionário e de jornada, importação
> do AFD do relógio, espelho de ponto mensal e custo de pessoal com provisões.
> Três buracos impedem o módulo de ser usado de verdade:
>
> 1. **Encargos zerados** — o custo da folha sai subestimado em ~35% e a tela
>    avisa, mas ninguém tem como preencher (só SQL).
> 2. **Ocorrências sem escrita** — o espelho JÁ LÊ `toledo_rh_ocorrencias` e trata
>    o dia como não-contável, mas não existe tela para lançar férias ou atestado.
>    Hoje quem tirou férias aparece com o mês inteiro de falta.
> 3. **Benefícios sem escrita** — `beneficiosPorFuncionario()` já soma e entra no
>    custo; as duas tabelas estão vazias e sem tela.
>
> **Já existe e está pronto** (não reimplementar):
> - `src/app/painel/rh/shared.ts` — `guardaRh()`, `funcionarios(incluirInativos?)`,
>   `jornadas()`, `encargos()`, `beneficiosPorFuncionario()`, `funcionario(id)`,
>   `cargos()`, `perfisParaVincular()`.
> - `src/domain/rh/custo-pessoal.ts` — `EncargosPct` (`inssPatronal`, `rat`,
>   `terceiros`, `fgts`), `ENCARGOS_ZERADOS`, `custoMensal`, `custoDaFolha`,
>   `situacaoFerias`.
> - `src/domain/rh/espelho-ponto.ts` — `TipoOcorrencia`, `OcorrenciaPeriodo`
>   (`{tipo, inicio, fim}`), `ocorrenciaDoDia(dia, ocorrencias)`,
>   `contaComoFalta(apurado, {foraDoVinculo, ocorrencia})`. 🔴 **Ocorrência do
>   tipo `FALTA` NÃO isenta** — só os outros tipos. Está em
>   `espelho-ponto.ts:269`, e a escrita tem que respeitar isso.
> - Tabelas (migration 071): `toledo_rh_config` (linha única id=1, os quatro
>   percentuais), `toledo_rh_ocorrencias` (`funcionario_id`, `tipo`, `inicio`,
>   `fim`, `justificada`, `observacao`, `anexo_url`, `criado_por`),
>   `toledo_rh_beneficios` (`nome`, `tipo`, `custo_empresa`,
>   `desconto_funcionario`, `ativo`), `toledo_rh_funcionario_beneficios`
>   (PK composta `funcionario_id`+`beneficio_id`, `custo_empresa`,
>   `desconto_funcionario`, `desde`, `ate`).
>
> **Espelhe o padrão de:** `src/app/painel/rh/jornadas/` e
> `src/app/painel/rh/funcionarios/` — são os irmãos mais próximos, e a
> consistência entre eles vale mais que preferência pessoal.

## Global Constraints

Valem para as três tarefas. O revisor recebe estas linhas.

1. **Português nos nomes e em TODA a interface**, inclusive títulos de seção em
   comentário. Já escapou um "CONVENTIONS" antes.
2. **Comentário explica POR QUÊ, nunca o quê.** Consequência invisível abre com
   `🔴` e diz o que quebra se for feito do outro jeito.
3. **Nunca inventar dado.** Ausência é `null` e a tela diz que não sabe. Zero e
   string vazia são AFIRMAÇÕES.
4. **TDD na parte pura.** Teste antes, e ele precisa MORDER.
5. **Sem `any`.**
6. **Imports absolutos** (`@/...`) no código de produção.
7. **`src/domain/**` é puro**: sem Next, sem Supabase, sem I/O.
8. **Server action valida no servidor.**
9. **Tela e action passam por `guardaRh()`.**
10. **OS TRÊS GATES:** `npx tsc --noEmit` limpo, `npx vitest run <arquivo>` verde,
    **e `npm run build` compilando.** 🔴 O `tsc` NÃO valida assinatura de página
    do Next — um `export` a mais num `page.tsx` compila e quebra o build. Já
    aconteceu duas vezes neste módulo. Componente auxiliar vai em arquivo irmão.
11. **Toda action que muda dado chama `auditar()`**, e 🔴 **não grava valor
    sensível no payload auditado** — `/painel/log` é tela concedível a
    não-admin. Salário e CPF já foram redigidos em `funcionarios/actions.ts`;
    siga o mesmo padrão.
12. Commit com mensagem em português explicando a DECISÃO.

---

## Task 1 — Encargos patronais

A menor das três, e a que destrava o número do DRE.

**Arquivos novos:** `src/app/painel/rh/encargos/page.tsx`, `.../encargos/form.tsx`,
`.../encargos/actions.ts`. Entrada no menu, em `src/app/painel/nav.ts`, no setor
"Pessoas & RH".

Quatro campos, gravando em `toledo_rh_config` (linha única, `id = 1`):
`inss_patronal_pct`, `rat_pct`, `terceiros_pct`, `fgts_pct`.

### O que a tela precisa fazer além de salvar

- **Mostrar o efeito antes de salvar.** Com a folha atual carregada
  (`funcionarios()` + `custoDaFolha`), exiba o custo com os percentuais digitados
  ao lado do custo de hoje. 🔴 Quatro campos de porcentagem sem consequência
  visível é onde alguém digita 20 achando que é 0,20.
- **Explicar que o regime manda.** No Simples Nacional não há INSS patronal nem
  terceiros; no Lucro Real/Presumido há. O regime da Toledo é `PEND-002` e **não
  está confirmado**. A tela deve dizer isso e NÃO oferecer botão de "preencher
  com o padrão do Lucro Real" — seria o sistema escolhendo o regime tributário do
  cliente.
- **Zero continua sendo válido e visível.** `custoMensal` já devolve
  `encargosNaoConfigurados` quando a soma é zero; a tela mostra esse estado como
  "não configurado", não como "0% de encargo".
- Validação: cada percentual entre 0 e 100. Negativo é erro.

---

## Task 2 — Ocorrências (férias, atestado, licença)

A mais importante das três: sem ela, quem tirou férias aparece com o mês
inteiro de falta no espelho.

**Arquivos novos:** `src/domain/rh/ocorrencias.ts` + `.test.ts`,
`src/app/painel/rh/ocorrencias/page.tsx`, `.../ocorrencias/form.tsx`,
`.../ocorrencias/actions.ts`. Entrada no menu.

### O domínio (puro, testado)

```ts
export interface PayloadOcorrencia {
  funcionarioId: string
  tipo: TipoOcorrencia        // importe de @/domain/rh/espelho-ponto
  inicio: string              // "AAAA-MM-DD"
  fim: string
  justificada: boolean
  observacao?: string | null
}

export type ResultadoValidacaoOcorrencia =
  | { ok: true; dados: PayloadOcorrencia; dias: number }
  | { ok: false; erros: string[] }

export function validarOcorrencia(
  p: PayloadOcorrencia,
  contexto: {
    admissao: string
    demissao: string | null
    /** As ocorrências que já existem para esta pessoa, para detectar choque. */
    existentes: { id: string; tipo: TipoOcorrencia; inicio: string; fim: string }[]
    /** Ao editar, o id da própria — para ela não colidir consigo mesma. */
    ignorarId?: string
  },
): ResultadoValidacaoOcorrencia

/** Dias corridos do período, contando as duas pontas. */
export function diasDoPeriodo(inicio: string, fim: string): number
```

### Regras (cada uma com teste que morde)

- **`fim` antes de `inicio` é erro.** Data inválida também (`2026-02-31` — cuidado:
  o `Date` do JS rola para março em vez de recusar; compare de volta com
  `toISOString().slice(0,10)`).
- **Período fora do vínculo é erro** — antes da admissão ou depois da demissão.
  🔴 Férias lançadas antes da admissão isentariam dias em que a pessoa nem
  existia na empresa, e o espelho pararia de contar falta sem motivo.
- **Sobreposição com ocorrência existente é erro**, dizendo qual e de quando.
  🔴 Duas ocorrências no mesmo dia fazem `ocorrenciaDoDia` devolver a primeira que
  encontrar — férias e atestado no mesmo dia dariam resultado dependente da ordem
  do banco.
- **`FERIAS` acima de 30 dias corridos é erro** (art. 130 da CLT).
- `justificada` só é editável em `FALTA` e `ATESTADO`; nos demais o conceito não
  se aplica — grave `true` e explique no comentário.

### A tela

Lista por funcionário, com filtro de pessoa e período. Mostra tipo, datas,
quantos dias e observação. Criar, editar e **apagar** (aqui apagar é legítimo:
uma ocorrência lançada errada não tem histórico a preservar, e mantê-la
desativada esconderia falta de verdade — diga isso em comentário).

**Ao lançar FERIAS, mostre a situação de férias da pessoa** (`situacaoFerias` já
existe): quantos dias ela tem direito e se o período concessivo está vencendo.

---

## Task 3 — Benefícios

**Arquivos novos:** `src/app/painel/rh/beneficios/page.tsx`,
`.../beneficios/form.tsx`, `.../beneficios/actions.ts`, e o bloco de vínculo
dentro de `src/app/painel/rh/funcionarios/[id]/page.tsx`. Entrada no menu.

Duas coisas, na mesma tarefa:

**O catálogo** (`toledo_rh_beneficios`): nome, tipo (`VT`, `VR`, `VA`, `SAUDE`,
`ODONTO`, `SEGURO`, `CESTA`, `OUTRO`), custo da empresa, desconto do
funcionário, ativo. Desativar em vez de apagar — benefício apagado sumiria do
custo histórico.

**O vínculo** (`toledo_rh_funcionario_beneficios`): na tela do funcionário,
marcar quais benefícios ele tem, com `desde`/`ate` e a possibilidade de
sobrescrever valor (`custo_empresa`/`desconto_funcionario` próprios).

🔴 **O valor da pessoa vence o do catálogo.** `beneficiosPorFuncionario()` já faz
isso (`proprio ?? doCatalogo`), e a tela precisa deixar claro quando o valor está
sobrescrito — senão alguém muda o catálogo e não entende por que o custo de uma
pessoa não mudou.

🔴 **Benefício encerrado (`ate` no passado) não entra no custo de hoje** —
`beneficiosPorFuncionario()` já filtra. A tela deve mostrar os encerrados de
forma distinta, não escondê-los: sumir sem explicação é como alguém conclui que
o sistema perdeu o dado.
