'use client'

// Editor de cadência (Client Component — passos dinâmicos + envio via RPC).
// ⚠️ FRONTEIRA: só importa React, ui, domínio PURO (@/domain/cadencia), tipos
// client-safe e a server action salvarCadencia (vira RPC). NUNCA @/lib/data nem
// './shared' (server-only quebram o build).

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Btn, Card, Input, Label, Select, Textarea, cls } from '@/components/ui'
import { CANAIS, TIPOS_FUNIL_CADENCIA, validarPassos, type CanalTarefa, type TipoFunilCadencia } from '@/domain/cadencia'
import type { CadenciaPayload, CadenciaRow, PassoPayload, PassoRow } from '@/app/painel/comercial/tipos'
import { salvarCadencia } from './actions'

const PASSO_VAZIO: PassoPayload = { offset_dias: 0, canal: 'LIGACAO', titulo: '' }

export function EditorCadencia({ cadencia, passos }: { cadencia?: CadenciaRow; passos?: PassoRow[] }) {
  const router = useRouter()

  const [nome, setNome] = useState(cadencia?.nome ?? '')
  const [descricao, setDescricao] = useState(cadencia?.descricao ?? '')
  const [tipoFunil, setTipoFunil] = useState<TipoFunilCadencia>(cadencia?.tipo_funil ?? 'AMBOS')
  const [padrao, setPadrao] = useState(cadencia?.padrao ?? false)
  const [ativo, setAtivo] = useState(cadencia?.ativo ?? true)
  const [linhas, setLinhas] = useState<PassoPayload[]>(
    passos && passos.length > 0
      ? passos.map((p) => ({ offset_dias: p.offset_dias, canal: (p.canal as CanalTarefa) ?? 'OUTRO', titulo: p.titulo }))
      : [{ ...PASSO_VAZIO }],
  )

  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  function atualizarPasso(indice: number, patch: Partial<PassoPayload>) {
    setLinhas((atual) => atual.map((p, i) => (i === indice ? { ...p, ...patch } : p)))
  }
  function adicionarPasso() {
    setLinhas((atual) => [...atual, { ...PASSO_VAZIO }])
  }
  function removerPasso(indice: number) {
    setLinhas((atual) => (atual.length <= 1 ? atual : atual.filter((_, i) => i !== indice)))
  }

  async function salvar() {
    setErro(null)

    const erros = validarPassos(linhas.map((p, i) => ({ ordem: i + 1, ...p })))
    if (!nome.trim()) {
      setErro('Informe o nome da cadência.')
      return
    }
    if (erros.length > 0) {
      setErro(erros[0].msg)
      return
    }

    const payload: CadenciaPayload = {
      id: cadencia?.id,
      nome: nome.trim(),
      descricao: descricao.trim() || null,
      tipo_funil: tipoFunil,
      ativo,
      padrao,
      passos: linhas,
    }

    setSalvando(true)
    const r = await salvarCadencia(payload)
    if (!r.ok) {
      setErro(r.erro)
      setSalvando(false)
      return
    }
    router.push('/painel/comercial/cadencias')
    router.refresh()
  }

  return (
    <div className="space-y-6">
      {/* ── Dados da cadência ── */}
      <Card className="p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
          <label className="block md:col-span-4">
            <Label>Nome da cadência *</Label>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="ex.: Follow-up lead novo (7 dias)" />
          </label>

          <label className="block md:col-span-2">
            <Label>Aplica a</Label>
            <Select value={tipoFunil} onChange={(e) => setTipoFunil(e.target.value as TipoFunilCadencia)}>
              {TIPOS_FUNIL_CADENCIA.map((t) => (
                <option key={t.valor} value={t.valor}>
                  {t.rotulo}
                </option>
              ))}
            </Select>
          </label>

          <label className="block md:col-span-6">
            <Label>Descrição</Label>
            <Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Quando usar esta cadência (opcional)" />
          </label>
        </div>

        <div className="mt-4 flex flex-col gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:gap-6">
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={padrao} onChange={(e) => setPadrao(e.target.checked)} className="h-4 w-4 rounded border-gray-300 text-verde focus:ring-verde" />
            Disparar automaticamente na entrada de novos leads
          </label>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} className="h-4 w-4 rounded border-gray-300 text-verde focus:ring-verde" />
            Cadência ativa
          </label>
        </div>
      </Card>

      {/* ── Passos ── */}
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-bold text-grafite">Passos do follow-up</h2>
          <span className="text-xs text-gray-400">{linhas.length} passo(s)</span>
        </div>

        <div className="space-y-3">
          {linhas.map((p, i) => (
            <div key={i} className="grid grid-cols-1 items-end gap-3 rounded-lg border border-gray-200 bg-gray-50/50 p-3 sm:grid-cols-12">
              <label className="block sm:col-span-2">
                <Label>Dias após a entrada</Label>
                <Input
                  type="number"
                  min={0}
                  value={String(p.offset_dias)}
                  onChange={(e) => atualizarPasso(i, { offset_dias: Math.max(0, Math.trunc(Number(e.target.value) || 0)) })}
                />
              </label>

              <label className="block sm:col-span-3">
                <Label>Canal</Label>
                <Select value={p.canal} onChange={(e) => atualizarPasso(i, { canal: e.target.value as CanalTarefa })}>
                  {CANAIS.map((c) => (
                    <option key={c.valor} value={c.valor}>
                      {c.emoji} {c.rotulo}
                    </option>
                  ))}
                </Select>
              </label>

              <label className="block sm:col-span-6">
                <Label>O que fazer</Label>
                <Input value={p.titulo} onChange={(e) => atualizarPasso(i, { titulo: e.target.value })} placeholder="ex.: Ligar para apresentar a fábrica" />
              </label>

              <div className="flex items-center justify-between sm:col-span-1 sm:justify-center">
                <span className="text-[11px] font-medium text-gray-400 sm:hidden">cairá em D+{p.offset_dias}</span>
                <button
                  type="button"
                  onClick={() => removerPasso(i)}
                  disabled={linhas.length <= 1}
                  aria-label="Remover passo"
                  title="Remover passo"
                  className={cls(
                    'grid h-9 w-9 place-items-center rounded-lg border border-gray-300 bg-white text-lg leading-none text-gray-500 transition',
                    'hover:border-red-300 hover:bg-red-50 hover:text-red-600 disabled:opacity-40 disabled:hover:border-gray-300 disabled:hover:bg-white disabled:hover:text-gray-500',
                  )}
                >
                  ×
                </button>
              </div>

              <p className="hidden text-[11px] font-medium text-gray-400 sm:col-span-12 sm:block">Cairá em D+{p.offset_dias} — {p.offset_dias === 0 ? 'no mesmo dia da entrada' : `${p.offset_dias} dia(s) depois`}.</p>
            </div>
          ))}
        </div>

        <div className="mt-4">
          <Btn type="button" variante="fantasma" onClick={adicionarPasso}>
            ＋ Adicionar passo
          </Btn>
        </div>
      </Card>

      {erro && <Card className="border-red-300 bg-red-50 p-3 text-sm text-red-800">{erro}</Card>}

      <div className="flex items-center justify-end gap-3">
        <Btn type="button" variante="fantasma" onClick={() => router.push('/painel/comercial/cadencias')} disabled={salvando}>
          Cancelar
        </Btn>
        <Btn type="button" onClick={salvar} disabled={salvando}>
          {salvando ? 'Salvando…' : 'Salvar cadência'}
        </Btn>
      </div>
    </div>
  )
}
