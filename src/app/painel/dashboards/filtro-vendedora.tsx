'use client'

// Filtro de VENDEDORA(S) do painel comercial — seleção MÚLTIPLA (Client
// Component, navega por searchParams).
//
// REGRA (Rodrigo, 04/08/2026): "na aba de painel comercial, o Kaique pode
// filtrar por cada vendedora (selecionar todas, 1 a 1 etc). E cada vendedora
// só vê o SEU painel."
//
// REGRA (Rodrigo, 11/08/2026): "Todos esses DADOS devem ter um filtro lá em
// cima (vir como TODOS padrão) mas possibilidade de selecionar por vendedoras
// (1 ou mais)." Por isso o filtro virou seleção múltipla — marca um
// subconjunto (ex.: Júlia + Milene) e o painel inteiro passa a falar só das
// duas.
//
// Este componente é só a escolha da GESTÃO. A vendedora nem recebe o filtro
// na tela: o recorte dela é forçado no servidor (ver
// dashboards/comercial/page.tsx), porque filtro de tela se contorna trocando
// a URL.

import { useEffect, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

const rotulo = 'mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500'

export interface VendedoraOpcao {
  user_id: string
  nome: string
}

/**
 * Lê `?vendedoras=a,b` da URL. Devolve [] para "TODAS" — nunca há um segundo
 * jeito (tipo `null`) de dizer a mesma coisa, senão quem lê o filtro (esta
 * página e o servidor) precisa tratar uma ambiguidade que não devia existir.
 * Vazio/ausente = todas é o padrão pedido pelo Rodrigo — nunca inventar um
 * estado "nenhuma vendedora", que mostraria o painel zerado e pareceria bug.
 *
 * Compatibilidade: aceita o `?vendedora=<id>` antigo (era seleção única antes
 * desta mudança) e trata como lista de um único id — link já mandado no
 * WhatsApp com o formato velho continua funcionando.
 */
export function vendedorasDaUrl(sp: { vendedoras?: string; vendedora?: string }): string[] {
  const bruto = sp.vendedoras?.trim() || sp.vendedora?.trim() || ''
  if (!bruto) return []
  return bruto
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
}

export function FiltroVendedora({ vendedoras }: { vendedoras: VendedoraOpcao[] }) {
  const router = useRouter()
  const sp = useSearchParams()
  const path = usePathname()
  const detalhesRef = useRef<HTMLDetailsElement>(null)

  // O que está DE FATO aplicado, direto da URL — é o que o resto da página já
  // usou pra buscar os dados, então é a fonte da verdade pro rótulo do botão.
  const aplicadas = vendedorasDaUrl({
    vendedoras: sp.get('vendedoras') ?? undefined,
    vendedora: sp.get('vendedora') ?? undefined,
  })

  // Rascunho local dos checkboxes marcados no dropdown. Só vira navegação
  // quando a pessoa clica "Aplicar" (ou "Todas") — se cada clique num
  // checkbox já navegasse, a tela piscaria e as ~7 tabelas do painel
  // recarregariam a cada marcação (pra escolher 3 vendedoras seriam 3
  // recargas em vez de 1).
  const [pendente, setPendente] = useState<Set<string>>(() => new Set(aplicadas))

  // Clicar fora do dropdown fecha sem aplicar — o rascunho não vira filtro.
  useEffect(() => {
    function aoClicarFora(e: MouseEvent) {
      if (detalhesRef.current?.open && !detalhesRef.current.contains(e.target as Node)) {
        detalhesRef.current.removeAttribute('open')
      }
    }
    document.addEventListener('mousedown', aoClicarFora)
    return () => document.removeEventListener('mousedown', aoClicarFora)
  }, [])

  function alternar(id: string) {
    setPendente((atual) => {
      const proximo = new Set(atual)
      if (proximo.has(id)) proximo.delete(id)
      else proximo.add(id)
      return proximo
    })
  }

  function navegar(ids: string[]) {
    // Preserva os demais parâmetros já na URL (período, de, até) — trocar de
    // vendedora não pode resetar a janela de tempo que a pessoa configurou.
    const p = new URLSearchParams(sp.toString())
    p.delete('vendedora') // formato antigo — não deixa conviver com o novo
    if (ids.length > 0) p.set('vendedoras', ids.join(','))
    else p.delete('vendedoras') // vazio = TODAS (padrão), não precisa de param
    router.push(`${path}?${p.toString()}`)
    detalhesRef.current?.removeAttribute('open')
  }

  function aplicar() {
    navegar([...pendente])
  }

  function todas() {
    setPendente(new Set())
    navegar([])
  }

  function aoAbrirFechar() {
    // Reabrir sempre parte do que está de fato aplicado — se a pessoa fechou
    // da última vez sem clicar "Aplicar", o rascunho velho não pode grudar.
    if (detalhesRef.current?.open) setPendente(new Set(aplicadas))
  }

  const rotuloTrigger = aplicadas.length === 0 ? 'Todas' : `${aplicadas.length} selecionada${aplicadas.length > 1 ? 's' : ''}`

  return (
    <div>
      <span className={rotulo}>Vendedora{aplicadas.length > 1 ? 's' : ''}</span>
      <details ref={detalhesRef} className="relative w-56" onToggle={aoAbrirFechar}>
        <summary className="flex list-none items-center justify-between gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm cursor-pointer hover:border-gray-400 focus:outline-none focus:ring-2 focus:ring-verde [&::-webkit-details-marker]:hidden">
          <span className="font-medium text-grafite">{rotuloTrigger}</span>
          <span aria-hidden className="text-gray-400">▾</span>
        </summary>

        <div className="absolute z-10 mt-1 w-64 rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
          <button
            type="button"
            onClick={todas}
            className="mb-1 w-full rounded px-2 py-1.5 text-left text-sm font-semibold text-verde-escuro hover:bg-verde-claro"
          >
            Todas
          </button>
          <div className="max-h-56 space-y-0.5 overflow-y-auto border-t border-gray-100 pt-1">
            {vendedoras.map((v) => (
              <label
                key={v.user_id}
                className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
              >
                <input
                  type="checkbox"
                  checked={pendente.has(v.user_id)}
                  onChange={() => alternar(v.user_id)}
                  className="h-4 w-4 rounded border-gray-300 text-verde focus:ring-verde"
                />
                {v.nome}
              </label>
            ))}
          </div>
          <button
            type="button"
            onClick={aplicar}
            className="mt-2 w-full rounded-lg bg-verde px-3 py-1.5 text-sm font-semibold text-white hover:bg-verde-escuro"
          >
            Aplicar{pendente.size > 0 ? ` (${pendente.size})` : ''}
          </button>
        </div>
      </details>
    </div>
  )
}
