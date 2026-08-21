'use client'

// Montar romaneio (Client Component — seleção de pedidos + ocupação em tempo real).
// ⚠️ FRONTEIRA: só importa React, ui, domínio PURO (@/domain/romaneio), tipos
// client-safe e a server action criarRomaneio (vira RPC). NUNCA @/lib/data,
// @/lib/supabase, './dados' nem './shared' (server-only quebram o build).

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Badge, Btn, Card, Input, Label, Select, Textarea, cls } from '@/components/ui'
import { ocupacaoPeso } from '@/domain/romaneio'
import type { MotoristaOpcao, PedidoProntoOpcao, RomaneioPayload, VeiculoOpcao } from '@/app/painel/logistica/tipos'
import { criarRomaneio } from '@/app/painel/logistica/romaneio-actions'

function fmtKg(n: number) {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(n)
}
function fmtArea(n: number) {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(n)
}
/** 'YYYY-MM-DD' → 'dd/mm'. Ancorado ao meio-dia -03:00 pra não voltar um dia. */
function dataCurtaBR(d: string): string {
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T12:00:00-03:00` : d
  const dt = new Date(iso)
  return Number.isNaN(dt.getTime())
    ? d
    : new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }).format(dt)
}

function capacidadeNum(v: VeiculoOpcao | undefined): number | null {
  if (!v || v.capacidade_peso_kg == null) return null
  const n = Number(v.capacidade_peso_kg)
  return Number.isFinite(n) && n > 0 ? n : null
}

export function MontarRomaneio({
  veiculos,
  motoristas,
  pedidos,
}: {
  veiculos: VeiculoOpcao[]
  motoristas: MotoristaOpcao[]
  pedidos: PedidoProntoOpcao[]
}) {
  const router = useRouter()

  const [veiculoId, setVeiculoId] = useState('')
  const [motoristaId, setMotoristaId] = useState('')
  const [dataPrevista, setDataPrevista] = useState('')
  const [observacoes, setObservacoes] = useState('')
  const [marcados, setMarcados] = useState<Set<string>>(new Set())

  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const veiculo = useMemo(() => veiculos.find((v) => v.id === veiculoId), [veiculos, veiculoId])
  const capacidade = capacidadeNum(veiculo)

  const pesoTotal = useMemo(
    () => pedidos.reduce((soma, p) => (marcados.has(p.id) ? soma + Number(p.peso_kg || 0) : soma), 0),
    [pedidos, marcados],
  )
  const ocup = ocupacaoPeso(pesoTotal, capacidade)

  function alternar(id: string) {
    setMarcados((atual) => {
      const prox = new Set(atual)
      if (prox.has(id)) prox.delete(id)
      else prox.add(id)
      return prox
    })
  }

  async function salvar() {
    setErro(null)
    if (marcados.size === 0) {
      setErro('Marque ao menos um pedido para montar a carga.')
      return
    }

    const payload: RomaneioPayload = {
      veiculo_id: veiculoId || null,
      motorista_id: motoristaId || null,
      data_prevista: dataPrevista || null,
      observacoes: observacoes.trim() || null,
      pedido_ids: [...marcados],
    }

    setSalvando(true)
    const r = await criarRomaneio(payload)
    if (!r.ok) {
      setErro(r.erro)
      setSalvando(false)
      return
    }
    router.push('/painel/logistica/romaneios/' + r.id)
    router.refresh()
  }

  return (
    <div className="space-y-6">
      {/* ── Caminhão / motorista / previsão ── */}
      <Card className="p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
          <label className="block md:col-span-3">
            <Label>Caminhão</Label>
            <Select value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)}>
              <option value="">Escolha o caminhão</option>
              {veiculos.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.identificacao}
                  {capacidadeNum(v) ? ` — ${fmtKg(Number(v.capacidade_peso_kg))} kg` : ''}
                </option>
              ))}
            </Select>
          </label>

          <label className="block md:col-span-3">
            <Label>Motorista</Label>
            <Select value={motoristaId} onChange={(e) => setMotoristaId(e.target.value)}>
              <option value="">Sem motorista</option>
              {motoristas.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.nome}
                </option>
              ))}
            </Select>
          </label>

          <label className="block md:col-span-2">
            <Label>Data prevista</Label>
            <Input type="date" value={dataPrevista} onChange={(e) => setDataPrevista(e.target.value)} />
          </label>

          <label className="block md:col-span-4">
            <Label>Observações</Label>
            <Textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} placeholder="Instruções de carregamento, rota, contato (opcional)" />
          </label>
        </div>
      </Card>

      {/* ── Ocupação de peso ── */}
      <Card className="p-5">
        <div className="mb-2 flex items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Ocupação da carga</p>
            <p className="mt-1 text-2xl font-extrabold tnum text-grafite">
              {fmtKg(pesoTotal)} <span className="text-base font-semibold text-gray-400">kg</span>
            </p>
          </div>
          <div className="text-right">
            {capacidade ? (
              <>
                <p className="text-sm text-gray-500 tnum">de {fmtKg(capacidade)} kg</p>
                <p className={cls('text-sm font-bold tnum', ocup.excedido ? 'text-red-700' : 'text-verde-escuro')}>{ocup.pct}%</p>
              </>
            ) : (
              <p className="text-sm text-gray-400">Escolha um caminhão para ver a ocupação</p>
            )}
          </div>
        </div>

        {capacidade ? (
          <div className="h-3 w-full overflow-hidden rounded-full bg-gray-100">
            <div
              className={cls('h-full rounded-full transition-all', ocup.excedido ? 'bg-red-500' : 'bg-verde')}
              style={{ width: `${Math.min(ocup.pct, 100)}%` }}
            />
          </div>
        ) : null}

        {ocup.excedido && (
          <p className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
            A carga excede a capacidade do caminhão em {fmtKg(pesoTotal - (capacidade ?? 0))} kg. Reduza os pedidos ou escolha um veículo maior.
          </p>
        )}
      </Card>

      {/* ── Pedidos prontos para carga ── */}
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-bold text-grafite">Pedidos prontos para carga</h2>
          <span className="text-xs text-gray-400">{marcados.size} de {pedidos.length} selecionado(s)</span>
        </div>

        {pedidos.length === 0 ? (
          <p className="rounded-lg border border-gray-200 bg-gray-50/50 px-3 py-8 text-center text-sm text-gray-500">
            Nenhum pedido pronto para carga (finalize as OPs no PCP).
          </p>
        ) : (
          <div className="space-y-2">
            {pedidos.map((p) => {
              const on = marcados.has(p.id)
              return (
                <label
                  key={p.id}
                  className={cls(
                    'flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition',
                    on ? 'border-verde/50 bg-verde-claro/60' : 'border-gray-200 bg-white hover:bg-gray-50',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => alternar(p.id)}
                    className="h-4 w-4 rounded border-gray-300 text-verde focus:ring-verde"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge v="cinza">#{p.numero}</Badge>
                      {/* 🔴 A SEGUNDA CONFERÊNCIA DO PÁTIO.
                          Pedido com dois modelos de telha saiu da produção em
                          DOIS lotes. Quem carrega achava o primeiro, batia o
                          número e fechava o caminhão — a outra metade ficava
                          para trás e virava segunda viagem por conta da fábrica
                          (Rodrigo, 19/08/2026: "acontece muito isso hoje").
                          O romaneio leva o pedido inteiro; o que faltava era
                          dizer quantos lotes procurar. */}
                      {p.partes > 1 && (
                        <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-700 ring-1 ring-inset ring-red-300">
                          são {p.partes} lotes · carregue todos
                        </span>
                      )}
                      <span className="font-medium text-grafite">{p.cliente}</span>
                      {p.cidade && <span className="text-sm text-gray-500">· {p.cidade}</span>}
                      {/* Data prometida ao cliente: quem monta a carga precisa
                          ver o que vence primeiro, senão o mais antigo fica pra trás. */}
                      {p.previsao_entrega && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-700">
                          entrega {dataCurtaBR(p.previsao_entrega)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 text-right tnum">
                    <p className="text-sm font-semibold text-grafite">{fmtKg(Number(p.peso_kg || 0))} kg</p>
                    <p className="text-xs text-gray-400">{fmtArea(Number(p.area_m2 || 0))} m²</p>
                  </div>
                </label>
              )
            })}
          </div>
        )}
      </Card>

      {erro && <Card className="border-red-300 bg-red-50 p-3 text-sm text-red-800">{erro}</Card>}

      <div className="flex items-center justify-end gap-3">
        <Btn type="button" variante="fantasma" onClick={() => router.push('/painel/logistica/romaneios')} disabled={salvando}>
          Cancelar
        </Btn>
        <Btn type="button" onClick={salvar} disabled={salvando || pedidos.length === 0}>
          {salvando ? 'Montando…' : 'Montar romaneio'}
        </Btn>
      </div>
    </div>
  )
}
