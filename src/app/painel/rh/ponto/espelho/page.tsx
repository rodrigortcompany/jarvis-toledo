// ESPELHO DE PONTO — uma pessoa, um mês, dia a dia.
//
// Rodrigo, 07/09/2026: a importação sobe o arquivo; esta tela é quem MOSTRA o
// resultado — o que a pessoa bateu, o que a jornada dela previa, e o que
// sobrou (extra, atraso, noturno) depois de aplicada a tolerância legal.
//
// 🔴 QUEM JULGA É `apurarDia` (jornada.ts). Esta página só busca marcação e
// jornada no banco, monta o que aquela função pede (ver `espelho-ponto.ts`) e
// desenha o resultado — nenhuma conta de tolerância, extra ou atraso é feita
// aqui de novo.

import Link from 'next/link'
import { Badge, Card, Kpi, PageHeader, Vazio, cls } from '@/components/ui'
import { db } from '@/lib/data'
import { funcionarios, guardaRh, jornadas, type FuncionarioRow } from '@/app/painel/rh/shared'
import { apurarDia, type DiaApurado } from '@/domain/rh/jornada'
import {
  diasDoMes,
  formatarMarcacoes,
  horas,
  previstasParaApurar,
  previstoDoDia,
  suspeitaTurnoVirado,
} from '@/domain/rh/espelho-ponto'
import { diaSP } from '@/app/painel/estoque/apoio'

export const dynamic = 'force-dynamic'

const DIA_SEMANA_ABREV = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const MES_NOME = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

function rotuloMes(mes: string): string {
  const [ano, mesNum] = mes.split('-')
  return `${MES_NOME[Number(mesNum) - 1]}/${ano}`
}

function dataBR(iso: string): string {
  return iso.split('-').reverse().join('/')
}

