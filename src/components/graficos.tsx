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
          // `group relative` por item da legenda: cada fatia vira seu próprio alvo de
          // hover. A fatia do SVG em si não ganhou hover — recortar um setor de
          // círculo em CSS puro (sem JS de ângulo) é bem mais frágil que reagir na
          // legenda, que já é uma lista 1:1 com os dados (é por isso que o pedido cita
          // a legenda como a solução mais simples aqui).
          <li key={i} className="group relative flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COR_HEX[d.tom ?? 'cinza'] ?? '#cbd5e1' }} />
            <span className="text-gray-600">{d.rotulo}</span>
            <span className="tnum ml-auto font-semibold text-grafite">{d.valor}</span>
            {/* CSS puro (hidden → group-hover:block), sem estado — Server Component
                continua Server Component. Ancorado à esquerda (não centralizado):
                a legenda fica dentro do Card, que não recorta (sem overflow-hidden),
                então não corta; `left-0` só evita que o cartão saia flutuando pra
                fora do próprio texto sem necessidade. */}
            <div className="pointer-events-none absolute bottom-full left-0 z-10 mb-1.5 hidden w-max max-w-[14rem] rounded-lg border border-gray-200 bg-white p-2 text-xs shadow-lg group-hover:block">
              <p className="font-semibold text-grafite">{d.rotulo}</p>
              <p className="tnum text-gray-600">{d.valor}</p>
            </div>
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

/**
 * KPI COM VARIAÇÃO — big number + comparação com o período anterior, no
 * padrão do Pipedrive Insights que o Kaique quer replicar (print: seta e
 * variação ACIMA do número grande). É o componente mais repetido da tela
 * (4x no topo), então não se auto-envolve em `Card` — quem chama decide o
 * wrapper, do jeito que BarrasH/Rosca/FunilAvanco já fazem neste arquivo.
 *
 * A seta (▲/▼) segue o SENTIDO do número (subiu ou desceu). A COR segue se
 * isso é bom ou ruim pro negócio, via `melhorQuando` — são dois eixos
 * independentes, de propósito. Em "Duração do negócio" o ciclo de venda
 * AUMENTAR é uma piora: se a cor seguisse a seta, o painel pintaria de verde
 * um número que piorou só porque o valor subiu.
 */
export function KpiDelta({
  titulo,
  valor,
  sub,
  delta,
  pct,
  sentido,
  melhorQuando = 'sobe',
}: {
  titulo: string
  /** Já formatado pela página (R$, dias, %). O componente não formata dinheiro. */
  valor: string
  sub?: string
  /** Variação absoluta, já formatada. `null`/ausente = sem período anterior para comparar. */
  delta?: string | null
  /** Variação percentual (número puro, ex.: 13.22 → "13.22%"). `null`/ausente = base zero, não dá pra dividir. */
  pct?: number | null
  sentido?: 'sobe' | 'desce' | 'igual'
  /** Em "Duração do negócio" SUBIR É RUIM — sem isso o painel pinta de verde a piora. */
  melhorQuando?: 'sobe' | 'desce'
}) {
  // 'igual' ou sentido ausente: não há direção pra julgar como boa ou ruim → neutro.
  const bom = sentido === 'sobe' || sentido === 'desce' ? sentido === melhorQuando : null
  const corDelta = bom == null ? 'text-gray-400' : bom ? 'text-verde-escuro' : 'text-red-700'
  const seta = sentido === 'sobe' ? '▲' : sentido === 'desce' ? '▼' : null
  // Number.isFinite descarta um NaN acidental do chamador — melhor omitir o "()" do que mostrar lixo.
  const pctValido = pct != null && Number.isFinite(pct)

  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">{titulo}</p>
      {delta != null && (
        <p className={cls('mt-1.5 flex items-center gap-1 text-xs font-bold', corDelta)}>
          {seta && <span aria-hidden="true">{seta}</span>}
          <span className="tnum">{delta}</span>
          {pctValido && <span className="tnum">({Math.abs(pct as number).toFixed(2)}%)</span>}
        </p>
      )}
      <p className="tnum mt-1 text-2xl font-extrabold text-grafite">{valor}</p>
      {sub && <p className="mt-0.5 text-xs text-gray-400">{sub}</p>}
    </div>
  )
}

/**
 * BARRA VERTICAL EMPILHADA — uma coluna só, fatias proporcionais ao total.
 * Cobre os dois usos do print: "Aberto/Perdido/Ganho" por mês e "Progresso
 * de negócio" com as etapas empilhadas.
 */
