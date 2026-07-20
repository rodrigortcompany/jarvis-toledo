'use client'

// Editor de veículo (Client Component — capacidade por produto dinâmica + envio via RPC).
// ⚠️ FRONTEIRA: só importa React, ui, tipos client-safe da Logística e a server action
// salvarVeiculo (vira RPC). NUNCA @/lib/data, @/lib/supabase/* nem './shared' (server-only
// quebram o build).

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Btn, Card, Input, Label, Select, Textarea, cls } from '@/components/ui'
import {
  TIPOS_VEICULO,
  type CapacidadeInput,
  type CapacidadeRow,
  type MotoristaOpcao,
  type ProdutoOpcao,
  type VeiculoPayload,
  type VeiculoRow,
} from '@/app/painel/logistica/tipos'
import { salvarVeiculo } from '@/app/painel/logistica/actions'

const CAP_VAZIA: CapacidadeInput = { produto_id: '', quantidade_max: '' }

export function EditorVeiculo({
  veiculo,
  capacidades,
  produtos,
  motoristas,
}: {
  veiculo?: VeiculoRow
  capacidades?: CapacidadeRow[]
  produtos: ProdutoOpcao[]
  motoristas: MotoristaOpcao[]
}) {
  const router = useRouter()

  const [identificacao, setIdentificacao] = useState(veiculo?.identificacao ?? '')
  const [placa, setPlaca] = useState(veiculo?.placa ?? '')
  const [tipo, setTipo] = useState(veiculo?.tipo ?? '')
  const [pesoKg, setPesoKg] = useState(veiculo?.capacidade_peso_kg != null ? String(veiculo.capacidade_peso_kg) : '')
  const [comprimentoM, setComprimentoM] = useState(veiculo?.comprimento_util_m != null ? String(veiculo.comprimento_util_m) : '')
  const [motoristaId, setMotoristaId] = useState(veiculo?.motorista_id ?? '')
  const [ativo, setAtivo] = useState(veiculo?.ativo ?? true)
  const [observacoes, setObservacoes] = useState(veiculo?.observacoes ?? '')

  const [linhas, setLinhas] = useState<CapacidadeInput[]>(
    capacidades && capacidades.length > 0
      ? capacidades.map((c) => ({ produto_id: c.produto_id, quantidade_max: String(c.quantidade_max) }))
      : [],
  )

  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  function atualizarCap(indice: number, patch: Partial<CapacidadeInput>) {
    setLinhas((atual) => atual.map((c, i) => (i === indice ? { ...c, ...patch } : c)))
  }
  function adicionarCap() {
    setLinhas((atual) => [...atual, { ...CAP_VAZIA }])
  }
  function removerCap(indice: number) {
    setLinhas((atual) => atual.filter((_, i) => i !== indice))
  }

  // Produtos ainda não escolhidos em OUTRAS linhas (o próprio continua disponível).
  const escolhidos = new Set(linhas.map((c) => c.produto_id).filter(Boolean))
  function opcoesDaLinha(atual: string) {
    return produtos.filter((p) => p.id === atual || !escolhidos.has(p.id))
  }
  const semMaisProdutos = linhas.length >= produtos.length

  async function salvar() {
    setErro(null)

    if (!identificacao.trim()) {
      setErro('Informe a identificação do veículo (nome ou placa).')
      return
    }

    const capacidadesLimpa = linhas.filter((c) => c.produto_id)

    const payload: VeiculoPayload = {
      id: veiculo?.id,
      identificacao: identificacao.trim(),
      placa: placa.trim() || null,
      tipo: tipo || null,
      capacidade_peso_kg: pesoKg.trim() || null,
      comprimento_util_m: comprimentoM.trim() || null,
      motorista_id: motoristaId || null,
      ativo,
      observacoes: observacoes.trim() || null,
      capacidades: capacidadesLimpa,
    }

    setSalvando(true)
    const r = await salvarVeiculo(payload)
    if (!r.ok) {
      setErro(r.erro)
      setSalvando(false)
      return
    }
    router.push('/painel/logistica/veiculos')
    router.refresh()
  }

  return (
    <div className="space-y-6">
      {/* ── Dados do veículo ── */}
      <Card className="p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
          <label className="block md:col-span-4">
            <Label>Identificação *</Label>
            <Input value={identificacao} onChange={(e) => setIdentificacao(e.target.value)} placeholder="ex.: Truck 01 — Mercedes 1719" />
          </label>

          <label className="block md:col-span-2">
            <Label>Placa</Label>
            <Input value={placa} onChange={(e) => setPlaca(e.target.value)} placeholder="ex.: ABC1D23" />
          </label>

          <label className="block md:col-span-2">
            <Label>Tipo</Label>
            <Select value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="">Não informado</option>
              {TIPOS_VEICULO.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </label>

          <label className="block md:col-span-2">
            <Label>Capacidade de peso</Label>
            <div className="relative">
              <Input
                inputMode="decimal"
                value={pesoKg}
                onChange={(e) => setPesoKg(e.target.value)}
                placeholder="ex.: 12000"
                className="pr-10"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-400">kg</span>
            </div>
          </label>

          <label className="block md:col-span-2">
            <Label>Comprimento útil</Label>
            <div className="relative">
              <Input
                inputMode="decimal"
                value={comprimentoM}
                onChange={(e) => setComprimentoM(e.target.value)}
                placeholder="ex.: 7,5"
                className="pr-9"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-400">m</span>
            </div>
          </label>

          <label className="block md:col-span-6">
            <Label>Motorista fixo</Label>
            <Select value={motoristaId} onChange={(e) => setMotoristaId(e.target.value)}>
              <option value="">Sem motorista fixo</option>
              {motoristas.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.nome}
                </option>
              ))}
            </Select>
          </label>

          <label className="block md:col-span-6">
            <Label>Observações</Label>
            <Textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} placeholder="Restrições, avarias, notas de operação (opcional)" />
          </label>
        </div>

        <div className="mt-4 flex flex-col gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:gap-6">
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} className="h-4 w-4 rounded border-gray-300 text-verde focus:ring-verde" />
            Veículo ativo (disponível para rotas)
          </label>
        </div>
      </Card>

      {/* ── Capacidade por produto ── */}
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="font-bold text-grafite">Capacidade por produto</h2>
            <p className="mt-0.5 text-xs text-gray-500">Quantas peças de cada produto cabem neste veículo (opcional).</p>
          </div>
          <span className="text-xs text-gray-400">{linhas.length} produto(s)</span>
        </div>

        {produtos.length === 0 ? (
          <p className="rounded-lg border border-dashed border-gray-300 bg-gray-50/50 p-4 text-sm text-gray-400">
            Nenhum produto cadastrado ainda.
          </p>
        ) : linhas.length === 0 ? (
          <p className="rounded-lg border border-dashed border-gray-300 bg-gray-50/50 p-4 text-sm text-gray-400">
            Nenhuma capacidade definida. Adicione um produto abaixo.
          </p>
        ) : (
          <div className="space-y-3">
            {linhas.map((c, i) => (
              <div key={i} className="grid grid-cols-1 items-end gap-3 rounded-lg border border-gray-200 bg-gray-50/50 p-3 sm:grid-cols-12">
                <label className="block sm:col-span-7">
                  <Label>Produto</Label>
                  <Select value={c.produto_id} onChange={(e) => atualizarCap(i, { produto_id: e.target.value })}>
                    <option value="">Selecione…</option>
                    {opcoesDaLinha(c.produto_id).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </Select>
                </label>

                <label className="block sm:col-span-4">
                  <Label>Quantidade máxima</Label>
                  <div className="relative">
                    <Input
                      type="number"
                      min={0}
                      value={String(c.quantidade_max)}
                      onChange={(e) => atualizarCap(i, { quantidade_max: e.target.value })}
                      placeholder="ex.: 200"
                      className="pr-14"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-gray-400">peças</span>
                  </div>
                </label>

                <div className="flex items-center justify-end sm:col-span-1 sm:justify-center">
                  <button
                    type="button"
                    onClick={() => removerCap(i)}
                    aria-label="Remover produto"
                    title="Remover produto"
                    className={cls(
                      'grid h-9 w-9 place-items-center rounded-lg border border-gray-300 bg-white text-lg leading-none text-gray-500 transition',
                      'hover:border-red-300 hover:bg-red-50 hover:text-red-600',
                    )}
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {produtos.length > 0 && (
          <div className="mt-4">
            <Btn type="button" variante="fantasma" onClick={adicionarCap} disabled={semMaisProdutos}>
              ＋ Adicionar produto
            </Btn>
            {semMaisProdutos && <span className="ml-3 text-xs text-gray-400">Todos os produtos já foram adicionados.</span>}
          </div>
        )}
      </Card>

      {erro && <Card className="border-red-300 bg-red-50 p-3 text-sm text-red-800">{erro}</Card>}

      <div className="flex items-center justify-end gap-3">
        <Btn type="button" variante="fantasma" onClick={() => router.push('/painel/logistica/veiculos')} disabled={salvando}>
          Cancelar
        </Btn>
        <Btn type="button" onClick={salvar} disabled={salvando}>
          {salvando ? 'Salvando…' : 'Salvar veículo'}
        </Btn>
      </div>
    </div>
  )
}