/** "AAAA-MM" ± 1 mês, sem depender de `Date` local (o mesmo cuidado de `diasDoMes`). */
function mesVizinho(mes: string, delta: 1 | -1): string {
  const [ano, mesNum] = mes.split('-').map(Number)
  const idx = ano * 12 + (mesNum - 1) + delta
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`
}

/** Exportado (além do default da rota) para a bancada de pixel montar `LinhaDia`/`SeletorFuncionario` com dados sintéticos. */
export interface LinhaEspelho {
  data: string
  diaSemana: number
  marcacoes: number[]
  apurado: DiaApurado
  /**
   * `DiaApurado` não devolve o previsto de volta (só a diferença já aplicada
   * a tolerância, em extra/atraso) — por isso ele viaja aqui, calculado à
   * parte pelo mesmo `previstoDoDia` que alimentou `apurarDia` com a MESMA
   * jornada. Tentar reconstruir a partir de `trabalhado - extra + atraso`
   * daria o previsto ERRADO em todo dia dentro da tolerância: extra e atraso
   * saem zerados mesmo havendo alguns minutos de diferença, e a conta voltaria
   * "previsto = trabalhado" — sem diferença nenhuma, quando pode ter havido
   * até 10 minutos de folga legal.
   */
  previstoMin: number
  /** A jornada do funcionário não previa NADA para este dia da semana (jornada existe, mas sem horário nele). */
  folga: boolean
  suspeitaTurnoVirado: boolean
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
  const mes = sp.m && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : diaSP().slice(0, 7)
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

  const dias = diasDoMes(mes)
  const primeiroDia = dias[0].data
  const ultimoDia = dias[dias.length - 1].data

  const { data } = await db()
    .from('toledo_rh_marcacoes')
    .select('dia, minuto')
    .eq('funcionario_id', funcionarioId)
    .gte('dia', primeiroDia)
    .lte('dia', ultimoDia)
    .order('dia')
    .order('minuto')

  const marcacoesPorDia = new Map<string, number[]>()
  for (const r of (data ?? []) as unknown as { dia: string; minuto: number }[]) {
    const arr = marcacoesPorDia.get(r.dia) ?? []
    arr.push(Number(r.minuto))
    marcacoesPorDia.set(r.dia, arr)
  }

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
      previstoMin: previsto.previstoMin,
      folga: previsto.previstoMin === 0 && previsto.previstas === null,
      suspeitaTurnoVirado: suspeitaTurnoVirado(apurado, marcacoes),
    }
  })

  // 🔴 SEM JORNADA CADASTRADA, `previstoMin` sai zero em TODO dia — o mesmo
  // valor de uma folga de verdade. A tela não pode deixar isso passar batido:
  // o aviso é global (uma vez, no topo) porque o problema é do funcionário
  // inteiro, não de um dia específico.
  const semJornada = funcionario.jornadaId == null || jornada == null

  const somas = linhas.reduce(
    (acc, l) => ({
      trabalhado: acc.trabalhado + l.apurado.trabalhadoMin,
      extra: acc.extra + l.apurado.extraMin,
      atraso: acc.atraso + l.apurado.atrasoMin,
      noturno: acc.noturno + l.apurado.noturnoMin,
      faltas: acc.faltas + (l.apurado.falta ? 1 : 0),
      pendentes: acc.pendentes + (l.apurado.pendente ? 1 : 0),
    }),
    { trabalhado: 0, extra: 0, atraso: 0, noturno: 0, faltas: 0, pendentes: 0 },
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
        <Kpi titulo="Trabalhado no mês" valor={horas(somas.trabalhado)} />
        <Kpi titulo="Extra" valor={semJornada ? '—' : horas(somas.extra)} v={!semJornada && somas.extra > 0 ? 'amarelo' : 'cinza'} />
        <Kpi titulo="Atraso" valor={semJornada ? '—' : horas(somas.atraso)} v={!semJornada && somas.atraso > 0 ? 'amarelo' : 'cinza'} />
        <Kpi titulo="Noturno" valor={horas(somas.noturno)} />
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

export function LinhaDia({ l, semJornada }: { l: LinhaEspelho; semJornada: boolean }) {
  const a = l.apurado
  // Cor de atenção nas 3 condições que o brief exige destacar — falta e
  // pendência competem por atenção diferente (falta é definitivo, pendência
  // é "alguém esqueceu de bater"), o resto (intervalo irregular) empata com
  // pendência porque os dois pedem a mesma ação: alguém olhar o dia.
  const bgAtencao = a.falta ? 'bg-red-50/60' : a.pendente || a.intervaloIrregular ? 'bg-amber-50/60' : undefined

  // Só faz sentido qualificar "dentro/fora da tolerância" quando houve
  // marcação de verdade para julgar — falta e pendência já têm seu próprio
  // badge, e folga sem marcação nenhuma não tem tolerância nenhuma para medir.
  const houveApuracaoNormal = l.marcacoes.length > 0 && !a.falta && !a.pendente

  // 🔴 "SÓ TETO DIÁRIO CONFERIDO" SÓ VALE QUANDO O DIA PASSOU. O teto diário
  // (10 min) é verificado SEMPRE, com ou sem os horários contratuais — só o
  // teto POR MARCAÇÃO (5 min) depende deles. Se `dentroDaTolerancia` já é
  // `false`, o dia furou pelo menos o teto diário, que É verificado — dizer
  // "só teto diário conferido" aí rebaixaria uma violação confirmada para um
  // "talvez", quando na verdade já se sabe que está fora.
  const verificacaoParcial = a.dentroDaTolerancia && !a.porMarcacaoVerificado

  return (
    <tr className={cls('border-b border-gray-100 last:border-0 align-top', bgAtencao)}>
      <Td>
        <span className="font-semibold text-grafite">{dataBR(l.data)}</span>
        <span className="ml-1.5 text-[11px] uppercase text-gray-400">{DIA_SEMANA_ABREV[l.diaSemana]}</span>
      </Td>
      <Td className="tabular-nums text-grafite/80">{formatarMarcacoes(l.marcacoes)}</Td>
      <Td className="text-right tabular-nums">
        {semJornada ? (
          <span className="text-amber-700">sem jornada</span>
        ) : l.folga ? (
          <span className="text-gray-400">folga</span>
        ) : (
          horas(l.previstoMin)
        )}
      </Td>
      <Td className="text-right tabular-nums font-semibold text-grafite">{horas(a.trabalhadoMin)}</Td>
      <Td className="text-right tabular-nums text-grafite/80">{a.intervaloMin > 0 ? horas(a.intervaloMin) : '—'}</Td>
      {/* 🔴 SEM JORNADA, "extra" seria o trabalhado inteiro contra um previsto
          zerado que não existe de verdade — não é hora extra, é ausência de
          dado. Por isso não mostra número nenhum aqui, só nos dias com jornada. */}
      <Td className="text-right tabular-nums text-grafite/80">
        {semJornada ? '—' : a.extraMin > 0 ? horas(a.extraMin) : '—'}
      </Td>
      <Td className="text-right tabular-nums text-grafite/80">
        {semJornada ? '—' : a.atrasoMin > 0 ? horas(a.atrasoMin) : '—'}
      </Td>
      <Td className="text-right tabular-nums text-grafite/80">{a.noturnoMin > 0 ? horas(a.noturnoMin) : '—'}</Td>
      <Td>
        <div className="flex flex-wrap gap-1">
          {a.falta && <Badge v="vermelho">falta</Badge>}
          {a.pendente && <Badge v="amarelo">pendente</Badge>}
          {a.intervaloIrregular && <Badge v="amarelo">intervalo irregular</Badge>}
          {houveApuracaoNormal && !semJornada && (
            !a.dentroDaTolerancia ? (
              <Badge v="amarelo">fora da tolerância</Badge>
            ) : verificacaoParcial ? (
              <Badge v="cinza">só teto diário conferido</Badge>
            ) : (
              <Badge v="verde">dentro da tolerância</Badge>
            )
          )}
        </div>
        {/* 🔴 SEM ISSO, "só teto diário conferido" é jargão sem explicação —
            metade da lei do art. 58 §1º (5 min POR MARCAÇÃO) não foi checada
            porque a jornada deste dia não tem os 4 horários contratuais
            cadastrados (turno corrido ou cadastro incompleto). Só aparece
            quando o dia PASSOU no que deu para checar — se já furou o teto
            diário, `verificacaoParcial` é falso e a mensagem certa é o badge
            "fora da tolerância" acima, sem hedge nenhum. */}
        {houveApuracaoNormal && !semJornada && verificacaoParcial && (
          <p className="mt-1 text-[11px] leading-snug text-gray-400">
            Sem os 4 horários contratuais do dia, só o teto de 10 min no dia foi conferido — o de 5 min por marcação
            (art. 58 §1º) não deu para checar.
          </p>
        )}
        {a.pendente && (
          <p className="mt-1 text-[11px] leading-snug text-gray-500">
            {a.motivoPendencia}
            {l.suspeitaTurnoVirado && (
              <>
                {' '}
                <strong className="text-amber-700">Marcação em horário noturno</strong> — pode ser turno que virou o
                dia (entrada da véspera ou saída do dia seguinte). O sistema não junta os dois automaticamente;
                confira e corrija a marcação que falta.
              </>
            )}
          </p>
        )}
      </Td>
    </tr>
  )
}

export function SeletorFuncionario({ pessoal, mes }: { pessoal: FuncionarioRow[]; mes: string }) {
  return (
    <div className="p-4 sm:p-6">
      <PageHeader
        titulo="Espelho de ponto"
        sub="Escolha um funcionário para ver as marcações do mês, dia a dia."
      />

      <form className="mb-5 flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-gray-500">Mês</span>
          <input type="month" name="m" defaultValue={mes} className="rounded-lg border border-gray-300 px-3 py-2 text-sm" />
        </label>
        <button className="rounded-lg bg-verde px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-verde-escuro">
          Ver {rotuloMes(mes)}
        </button>
      </form>

      <Card className="p-0">
        {pessoal.length === 0 ? (
          <div className="p-6">
            <Vazio msg="Nenhum funcionário cadastrado ainda." />
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {pessoal.map((f) => (
              <li key={f.id}>
                <Link
                  href={`/painel/rh/ponto/espelho?f=${f.id}&m=${mes}`}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-sm transition hover:bg-gray-50"
                >
                  <span>
                    <span className="font-semibold text-verde-escuro">{f.nome}</span>
                    {f.cargo && <span className="ml-2 text-[11px] text-gray-400">{f.cargo}</span>}
                  </span>
                  <span className="text-grafite/80">
                    {f.jornadaNome ?? <span className="text-amber-700">sem jornada</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

export function Th({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <th className={`px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-gray-500 ${className}`}>
      {children}
    </th>
  )
}
export function Td({ children, className = '' }: { children?: React.ReactNode; className?: string }) {
  return <td className={`px-3 py-2.5 align-top ${className}`}>{children}</td>
}