export function BarrasEmpilhadas({
  series,
  total,
  altura = 180,
}: {
  series: Ponto[]
  /** Rótulo do total, impresso no topo da barra (ex.: "8.5K"). */
  total?: string
  altura?: number
}) {
  const soma = series.reduce((s, d) => s + d.valor, 0)
  if (series.every((d) => d.valor === 0)) {
    return <p className="py-6 text-center text-sm text-gray-400">Sem dados no período.</p>
  }
  // Fatia com valor 0 não entra na pilha — vira sliver de 1px que não representa nada.
  const visiveis = series.filter((d) => d.valor > 0)

  return (
    <div className="flex flex-col items-center">
      {total && <span className="tnum mb-2 text-sm font-bold text-grafite">{total}</span>}
      {/* `group relative` fica FORA do `overflow-hidden` da pilha (que arredonda os
          cantos das fatias): se o cartão de hover fosse filho do elemento com
          overflow-hidden, ele seria recortado junto com a fatia que estoura. O Card
          que envolve este componente (ui.tsx) não tem overflow-hidden, então o
          cartão nunca é cortado por ele — no pior caso sobrepõe visualmente o card
          vizinho do grid, o que é aceitável (sobrepor ≠ cortar). */}
      <div className="group relative">
        <div className="flex w-16 flex-col overflow-hidden rounded-lg" style={{ height: `${altura}px` }}>
          {visiveis.map((d, i) => (
            <div
              key={i}
              title={`${d.rotulo}: ${d.valor}`}
              className={COR_BAR[d.tom ?? 'cinza'] ?? 'bg-gray-300'}
              style={{ height: `${(d.valor / soma) * altura}px` }}
            />
          ))}
        </div>
        {/* Cartão CSS puro (hidden → group-hover:block): sem estado, sem hook, sem
            'use client' — o `group` no wrapper acima reage ao :hover puramente via
            Tailwind, então o arquivo continua rodando em Server Component. Lista
            TODAS as fatias (inclusive as com valor 0, como a legenda abaixo já faz)
            e o total no topo — é o print do Pipedrive que o Kaique mandou.
            `pointer-events-none` evita que o cartão vire alvo do próprio :hover e
            pisque ao ficar sob o cursor. */}
        <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden w-max max-w-[16rem] -translate-x-1/2 rounded-lg border border-gray-200 bg-white p-2.5 text-xs shadow-lg group-hover:block">
          <p className="tnum mb-1.5 border-b border-gray-100 pb-1 font-bold text-grafite">Total: {soma}</p>
          <ul className="space-y-1">
            {series.map((d, i) => (
              <li key={i} className="flex items-center gap-1.5">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: COR_HEX[d.tom ?? 'cinza'] ?? '#cbd5e1' }} />
                <span className="text-gray-600">{d.rotulo}</span>
                <span className="tnum ml-auto pl-2 font-semibold text-grafite">{d.valor}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <ul className="mt-4 space-y-1.5 text-sm">
        {series.map((d, i) => (
          <li key={i} className="flex items-center gap-2">
            <span className={cls('h-2.5 w-2.5 shrink-0 rounded-full', COR_BAR[d.tom ?? 'cinza'] ?? 'bg-gray-300')} />
            <span className="text-gray-600">{d.rotulo}</span>
            <span className="tnum ml-auto font-semibold text-grafite">{d.valor}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * BARRAS VERTICAIS ROTULADAS — "Negócios perdidos por motivo": uma barra por
 * motivo, valor em cima, rótulo embaixo. Mesma lógica de altura mínima e
 * scroll horizontal do FunilAvanco, sem as setas de conversão.
 */
export function BarrasV({ dados, altura = 160 }: { dados: Ponto[]; altura?: number }) {
  const maior = Math.max(1, ...dados.map((d) => d.valor))
  if (dados.every((d) => d.valor === 0)) {
    return <p className="py-6 text-center text-sm text-gray-400">Sem dados no período.</p>
  }
  return (
    // `overflow-x-auto` sem `overflow-y` explícito faz o navegador tratar o eixo Y
    // como "auto" também — testei na prática (não é achismo de spec): mesmo
    // forçando `overflow-y: visible` do lado de fora, o corte vertical continua
    // (os dois eixos ficam acoplados quando um não é "visible"). Por isso o cartão
    // de hover NÃO pode escapar pra cima do topo desta div — precisa nascer DENTRO
    // dela. O `pt-20` abaixo reserva 80px acima das barras pra caber um cartão de
    // até 2 linhas (rótulo completo, que pode ser longo, + valor) sem ser cortado —
    // medido: 1 linha cabe até em 64px, 2 linhas só coube com 80px.
    <div className="overflow-x-auto">
      <div className="flex items-end gap-3 pt-20">
        {dados.map((d, i) => {
          const primeira = i === 0
          const ultima = i === dados.length - 1
          return (
            <div key={i} className="group relative flex w-14 shrink-0 flex-col items-center">
              {/* Ancoragem horizontal por posição: a primeira barra gruda o cartão à
                  esquerda e a última à direita — centralizado nelas estouraria pra
                  antes do início ou depois do fim da área de scroll. As do meio ficam
                  centralizadas, que é o caso comum. CSS puro, decidido no servidor
                  pelo índice — nenhum JS de posição em runtime. */}
              <div
                className={cls(
                  'pointer-events-none absolute bottom-full z-10 mb-2 hidden w-max max-w-[12rem] rounded-lg border border-gray-200 bg-white p-2 text-xs shadow-lg group-hover:block',
                  primeira ? 'left-0' : ultima ? 'right-0' : 'left-1/2 -translate-x-1/2'
                )}
              >
                <p className="font-semibold text-grafite">{d.rotulo}</p>
                <p className="tnum text-gray-600">{d.valor}</p>
              </div>
              <span className="tnum mb-1 text-sm font-bold text-grafite">{d.valor}</span>
              <div
                className={cls('w-full rounded-t', COR_BAR[d.tom ?? 'cinza'] ?? 'bg-gray-300')}
                style={{ height: `${d.valor > 0 ? Math.max(3, (d.valor / maior) * altura) : 0}px` }}
              />
              <span className="mt-1.5 w-full truncate text-center text-[11px] leading-tight text-gray-600" title={d.rotulo}>
                {d.rotulo}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * BARRA HORIZONTAL EMPILHADA POR PESSOA — "Status das atividades por
 * usuário": duas partes por linha (ex.: Concluída x A fazer), pra comparar
 * pessoas entre si.
 *
 * A normalização usa o MAIOR total (a+b) de TODA a lista, não o total da
 * própria linha. Se cada linha fosse normalizada por si mesma, toda barra
 * ocuparia 100% da largura e a diferença de volume entre pessoas desaparece
 * — que é justamente o que essa visualização existe pra mostrar (quem fez
 * mais). Reaproveita `COR_BAR.verde` (concluído) e cinza neutro (pendente)
 * em vez de inventar um par escuro/claro novo.
 */
export function BarrasHEmpilhadas({
  linhas,
  rotuloA,
  rotuloB,
}: {
  linhas: { rotulo: string; a: number; b: number }[]
  rotuloA: string
  rotuloB: string
}) {
  const maiorTotal = Math.max(1, ...linhas.map((l) => l.a + l.b))
  if (linhas.every((l) => l.a + l.b === 0)) {
    return <p className="py-6 text-center text-sm text-gray-400">Sem dados no período.</p>
  }
  return (
    <div className="space-y-3">
      {linhas.map((l, i) => {
        const totalLinha = l.a + l.b
        const larguraLinha = totalLinha > 0 ? Math.max(3, (totalLinha / maiorTotal) * 100) : 0
        const pctA = totalLinha > 0 ? (l.a / totalLinha) * 100 : 0
        const pctB = totalLinha > 0 ? (l.b / totalLinha) * 100 : 0
        return (
          <div key={i} className="flex items-center gap-2">
            <span className="w-28 shrink-0 truncate text-xs text-gray-600" title={l.rotulo}>
              {l.rotulo}
            </span>
            {/* `group relative` na trilha da barra, não na linha inteira: o cartão
                nasce ancorado sobre a parte colorida, não sobre o nome. O
                overflow-hidden do trilho (pra arredondar as pontas das duas fatias)
                fica num filho separado — se o cartão fosse filho DELE, seria
                recortado junto com a fatia que sai da borda arredondada. Este bloco
                não vive dentro de overflow-x-auto (o Bloco/Card que o envolve não
                recorta), então o cartão pode nascer acima da linha sem risco de
                corte vertical. */}
            <div className="group relative flex-1">
              <div className="h-3 overflow-hidden rounded-full bg-gray-100">
                <div className="flex h-full" style={{ width: `${larguraLinha}%` }}>
                  {l.a > 0 && <div className={cls('h-full', COR_BAR.verde)} style={{ width: `${pctA}%` }} title={`${rotuloA}: ${l.a}`} />}
                  {l.b > 0 && <div className={cls('h-full', COR_BAR.cinza)} style={{ width: `${pctB}%` }} title={`${rotuloB}: ${l.b}`} />}
                </div>
              </div>
              <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 hidden w-max max-w-[14rem] -translate-x-1/2 rounded-lg border border-gray-200 bg-white p-2 text-xs shadow-lg group-hover:block">
                <p className="mb-1 font-semibold text-grafite">{l.rotulo}</p>
                <p className="flex items-center gap-1.5 text-gray-600">
                  <span className={cls('h-2 w-2 shrink-0 rounded-full', COR_BAR.verde)} />
                  {rotuloA}: <span className="tnum font-semibold text-grafite">{l.a}</span>
                </p>
                <p className="flex items-center gap-1.5 text-gray-600">
                  <span className={cls('h-2 w-2 shrink-0 rounded-full', COR_BAR.cinza)} />
                  {rotuloB}: <span className="tnum font-semibold text-grafite">{l.b}</span>
                </p>
                <p className="tnum mt-1 border-t border-gray-100 pt-1 font-bold text-grafite">Total: {totalLinha}</p>
              </div>
            </div>
            <span className="tnum w-8 shrink-0 text-right text-xs font-semibold text-grafite">{totalLinha}</span>
          </div>
        )
      })}
      <div className="mt-1 flex items-center gap-4 text-xs text-gray-500">
        <span className="flex items-center gap-1.5">
          <span className={cls('h-2.5 w-2.5 rounded-full', COR_BAR.verde)} />
          {rotuloA}
        </span>
        <span className="flex items-center gap-1.5">
          <span className={cls('h-2.5 w-2.5 rounded-full', COR_BAR.cinza)} />
          {rotuloB}
        </span>
      </div>
    </div>
  )
}
