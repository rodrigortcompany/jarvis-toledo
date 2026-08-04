'use client'

// Filtro de VENDEDORA do painel comercial (Client Component — navega por searchParams).
//
// REGRA (Rodrigo, 04/08/2026): "na aba de painel comercial, o Kaique pode filtrar
// por cada vendedora (selecionar todas, 1 a 1 etc). E cada vendedora só vê o SEU
// painel."
//
// Este componente é só a escolha da GESTÃO. A vendedora nem recebe o filtro na
// tela: o recorte dela é forçado no servidor (ver dashboards/comercial/page.tsx),
// porque filtro de tela se contorna trocando a URL.

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Select } from '@/components/ui'

const rotulo = 'mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500'

export interface VendedoraOpcao {
  user_id: string
  nome: string
}

export function FiltroVendedora({ vendedoras }: { vendedoras: VendedoraOpcao[] }) {
  const router = useRouter()
  const sp = useSearchParams()
  const path = usePathname()
  const atual = sp.get('vendedora') ?? ''

  function aplicar(id: string) {
    // Preserva o período já escolhido — trocar de vendedora não pode resetar
    // a janela de tempo que a pessoa acabou de configurar.
    const p = new URLSearchParams(sp.toString())
    if (id) p.set('vendedora', id)
    else p.delete('vendedora')
    router.push(`${path}?${p.toString()}`)
  }

  return (
    <label className="block">
      <span className={rotulo}>Vendedora</span>
      <Select value={atual} onChange={(e) => aplicar(e.target.value)} className="w-56">
        <option value="">Todas</option>
        {vendedoras.map((v) => (
          <option key={v.user_id} value={v.user_id}>
            {v.nome}
          </option>
        ))}
      </Select>
    </label>
  )
}
