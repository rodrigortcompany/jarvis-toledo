'use client'

// PAINEL DO RASCUNHO DO LUÍS — o ditado virando tela.
//
// Rodrigo (28/07/2026): "a IA cria NA TELA pra ela" · "ir preenchendo na TELA
// após a pessoa confirmar".
//
// O rascunho chega pelo sessionStorage (o Luís não grava nada). Aqui ele é
// MOSTRADO para conferência, com destaque no que foi INTERPRETADO e no que
// faltou. Criar continua sendo clique da pessoa, no formulário normal — que é
// onde vivem as travas de alçada, valor mínimo e cascata.

import { useEffect, useState } from 'react'
import { Btn, Card } from '@/components/ui'

const CHAVE = 'toledo:rascunho-orcamento'

interface Medida {
  quantidade: number
  comprimento_m: number
  dito?: string
  interpretado?: boolean
  aviso?: string
}

interface Rascunho {
  cliente: { nome: string | null; telefone: string | null; cidade: string | null; cliente_id?: string | null }
  produto: {
    tipo: string | null
    maquina: string | null
    espessura_mm: number | null
    cor_interna: string | null
    cor_externa: string | null
  }
  medidas: Medida[]
  avisos: string[]
  faltando: string[]
}

function fmt(n: number): string {
  return n.toFixed(2).replace('.', ',')
}

export function RascunhoLuis() {
  const [r, setR] = useState<Rascunho | null>(null)

  useEffect(() => {
    try {
      const bruto = window.sessionStorage.getItem(CHAVE)
      if (bruto) setR(JSON.parse(bruto) as Rascunho)
    } catch {
      setR(null)
    }
  }, [])

  function descartar() {
    try {
      window.sessionStorage.removeItem(CHAVE)
    } catch {
      /* ignora */
    }
    setR(null)
  }

  if (!r) return null

  const temInterpretado = r.medidas.some((m) => m.interpretado)

  return (
    <Card className="mb-6 border-verde/40 bg-verde/[0.04] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wide text-verde-escuro">
          🤵 Rascunho do Luizinho — confira antes de criar
        </h2>
        <button type="button" onClick={descartar} className="text-xs font-semibold text-gray-500 hover:text-gray-800">
          descartar
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-gray-400">Cliente</p>
          <p className="text-sm font-bold text-grafite">{r.cliente.nome ?? '— não informado —'}</p>
          <p className="text-sm text-gray-600">
            {[r.cliente.telefone, r.cliente.cidade].filter(Boolean).join(' · ') || '—'}
          </p>
          {r.cliente.cliente_id && (
            <p className="mt-1 text-xs font-semibold text-verde-escuro">Já cadastrado — vai vincular ao existente.</p>
          )}
        </div>

        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-gray-400">Produto</p>
          <p className="text-sm font-bold text-grafite">{r.produto.tipo ?? '— a escolher —'}</p>
          <p className="text-sm text-gray-600">
            {[
              r.produto.maquina,
              r.produto.espessura_mm ? `EPS ${r.produto.espessura_mm}mm` : null,
              r.produto.cor_interna,
              r.produto.cor_externa,
            ]
              .filter(Boolean)
              .join(' · ') || '—'}
          </p>
        </div>
      </div>

      <div className="mt-4">
        <p className="text-[11px] font-bold uppercase tracking-wide text-gray-400">Medidas</p>
        {r.medidas.length === 0 ? (
          <p className="text-sm text-gray-500">Nenhuma medida entendida.</p>
        ) : (
          <ul className="mt-1 space-y-1">
            {r.medidas.map((m, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-2 text-sm">
                <span className="font-bold text-grafite">
                  {m.quantidade} × {fmt(m.comprimento_m)} m
                </span>
                {m.interpretado && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">
                    interpretado — você disse &ldquo;{m.dito}&rdquo;
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {temInterpretado && (
        <p className="mt-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          ⚠️ Confira as medidas marcadas: eu deduzi a unidade a partir do que foi falado.
        </p>
      )}

      {r.avisos.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-amber-800">
          {r.avisos.map((a, i) => (
            <li key={i}>• {a}</li>
          ))}
        </ul>
      )}

      {r.faltando.length > 0 && (
        <p className="mt-3 text-sm text-gray-600">
          Falta preencher: <strong className="text-grafite">{r.faltando.join(', ')}</strong>. Use o formulário abaixo —
          o Luizinho não inventa o que não foi dito.
        </p>
      )}

      <p className="mt-3 text-xs text-gray-500">
        Nada foi criado ainda. Confira, complete o que falta no formulário e clique em criar.
      </p>

      <div className="mt-3">
        <Btn
          type="button"
          onClick={() => {
            const alvo = document.querySelector('[data-novo-lead]') as HTMLElement | null
            alvo?.click()
            alvo?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          }}
        >
          Criar com estes dados
        </Btn>
      </div>
    </Card>
  )
}
