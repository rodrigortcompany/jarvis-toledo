// ESPELHO DE PONTO — uma pessoa, um mês, dia a dia.
//
// Rodrigo, 07/09/2026: a importação sobe o arquivo; esta tela é quem MOSTRA o
// resultado — o que a pessoa bateu, o que a jornada dela previa, e o que
// sobrou (extra, atraso, noturno) depois de aplicada a tolerância legal.
//
// 🔴 QUEM JULGA É `apurarDia` (jornada.ts). Esta página só busca marcação e
// jornada no banco, monta o que aquela função pede (ver `espelho-ponto.ts`) e
// desenha o resultado — nenhuma conta de tolerância, extra ou atraso é feita
// aqui de novo. A decisão de "o que essa linha SABE" (badge de tolerância, e
// se o rodapé pode contar o extra/atraso do dia) também mora em
// `espelho-ponto.ts` (`situacaoTolerancia`, `resumoMensal`), pelo mesmo motivo
// do achado da revisão de 07/09: essa lógica decide o que a tela AFIRMA, e sem
// teste versionado ela quebra em silêncio na próxima mudança.
//
// 🔴 `LinhaDia`, `SeletorFuncionario`, `Th`, `Td` e o tipo `LinhaEspelho` moraram
// aqui até 08/09/2026 — um `page.tsx` do App Router só pode exportar
// `default`/`metadata`/`generateMetadata`/`dynamic` e os demais campos de
// rota, e aqueles quatro exports "de carona" derrubavam o `next build`
// inteiro (`npx tsc --noEmit` não pega isso). Ver `./componentes.tsx`.

import Link from 'next/link'
import { Card, Kpi, PageHeader } from '@/components/ui'
import { db } from '@/lib/data'
import { funcionarios, guardaRh, jornadas } from '@/app/painel/rh/shared'
import { apurarDia } from '@/domain/rh/jornada'
import {
  contaComoFalta,
  diasAteHoje,
  foraDoVinculo,
  horas,
  ocorrenciaDoDia,
  previstasParaApurar,
  previstoDoDia,
  resumoMensal,
  suspeitaTurnoVirado,
  type OcorrenciaPeriodo,
  type TipoOcorrencia,
} from '@/domain/rh/espelho-ponto'
import { diaSP } from '@/app/painel/estoque/apoio'
import { LinhaDia, rotuloMes, SeletorFuncionario, Th, type LinhaEspelho } from '@/app/painel/rh/ponto/espelho/componentes'

export const dynamic = 'force-dynamic'

// 🔴 VALIDA O MÊS DE VERDADE, NÃO SÓ O FORMATO. `\d{2}` sozinho aceita "13",
// "00", "99" — um `mes=2026-13` passaria no regex antigo e viraria uma data
// ISO que não existe em lugar nenhum do sistema. `(0[1-9]|1[0-2])` restringe
// ao 01–12 real; qualquer coisa fora disso cai no mês corrente, como já
// acontece com formato inválido.
const MES_VALIDO = /^\d{4}-(0[1-9]|1[0-2])$/

