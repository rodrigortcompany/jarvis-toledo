// COMPONENTES AUXILIARES DO ESPELHO DE PONTO — extraídos de `page.tsx`.
//
// 🔴 ACHADO DA REVISÃO (08/09/2026): um `page.tsx` do App Router só pode
// exportar `default`, `metadata`, `generateMetadata`, `dynamic` e os outros
// campos de rota — `LinhaDia`, `SeletorFuncionario`, `Th` e `Td` viviam
// exportados ali "de carona" e o `next build` rejeitava o arquivo inteiro com
// "X is not a valid Page export field". `npx tsc --noEmit` NÃO pega isso: a
// checagem é do plugin de tipos do Next, só aparece no build completo.
//
// `LinhaDia` e `SeletorFuncionario` continuam exportados — agora por aqui,
// não mais pela rota — pelo MESMO motivo de antes: a bancada de pixel monta
// as duas com dados sintéticos, sem precisar da rota inteira (banco, guarda
// de RH etc. — isso continua só em `page.tsx`).

import Link from 'next/link'
import { Badge, Card, PageHeader, Vazio, cls } from '@/components/ui'
import type { FuncionarioRow } from '@/app/painel/rh/shared'
import type { DiaApurado } from '@/domain/rh/jornada'
import {
  contaComoFalta,
  formatarMarcacoes,
  horas,
  situacaoTolerancia,
  type OcorrenciaPeriodo,
  type PrevistoDoDia,
  type TipoOcorrencia,
} from '@/domain/rh/espelho-ponto'

const DIA_SEMANA_ABREV = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const MES_NOME = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

/** Rótulo em português de cada tipo de `toledo_rh_ocorrencias` (migration 071) — nunca a sigla crua na tela. */
const ROTULO_OCORRENCIA: Record<TipoOcorrencia, string> = {
  FALTA: 'falta',
  ATESTADO: 'atestado',
  FERIAS: 'férias',
  LICENCA: 'licença',
  SUSPENSAO: 'suspensão',
  FOLGA: 'folga registrada',
  AFASTAMENTO: 'afastamento',
}

/** "AAAA-MM" → "setembro/2026" — usado pela página (navegação de mês) e pelo seletor abaixo. */
export function rotuloMes(mes: string): string {
  const [ano, mesNum] = mes.split('-')
  return `${MES_NOME[Number(mesNum) - 1]}/${ano}`
}

function dataBR(iso: string): string {
  return iso.split('-').reverse().join('/')
}

/** Exportado para a bancada de pixel montar `LinhaDia`/`SeletorFuncionario` com dados sintéticos. */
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
  /** Ocorrência do RH (férias, atestado, ...) que cobre este dia — `null` quando nenhuma bate (`ocorrenciaDoDia`). */
  ocorrencia: OcorrenciaPeriodo | null
  /** Dia antes da admissão ou depois do desligamento — não é falta, é a pessoa não estar na empresa (`foraDoVinculo`). */
  foraDoVinculo: boolean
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

  // 🔴 `a.falta` CRU NÃO BASTA — achado da revisão final (08/09/2026):
  // `apurarDia` só sabe "zero marcação, previsto > 0"; não sabe que o dia é
  // antes da admissão, depois do desligamento, ou coberto por uma ocorrência
  // do RH (férias, atestado…). `contaComoFalta` é a MESMA função que decide o
  // KPI do rodapé (`resumoMensal`, na página) — se a linha usasse outro
  // critério, o número do rodapé e o badge de cada linha poderiam discordar.
  const falta = contaComoFalta(a.falta, { foraDoVinculo: l.foraDoVinculo, ocorrencia: l.ocorrencia })

  // Cor de atenção nas condições que o brief exige destacar — falta e
  // pendência competem por atenção diferente (falta é definitivo, pendência
  // é "alguém esqueceu de bater"); intervalo irregular e cadastro incompleto
  // empatam com pendência porque as três pedem a mesma ação: alguém olhar o
  // dia (a última é o cadastro da JORNADA, não o ponto batido, mas quem
  // resolve é a mesma pessoa).
  const bgAtencao = falta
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
          {/* Ocorrência (se houver) SUBSTITUI o badge genérico "falta" — não
              soma a ele. `contaComoFalta` já deixa `falta` verdadeiro quando a
              ocorrência é do tipo FALTA (é o próprio RH confirmando a falta);
              mostrar os dois badges juntos duplicaria a mesma informação. */}
          {l.ocorrencia ? (
            <Badge v={l.ocorrencia.tipo === 'FALTA' ? 'vermelho' : 'cinza'}>{ROTULO_OCORRENCIA[l.ocorrencia.tipo]}</Badge>
          ) : l.foraDoVinculo ? (
            <Badge v="cinza">fora do vínculo</Badge>
          ) : (
            falta && <Badge v="vermelho">falta</Badge>
          )}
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
        {/* 🔴 A CAUSA NÃO É SÓ "CADASTRO SEM OS 4 HORÁRIOS" — achado da revisão
            final (08/09/2026). `previstasParaApurar` só entrega `previstas` a
            `apurarDia` quando `previstas.length === totalMarcacoes`
            (espelho-ponto.ts): mesmo com a jornada 100% cadastrada, quem bate
            só 2 vezes no dia (esqueceu o intervalo) cai em PARCIAL — a
            mensagem antiga mandava mexer no cadastro da jornada, que estava
            certo, escondendo que o problema era a PRÓPRIA marcação do dia.
            Turno corrido (sem os 2 horários de almoço) é a OUTRA causa, e essa
            sim é sobre cadastro — por isso o texto cobre as duas, sem apontar
            uma como se fosse a única. Só aparece quando o dia PASSOU no que
            deu para checar — se já furou o teto diário, `situacao` é `FORA` e
            a mensagem certa é o badge "fora da tolerância" acima, sem hedge. */}
        {situacao === 'PARCIAL' && (
          <p className="mt-1 text-[11px] leading-snug text-gray-400">
            Só o teto de 10 min no dia foi conferido — o de 5 min por marcação (art. 58 §1º) só dá para checar com os
            4 horários contratuais cadastrados E o mesmo número de batidas do dia; turno corrido, ou uma batida a
            mais ou a menos, deixam esse teto sem verificação.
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
