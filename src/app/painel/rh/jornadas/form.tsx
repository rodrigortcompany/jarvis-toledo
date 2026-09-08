'use client'

// Formulário de jornada (criar/editar): uma linha por dia da semana, os quatro
// campos de hora, e a carga calculada ao lado de cada dia + o total — mesma
// conta que o servidor reconfere (`validarHorarios`). O cálculo aqui é só
// PREVIEW enquanto a pessoa digita; quem decide se pode salvar é sempre o
// servidor (constraint: validação de tela é conveniência).
//
// Espelha equipe/nova/form.tsx: useState + useTransition, chama a action
// diretamente (não FormData) porque o payload tem sete dias × quatro campos —
// nomear 28 campos de FormData seria mais frágil que passar o objeto tipado.

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Btn, Card, Input, Label, Td, Th } from '@/components/ui'
import { DIAS_SEMANA, minutosPrevistos, type HorarioDoFormulario } from '@/domain/rh/horarios-jornada'
import { horas } from '@/domain/rh/espelho-ponto'
import { criarJornada, atualizarJornada } from '@/app/painel/rh/jornadas/actions'

type Horarios = Record<string, HorarioDoFormulario>

function horariosVazios(): Horarios {
  const h: Horarios = {}
  for (const d of DIAS_SEMANA) h[d.indice] = {}
  return h
}

export function FormJornada({ jornada }: { jornada?: { id: string; nome: string; horarios: Horarios } }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [nome, setNome] = useState(jornada?.nome ?? '')
  const [horarios, setHorarios] = useState<Horarios>(() => {
    const h = horariosVazios()
    if (jornada) for (const d of DIAS_SEMANA) h[d.indice] = jornada.horarios[d.indice] ?? {}
    return h
  })

  function mudarCampo(dia: string, campo: keyof HorarioDoFormulario, valor: string) {
    setHorarios((atual) => ({ ...atual, [dia]: { ...atual[dia], [campo]: valor } }))
  }

  const totalMin = DIAS_SEMANA.reduce((soma, d) => soma + minutosPrevistos(horarios[d.indice]), 0)

  function enviar(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    if (!nome.trim()) return setErro('Informe o nome da jornada.')
    start(async () => {
      const payload = { nome: nome.trim(), horarios }
      const r = jornada ? await atualizarJornada(jornada.id, payload) : await criarJornada(payload)
      if (r.ok) {
        const msg = `Jornada "${nome.trim()}" ${jornada ? 'atualizada' : 'criada'}.`
        router.push(`/painel/rh/jornadas?ok=${encodeURIComponent(msg)}`)
      } else {
        setErro(r.erro)
      }
    })
  }

  return (
    <div>
      {erro && <Card className="mb-4 border-l-4 border-l-perigo p-3 text-sm text-perigo">{erro}</Card>}

      <Card className="p-5">
        <form onSubmit={enviar} className="space-y-5">
          <div className="max-w-sm">
            <Label>Nome da jornada</Label>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="ex.: Administrativo 44h" autoFocus />
          </div>

          <div className="overflow-x-auto rounded-xl border border-gray-200/80">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr>
                  <Th>Dia</Th>
                  <Th>Entrada</Th>
                  <Th>Saída almoço</Th>
                  <Th>Volta almoço</Th>
                  <Th>Saída</Th>
                  <Th className="text-right">Carga</Th>
                </tr>
              </thead>
              <tbody>
                {DIAS_SEMANA.map((d) => {
                  const h = horarios[d.indice]
                  const min = minutosPrevistos(h)
                  return (
                    <tr key={d.indice}>
                      <Td className="font-medium text-grafite">{d.nome}</Td>
                      <Td>
                        <Input type="time" value={h.entrada ?? ''} onChange={(e) => mudarCampo(d.indice, 'entrada', e.target.value)} />
                      </Td>
                      <Td>
                        <Input
                          type="time"
                          value={h.saidaAlmoco ?? ''}
                          onChange={(e) => mudarCampo(d.indice, 'saidaAlmoco', e.target.value)}
                        />
                      </Td>
                      <Td>
                        <Input
                          type="time"
                          value={h.voltaAlmoco ?? ''}
                          onChange={(e) => mudarCampo(d.indice, 'voltaAlmoco', e.target.value)}
                        />
                      </Td>
                      <Td>
                        <Input type="time" value={h.saida ?? ''} onChange={(e) => mudarCampo(d.indice, 'saida', e.target.value)} />
                      </Td>
                      <Td className="text-right tabular-nums text-grafite/80">{min > 0 ? horas(min) : '—'}</Td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-gray-200 bg-gray-50/60">
                  <td colSpan={5} className="px-3 py-2.5 text-right text-[11px] font-bold uppercase tracking-wide text-gray-500">
                    Carga semanal
                  </td>
                  <td className="px-3 py-2.5 text-right text-sm font-extrabold tabular-nums text-verde-escuro">{horas(totalMin)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <p className="text-xs leading-snug text-gray-500">
            Deixe os quatro campos de um dia vazios para folga. O almoço é os dois horários (saída e volta) ou nenhum dos
            dois. Turno que vira o dia (ex.: 22:00 → 06:00) ainda não é suportado — cadastre a saída num horário igual ou
            depois da entrada.
          </p>

          <div className="flex items-center gap-3 pt-1">
            <Btn type="submit" disabled={pending}>
              {pending ? 'Salvando…' : jornada ? 'Salvar jornada' : 'Criar jornada'}
            </Btn>
            <Link href="/painel/rh/jornadas" className="text-sm text-gray-500 underline hover:text-gray-700">
              Cancelar
            </Link>
          </div>
        </form>
      </Card>
    </div>
  )
}
