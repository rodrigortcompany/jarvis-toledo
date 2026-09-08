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
  resumoMensal,
  situacaoTolerancia,
  suspeitaTurnoVirado,
  type PrevistoDoDia,
} from '@/domain/rh/espelho-ponto'
import { diaSP } from '@/app/painel/estoque/apoio'

export const dynamic = 'force-dynamic'

const DIA_SEMANA_ABREV = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const MES_NOME = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

// 🔴 VALIDA O MÊS DE VERDADE, NÃO SÓ O FORMATO. `\d{2}` sozinho aceita "13",
// "00", "99" — um `mes=2026-13` passaria no regex antigo e viraria uma data
// ISO que não existe em lugar nenhum do sistema. `(0[1-9]|1[0-2])` restringe
// ao 01–12 real; qualquer coisa fora disso cai no mês corrente, como já
// acontece com formato inválido.
const MES_VALIDO = /^\d{4}-(0[1-9]|1[0-2])$/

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
   * jornada. Guardar o objeto inteiro (não só `previstoMin`) é o que permite
   * distinguir FOLGA de INCOMPLETO na hora de desenhar a linha — os dois têm
   * `previstoMin: 0`, mas só um deles é "normal" (ver `espelho-ponto.ts`).
   */
  previsto: PrevistoDoDia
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
      previsto,
      suspeitaTurnoVirado: suspeitaTurnoVirado(apurado, marcacoes),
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
    linhas.map((l) => ({ apurado: l.apurado, contaExtraAtraso: !semJornada && l.previsto.status !== 'INCOMPLETO' })),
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

export function LinhaDia({ l, semJornada }: { l: LinhaEspelho; semJornada: boolean }) {
  const a = l.apurado

  // 🔴 `INCOMPLETO` (jornada mal cadastrada NESTE dia) é diferente de
  // `semJornada` (o funcionário inteiro sem jornada), mas os dois têm o
  // MESMO efeito na linha: o previsto é desconhecido, então Extra/Atraso e o
  // badge de tolerância (que comparam contra um previsto de verdade) não
  // podem aparecer — mostrariam um número calculado contra um previsto
  // fabricado (achado da revisão: "folga" + "Extra: 8h00" na mesma linha).
  const previstoConhecido = !semJornada && l.previsto.status !== 'INCOMPLETO'
  const cadastroIncompleto = !semJornada && l.previsto.status === 'INCOMPLETO'

  // Só faz sentido qualificar "dentro/fora da tolerância" quando houve
  // marcação de verdade para julgar — falta e pendência já têm seu próprio
  // badge, e folga sem marcação nenhuma não tem tolerância nenhuma para medir.
  const houveApuracaoNormal = l.marcacoes.length > 0 && !a.falta && !a.pendente
  const situacao = houveApuracaoNormal && previstoConhecido ? situacaoTolerancia(a) : null

  // Cor de atenção nas condições que o brief exige destacar — falta e
  // pendência competem por atenção diferente (falta é definitivo, pendência
  // é "alguém esqueceu de bater"); intervalo irregular e cadastro incompleto
  // empatam com pendência porque as três pedem a mesma ação: alguém olhar o
  // dia (a última é o cadastro da JORNADA, não o ponto batido, mas quem
  // resolve é a mesma pessoa).
  const bgAtencao = a.falta
    ? 'bg-red-50/60'
    : a.pendente || a.intervaloIrregular || (houveApuracaoNormal && cadastroIncompleto)
      ? 'bg-amber-50/60'
      : undefined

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
        ) : l.previsto.status === 'INCOMPLETO' ? (
          <span className="text-amber-700">cadastro incompleto</span>
        ) : l.previsto.status === 'FOLGA' ? (
          <span className="text-gray-400">folga</span>
        ) : (
          horas(l.previsto.previstoMin)
        )}
      </Td>
      <Td className="text-right tabular-nums font-semibold text-grafite">{horas(a.trabalhadoMin)}</Td>
      <Td className="text-right tabular-nums text-grafite/80">{a.intervaloMin > 0 ? horas(a.intervaloMin) : '—'}</Td>
      {/* 🔴 SEM PREVISTO CONHECIDO, "extra"/"atraso" seriam calculados contra
          um previsto zerado que não existe de verdade — não é hora extra, é
          ausência de dado. Por isso "—" tanto sem jornada quanto com a
          jornada incompleta NESTE dia. */}
      <Td className="text-right tabular-nums text-grafite/80">
        {!previstoConhecido ? '—' : a.extraMin > 0 ? horas(a.extraMin) : '—'}
      </Td>
      <Td className="text-right tabular-nums text-grafite/80">
        {!previstoConhecido ? '—' : a.atrasoMin > 0 ? horas(a.atrasoMin) : '—'}
      </Td>
      <Td className="text-right tabular-nums text-grafite/80">{a.noturnoMin > 0 ? horas(a.noturnoMin) : '—'}</Td>
      <Td>
        <div className="flex flex-wrap gap-1">
          {a.falta && <Badge v="vermelho">falta</Badge>}
          {a.pendente && <Badge v="amarelo">pendente</Badge>}
          {a.intervaloIrregular && <Badge v="amarelo">intervalo irregular</Badge>}
          {houveApuracaoNormal && cadastroIncompleto && <Badge v="amarelo">cadastro incompleto</Badge>}
          {situacao === 'FORA' && <Badge v="amarelo">fora da tolerância</Badge>}
          {situacao === 'PARCIAL' && <Badge v="cinza">só teto diário conferido</Badge>}
          {situacao === 'DENTRO' && <Badge v="verde">dentro da tolerância</Badge>}
        </div>
        {houveApuracaoNormal && cadastroIncompleto && (
          <p className="mt-1 text-[11px] leading-snug text-amber-700">
            O horário deste dia da semana está cadastrado pela metade na jornada — faltam campos. O previsto não pôde
            ser calculado, por isso Extra e Atraso não aparecem nesta linha.
          </p>
        )}
        {/* 🔴 SEM ISSO, "só teto diário conferido" é jargão sem explicação —
            metade da lei do art. 58 §1º (5 min POR MARCAÇÃO) não foi checada
            porque a jornada deste dia não tem os 4 horários contratuais
            cadastrados (turno corrido). Só aparece quando o dia PASSOU no que
            deu para checar — se já furou o teto diário, `situacao` é `FORA` e
            a mensagem certa é o badge "fora da tolerância" acima, sem hedge. */}
        {situacao === 'PARCIAL' && (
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
