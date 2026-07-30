// Gráficos em SVG/CSS puro (sem lib — CONVENTIONS 5). Componentes SEM estado
// (sem hooks) → rodam em Server Components. Cores seguem a identidade Toledo.
import { cls } from '@/components/ui'

export interface Ponto {
  rotulo: string
  valor: number
  tom?: string
}

const COR_BAR: Record<string, string> = {
  cinza: 'bg-gray-300', verde: 'bg-verde', vermelho: 'bg-red-500', laranja: 'bg-orange-500',
  amarelo: 'bg-amber-400', azul: 'bg-blue-500', roxo: 'bg-purple-500', ouro: 'bg-ouro-escuro',
}
const COR_HEX: Record<string, string> = {
  cinza: '#cbd5e1', verde: '#23803e', vermelho: '#ef4444', laranja: '#f97316',
  amarelo: '#fbbf24', azul: '#3b82f6', roxo: '#a855f7', ouro: '#e0a92e',
}

/** Barras horizontais rotuladas (CSS puro), normalizadas pelo maior valor. */
export function BarrasH({ dados, formato }: { dados: Ponto[]; formato?: (n: number) => string }) {
  const max = Math.max(1, ...dados.map((d) => d.valor))
  const fmt = formato ?? ((n: number) => String(n))
  if (dados.every((d) => d.valor === 0)) return <p className="py-6 text-center text-sm text-gray-400">Sem dados no período.</p>
  return (
    <div className="space-y-3">
      {dados.map((d, i) => (
        <div key={i}>
          <div className="mb-1 flex items-baseline justify-between text-xs">
            <span className="text-gray-600">{d.rotulo}</span>
            <span className="tnum font-semibold text-grafite">{fmt(d.valor)}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-gray-100">
            <div className={cls('h-full rounded-full transition-all', COR_BAR[d.tom ?? 'cinza'] ?? 'bg-gray-300')} style={{ width: `${d.valor > 0 ? Math.max(3, (d.valor / max) * 100) : 0}%` }} />
          </div>
        </div>
      ))}
    </div>
  )
}

/** Rosca (donut) com legenda. Número total no centro. */
export function Rosca({ dados }: { dados: Ponto[] }) {
  const total = dados.reduce((s, d) => s + d.valor, 0)
  const R = 42
  const C = 2 * Math.PI * R
  let acumulado = 0
  const segs = total > 0
    ? dados.filter((d) => d.valor > 0).map((d) => {
        const dash = (d.valor / total) * C
        const seg = { dash, off: acumulado, hex: COR_HEX[d.tom ?? 'cinza'] ?? '#cbd5e1' }
        acumulado += dash
        return seg
      })
    : []
  return (
    <div className="flex items-center gap-5">
      <svg viewBox="0 0 100 100" className="h-28 w-28 shrink-0 -rotate-90">
        <circle cx="50" cy="50" r={R} fill="none" stroke="#f1f5f9" strokeWidth="14" />
        {segs.map((s, i) => (
          <circle key={i} cx="50" cy="50" r={R} fill="none" stroke={s.hex} strokeWidth="14" strokeDasharray={`${s.dash} ${C - s.dash}`} strokeDashoffset={-s.off} strokeLinecap="butt" />
        ))}
        <text x="50" y="50" transform="rotate(90 50 50)" textAnchor="middle" dominantBaseline="central" fill="#23272a" style={{ fontSize: '20px', fontWeight: 800 }}>
          {total}
        </text>
      </svg>
      <ul className="space-y-1.5 text-sm">
        {dados.map((d, i) => (
          <li key={i} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COR_HEX[d.tom ?? 'cinza'] ?? '#cbd5e1' }} />
            <span className="text-gray-600">{d.rotulo}</span>
            <span className="tnum ml-auto font-semibold text-grafite">{d.valor}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * FUNIL DE AVANÇO — barras verticais com a conversão entre elas.
 *
 * Formato pedido pelo Rodrigo/Kaique (30/07/2026), igual ao relatório que eles
 * já leem: uma barra por etapa com quantos chegaram, e entre duas barras a seta
 * com o % que passou de uma pra outra.
 *
 * A última barra (o ganho) sai VERDE e as demais amarelas — a leitura de 2
 * segundos é "quanto entrou × quanto virou venda", e a cor faz esse corte sem
 * precisar ler rótulo.
 *
 * Sem estado (roda em Server Component) e sem lib de gráfico, como o resto.
 */
export interface EtapaFunilGrafico {
  rotulo: string
  valor: number
  conversaoPct: number | null
}

export function FunilAvanco({ etapas }: { etapas: EtapaFunilGrafico[] }) {
  const maior = Math.max(1, ...etapas.map((e) => e.valor))
  const ALTURA = 150

  if (etapas.every((e) => e.valor === 0)) {
    return <p className="py-6 text-center text-sm text-gray-500">Nenhum lead entrou no funil neste período.</p>
  }

  return (
    <div className="overflow-x-auto">
      <div className="flex min-w-[560px] items-end gap-1">
        {etapas.map((e, i) => {
          const ultima = i === etapas.length - 1
          return (
            <div key={e.rotulo} className="flex flex-1 items-end gap-1">
              {/* Seta de conversão entre a etapa anterior e esta */}
              {i > 0 && (
                <div className="flex shrink-0 flex-col items-center pb-9">
                  <span
                    className="rounded bg-gray-600 px-1.5 py-0.5 text-[10px] font-bold text-white"
                    title={`${e.conversaoPct ?? '—'}% de ${etapas[i - 1].rotulo} para ${e.rotulo}`}
                  >
                    {e.conversaoPct != null ? `${e.conversaoPct}%` : '—'}
                  </span>
                </div>
              )}

              <div className="flex min-w-0 flex-1 flex-col items-center">
                <span className="mb-1 text-sm font-bold text-grafite">{e.valor}</span>
                <div
                  className={cls('w-full rounded-t', ultima ? 'bg-verde' : 'bg-amber-400')}
                  style={{ height: `${Math.max(3, (e.valor / maior) * ALTURA)}px` }}
                />
                <span className="mt-1.5 w-full truncate text-center text-[11px] leading-tight text-gray-600" title={e.rotulo}>
                  {e.rotulo}
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
