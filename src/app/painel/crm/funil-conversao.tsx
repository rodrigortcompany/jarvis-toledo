'use client'

// FUNIL DE CONVERSÃO — barras decrescentes com o % de passagem entre etapas.
//
// Rodrigo, 14/08/2026: "seria legal algo desse estilo abaixo das KPIs
// principais... porem, de uma forma DIMINUIDA (vem fechado por padrão) e se
// quiser abrir, ABRE!"
//
// 🔴 FECHADO POR PADRÃO, e a escolha PERSISTE. A tela do funil é operação
// diária: a vendedora entra para arrastar card, não para ler gráfico. Aberto por
// padrão empurraria o kanban para baixo da dobra todo dia. Fechado sem lembrar
// faria quem usa o gráfico reabrir a cada visita — o mesmo defeito, do outro
// lado.
//
// A largura da barra é proporcional a QUANTOS CHEGARAM (acumulado, ver
// `funilAcumulado` no domínio), não à foto de quem está parado na coluna.

import { useEffect, useState } from 'react'
import { cls } from '@/components/ui'
import type { LinhaFunil } from '@/domain/crm'

// ⚠️ Formatação local, como no `board.tsx` ao lado. `fmtNum` mora em
// `@/lib/data`, que declara `server-only` para o service-role nunca vazar para o
// navegador — importá-lo daqui derruba o build, e é a guarda funcionando.
const BRL = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const UMA_CASA = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** Fundo/borda/texto por variante — mesma paleta dos Kpi e Badge do kit.
 *  `neon` é a cor do brilho no hover: a da PRÓPRIA barra, nunca uma fixa —
 *  verde por cima de barra laranja mentiria sobre a etapa. */
const TOM: Record<string, { barra: string; borda: string; texto: string; neon: string }> = {
  cinza: { barra: 'bg-gray-100', borda: 'border-gray-200', texto: 'text-gray-500', neon: '#6B7280' },
  azul: { barra: 'bg-blue-50', borda: 'border-blue-200', texto: 'text-blue-700', neon: '#3B82F6' },
  roxo: { barra: 'bg-purple-50', borda: 'border-purple-200', texto: 'text-purple-700', neon: '#A855F7' },
  amarelo: { barra: 'bg-amber-50', borda: 'border-amber-200', texto: 'text-amber-700', neon: '#F59E0B' },
  laranja: { barra: 'bg-orange-50', borda: 'border-orange-200', texto: 'text-orange-600', neon: '#F97316' },
  ouro: { barra: 'bg-amber-50', borda: 'border-amber-300', texto: 'text-amber-800', neon: '#E0A92E' },
  verde: { barra: 'bg-verde-claro', borda: 'border-verde/30', texto: 'text-verde-escuro', neon: '#23803E' },
  vermelho: { barra: 'bg-red-50', borda: 'border-red-200', texto: 'text-red-700', neon: '#EF4444' },
}

/** Verde/laranja/vermelho pela taxa — o mesmo semáforo do resto do sistema. */
function tomConversao(pct: number): string {
  if (pct >= 50) return 'bg-green-50 text-green-700'
  if (pct >= 25) return 'bg-orange-50 text-orange-600'
  return 'bg-red-50 text-red-700'
}

export function FunilConversao({
  linhas,
  perdidos,
  valorPerdido,
}: {
  linhas: LinhaFunil[]
  perdidos: number
  valorPerdido: number
}) {
  const [aberto, setAberto] = useState(false)

  // Lido no efeito, não no useState: localStorage não existe no servidor e ler
  // direto daria erro de hidratação.
  useEffect(() => {
    setAberto(window.localStorage.getItem('toledo:funil-conversao') === '1')
  }, [])

  const alternar = () =>
    setAberto((a) => {
      window.localStorage.setItem('toledo:funil-conversao', a ? '0' : '1')
      return !a
    })

  const topo = Math.max(1, linhas[0]?.chegaram ?? 1)

  return (
    <div className="mb-6 rounded-xl border border-gray-200 bg-white">
      <button
        type="button"
        onClick={alternar}
        aria-expanded={aberto}
        className="flex w-full items-center gap-2 px-4 py-2.5 text-left transition hover:bg-gray-50"
      >
        <svg
          viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"
          className={cls('h-3.5 w-3.5 text-gray-400 transition-transform', aberto && 'rotate-90')}
        >
          <path d="M9 18l6-6-6-6" />
        </svg>
        <span className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Funil de conversão</span>
        {/* Fechado, a linha ainda diz o essencial: quantos entraram e quantos
            fecharam. Sem isto, o bloco colapsado seria só um título mudo. */}
        {!aberto && linhas.length > 0 && (
          <span className="ml-auto text-[11px] text-gray-400">
            {linhas[0].chegaram} no funil · {linhas[linhas.length - 1].chegaram} ganho(s)
          </span>
        )}
      </button>

      {aberto && (
        <div className="border-t border-gray-100 p-4">
          <div className="grafico-neon space-y-1">
            {linhas.map((l, i) => (
              <div key={l.etapa}>
                {i > 0 && l.conversaoPct !== null && (
                  <div className="flex items-center gap-2 py-0.5 pl-2">
                    <span className="h-3 w-px bg-gray-200" />
                    <span className={cls('rounded px-1.5 py-0.5 text-[9.5px] font-semibold', tomConversao(l.conversaoPct))}>
                      {UMA_CASA.format(l.conversaoPct)}% de conversão
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-3">
                  {/* w-40, não w-28: em 28 o rótulo saía cortado como
                      "CONVERSANDO/BRIEF" — nome de etapa pela metade parece bug
                      da tela, não escolha de layout. */}
                  <span
                    className={cls(
                      'w-40 flex-shrink-0 text-right text-[10.5px] font-semibold uppercase leading-tight tracking-wider',
                      TOM[l.v]?.texto,
                    )}
                  >
                    {l.rotulo}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div
                      className={cls(
                        'barra-neon-halo flex h-9 items-center justify-between rounded-lg border px-3',
                        TOM[l.v]?.barra,
                        TOM[l.v]?.borda,
                      )}
                      // Piso de 8%: etapa com zero ainda precisa de barra
                      // visível, senão o rótulo fica solto no branco e parece bug.
                      style={{
                        width: `${Math.max(8, (l.chegaram / topo) * 100)}%`,
                        minWidth: 92,
                        '--neon': TOM[l.v]?.neon,
                      } as React.CSSProperties}
                    >
                      <span className={cls('text-[13px] font-bold tabular-nums', TOM[l.v]?.texto)}>{l.chegaram}</span>
                      {l.valor > 0 && (
                        <span className="ml-3 text-[10px] tabular-nums text-gray-400">R$ {BRL.format(l.valor)}</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Perdido embaixo da linha, fora da cadeia: é desfecho terminal, não
              etapa por onde se passa. Dentro dela derrubaria a conversão com
              gente que nem chegou a avançar. */}
          {perdidos > 0 && (
            <div className="mt-3 flex items-center gap-2 border-t border-gray-100 pt-3 text-[11px] text-gray-500">
              <span className="text-red-500">✕</span>
              {perdidos} {perdidos === 1 ? 'negócio perdido' : 'negócios perdidos'} (R$ {BRL.format(valorPerdido)}) — fora do funil
            </div>
          )}
        </div>
      )}
    </div>
  )
}
