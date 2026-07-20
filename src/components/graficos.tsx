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