/** "AAAA-MM" ± 1 mês, sem depender de `Date` local (o mesmo cuidado de `diasDoMes`). */
function mesVizinho(mes: string, delta: 1 | -1): string {
  const [ano, mesNum] = mes.split('-').map(Number)
  const idx = ano * 12 + (mesNum - 1) + delta
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`
}

export default async function EspelhoPontoPage({
  searchParams,
}: {
  searchParams: Promise<{ f?: string; m?: string }>
}) {
  // Mesma guarda das outras telas de RH — ver a nota em `shared.ts`: RH mostra
  // dado sensível (aqui, a jornada real de cada funcionário) e não pode
  // depender só de a rota estar fora do menu para se proteger.
  await guardaRh()

  const sp = await searchParams
  const mes = sp.m && MES_VALIDO.test(sp.m) ? sp.m : diaSP().slice(0, 7)
  const funcionarioId = sp.f ?? null

  const pessoal = await funcionarios()

  if (!funcionarioId) {
    return <SeletorFuncionario pessoal={pessoal} mes={mes} />
  }

  const funcionario = pessoal.find((f) => f.id === funcionarioId)
  if (!funcionario) {
    return (
      <div className="p-4 sm:p-6">
        <PageHeader titulo="Espelho de ponto" sub="Funcionário não encontrado (ou inativo)." />
        <Card className="border-l-4 border-l-perigo p-4">
          <p className="text-sm text-perigo">
            Este funcionário não existe ou não está mais ativo.{' '}
            <Link href={`/painel/rh/ponto/espelho?m=${mes}`} className="font-semibold underline">
              Escolher outro
            </Link>
            .
          </p>
        </Card>
      </div>
    )
  }

  const jornada = funcionario.jornadaId ? (await jornadas()).find((j) => j.id === funcionario.jornadaId) ?? null : null

  const hoje = diaSP()
  const dias = diasAteHoje(mes, hoje)

  // Mês que ainda não começou (ex.: clicou "próximo mês" repetidas vezes) —
  // `diasAteHoje` devolve lista vazia, e `dias[0]` abaixo quebraria. Isto só
  // existe PORQUE agora cortamos o futuro (achado da revisão final); antes,
  // `diasDoMes` sempre devolvia o mês inteiro e este caso não existia.
  if (dias.length === 0) {
    return (
      <div className="p-4 sm:p-6">
        <PageHeader titulo={`Espelho de ponto — ${funcionario.nome}`} sub={`${rotuloMes(mes)} ainda não começou.`} />
        <Card className="border-l-4 border-l-amber-500 p-4">
          <p className="text-sm text-grafite/80">
            Não há nada para mostrar num mês no futuro.{' '}
            <Link
              href={`/painel/rh/ponto/espelho?f=${funcionarioId}&m=${hoje.slice(0, 7)}`}
              className="font-semibold underline"
            >
              Ver o mês atual
            </Link>
            .
          </p>
        </Card>
      </div>
    )
  }

  const primeiroDia = dias[0].data
  const ultimoDia = dias[dias.length - 1].data

  const [{ data, error: erroMarcacoes }, { data: ocorrenciasData, error: erroOcorrencias }] = await Promise.all([
    db()
      .from('toledo_rh_marcacoes')
      .select('dia, minuto')
      .eq('funcionario_id', funcionarioId)
      .gte('dia', primeiroDia)
      .lte('dia', ultimoDia)
      .order('dia')
      .order('minuto'),
    // Período OBRIGATORIAMENTE por sobreposição (`inicio <= ultimoDia AND fim
    // >= primeiroDia`), nunca por igualdade — férias de 20 dias que começam
    // no mês anterior e terminam neste ainda cobre os dias deste mês, mesmo
    // com `inicio` fora da janela.
    db()
      .from('toledo_rh_ocorrencias')
      .select('tipo, inicio, fim')
      .eq('funcionario_id', funcionarioId)
      .lte('inicio', ultimoDia)
      .gte('fim', primeiroDia),
  ])

  // 🔴 ACHADO DA REVISÃO FINAL: `error` era descartado aqui — `data` vira
  // `null` em QUALQUER falha (migration não aplicada, PostgREST fora do ar),
  // `?? []` transforma isso em "nenhuma marcação", e cada dia do mês vira
  // falta com toda a confiança visual de um dado real. A tela para e AVISA em
  // vez de desenhar um mês inteiro de faltas que pode não existir.
  if (erroMarcacoes || erroOcorrencias) {
    return (
      <div className="p-4 sm:p-6">
        <PageHeader titulo={`Espelho de ponto — ${funcionario.nome}`} sub={rotuloMes(mes)} />
        <Card className="border-l-4 border-l-perigo p-4">
          <p className="text-sm font-semibold text-perigo">Não consegui carregar os dados deste mês.</p>
          <p className="mt-1 text-sm leading-snug text-grafite/80">
            {(erroMarcacoes ?? erroOcorrencias)?.message} — nenhum número desta tela é confiável enquanto isto não for
            corrigido. Tente de novo; se persistir, avise o suporte.
          </p>
        </Card>
      </div>
    )
  }

  const marcacoesPorDia = new Map<string, number[]>()
  for (const r of (data ?? []) as unknown as { dia: string; minuto: number }[]) {
    const arr = marcacoesPorDia.get(r.dia) ?? []
    arr.push(Number(r.minuto))
    marcacoesPorDia.set(r.dia, arr)
  }

  const ocorrencias: OcorrenciaPeriodo[] = (
    (ocorrenciasData ?? []) as unknown as { tipo: TipoOcorrencia; inicio: string; fim: string }[]
  ).map((o) => ({ tipo: o.tipo, inicio: o.inicio, fim: o.fim }))

  const linhas: LinhaEspelho[] = dias.map(({ data: diaISO, diaSemana }) => {
    const marcacoes = marcacoesPorDia.get(diaISO) ?? []
    const horario = jornada?.horarios[String(diaSemana)]
    const previsto = previstoDoDia(horario)
    const apurado = apurarDia({
      marcacoes,
      previstoMin: previsto.previstoMin,
      intervaloPrevistoMin: previsto.intervaloPrevistoMin,
      previstas: previstasParaApurar(previsto, marcacoes.length),
    })
    return {
      data: diaISO,
      diaSemana,
      marcacoes,
      apurado,
      previsto,
      suspeitaTurnoVirado: suspeitaTurnoVirado(apurado, marcacoes),
      ocorrencia: ocorrenciaDoDia(diaISO, ocorrencias),
      foraDoVinculo: foraDoVinculo(diaISO, funcionario.admissao, funcionario.demissao),
    }
  })

  // 🔴 SEM JORNADA CADASTRADA, `previstoDoDia` devolve FOLGA em TODO dia —
  // tecnicamente correto (é o que `jornada?.horarios[...]` sempre resolve
  // quando `jornada` é `null`), mas enganoso se a tela chamar isso de "folga"
  // sem dizer que é o funcionário inteiro que não tem jornada, não um dia de
  // descanso de verdade. O aviso é global (uma vez, no topo) porque o
  // problema é do funcionário inteiro.
  const semJornada = funcionario.jornadaId == null || jornada == null

  // Extra/Atraso só entram na soma do rodapé quando a LINHA também os mostra
  // — ver a nota grande em `resumoMensal`. `INCOMPLETO` é jornada mal
  // cadastrada NAQUELE dia (achado da revisão); `semJornada` é o funcionário
  // inteiro sem jornada.
  const somas = resumoMensal(
    linhas.map((l) => ({
      apurado: l.apurado,
      contaExtraAtraso: !semJornada && l.previsto.status !== 'INCOMPLETO',
      contaFalta: contaComoFalta(l.apurado.falta, { foraDoVinculo: l.foraDoVinculo, ocorrencia: l.ocorrencia }),
    })),
  )

  return (
    <div className="p-4 sm:p-6">
      <PageHeader
        titulo={`Espelho de ponto — ${funcionario.nome}`}
        sub={`${rotuloMes(mes)}. Controle gerencial de jornada — não é REP-P nem folha de pagamento.`}
        acoes={
          <Link
            href={`/painel/rh/ponto/espelho?m=${mes}`}
            className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-grafite transition hover:bg-gray-50"
          >
            Trocar funcionário
          </Link>
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Link
          href={`/painel/rh/ponto/espelho?f=${funcionarioId}&m=${mesVizinho(mes, -1)}`}
          className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-grafite transition hover:bg-gray-50"
        >
          ← {rotuloMes(mesVizinho(mes, -1))}
        </Link>
        <Link
          href={`/painel/rh/ponto/espelho?f=${funcionarioId}&m=${mesVizinho(mes, 1)}`}
          className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-grafite transition hover:bg-gray-50"
        >
          {rotuloMes(mesVizinho(mes, 1))} →
        </Link>
      </div>

      {semJornada && (
        <Card className="mb-5 border-l-4 border-l-amber-500 p-4">
          <p className="text-sm font-semibold text-amber-900">
            {funcionario.nome} não tem jornada cadastrada
          </p>
          <p className="mt-1 text-sm leading-snug text-grafite/80">
            Sem jornada, o sistema não sabe o que era esperado em nenhum dia — abaixo, <strong>Extra</strong> e{' '}
            <strong>Atraso</strong> aparecem como <strong>não avaliável</strong> em vez de um número, porque qualquer
            valor seria calculado contra um previsto que não existe. O que foi de fato batido (marcações, trabalhado,
            intervalo, noturno) continua correto: vem só das marcações, não da jornada.
          </p>
        </Card>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi titulo="Trabalhado no mês" valor={horas(somas.trabalhadoMin)} />
        <Kpi titulo="Extra" valor={semJornada ? '—' : horas(somas.extraMin)} v={!semJornada && somas.extraMin > 0 ? 'amarelo' : 'cinza'} />
        <Kpi titulo="Atraso" valor={semJornada ? '—' : horas(somas.atrasoMin)} v={!semJornada && somas.atrasoMin > 0 ? 'amarelo' : 'cinza'} />
        <Kpi titulo="Noturno" valor={horas(somas.noturnoMin)} />
        <Kpi titulo="Faltas" valor={String(somas.faltas)} v={somas.faltas > 0 ? 'vermelho' : 'verde'} />
        <Kpi titulo="Dias pendentes" valor={String(somas.pendentes)} v={somas.pendentes > 0 ? 'amarelo' : 'verde'} />
      </div>

      <Card className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead>
              <tr className="border-b border-gray-200 text-left">
                <Th>Dia</Th>
                <Th>Marcações</Th>
                <Th className="text-right">Previsto</Th>
                <Th className="text-right">Trabalhado</Th>
                <Th className="text-right">Intervalo</Th>
                <Th className="text-right">Extra</Th>
                <Th className="text-right">Atraso</Th>
                <Th className="text-right">Noturno</Th>
                <Th>Situação</Th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <LinhaDia key={l.data} l={l} semJornada={semJornada} />
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <p className="mt-4 text-[11px] leading-snug text-gray-400">
        Controle gerencial de jornada (art. 74 da CLT). <strong>Não é REP-P</strong> — a Portaria 671/2021 exige
        registro no INPI, que este sistema não tem. Antes de usar como base de pagamento, valide com o contador.
      </p>
    </div>
  )
}
