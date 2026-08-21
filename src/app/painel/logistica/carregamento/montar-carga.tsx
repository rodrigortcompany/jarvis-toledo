'use client'

// UM CLIQUE ENTRE "PRONTO" E "CARGA MONTADA".
//
// O caminho de hoje é Romaneios › Novo romaneio › escolher veículo › caçar cada
// pedido numa lista plana › salvar. Cinco passos para reunir o que o sistema já
// sabia que anda junto. Aqui o veículo e os pedidos vêm do próprio grupo.
//
// ⚠️ CONFIRMA ANTES. Montar carga não é destrutivo, mas tira os pedidos da fila
// de carregamento e cria um documento que o pátio vai seguir — e o número de
// pedidos é a informação que decide se o agrupamento está certo. Um clique sem
// aviso num botão de linha é o tipo de coisa que se aperta sem ler.

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Btn, cls } from '@/components/ui'
import { criarRomaneio } from '@/app/painel/logistica/romaneio-actions'

const NUM = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function MontarCargaDoVeiculo({
  veiculoId,
  veiculoNome,
  pedidoIds,
  totalPeso,
  qtdPedidos,
}: {
  veiculoId: string
  veiculoNome: string
  pedidoIds: string[]
  totalPeso: number
  qtdPedidos: number
}) {
  const router = useRouter()
  const [confirmando, setConfirmando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()

  function montar() {
    setErro(null)
    iniciar(async () => {
      const r = await criarRomaneio({
        veiculo_id: veiculoId,
        pedido_ids: pedidoIds,
        // Motorista e data ficam para a tela do romaneio: aqui a decisão é
        // "estes pedidos vão neste caminhão", e pedir mais campos agora
        // devolveria o formulário de cinco passos que esta tela existe para
        // eliminar.
        motorista_id: null,
        data_prevista: null,
        observacoes: '',
      })
      if (!r.ok) {
        setErro(r.erro ?? 'Não deu para montar a carga.')
        return
      }
      // Vai direto para a carga recém-criada: quem montou quer conferir a ordem
      // das paradas agora, não voltar para uma lista e procurá-la.
      router.push(`/painel/logistica/romaneios/${r.id}`)
    })
  }

  if (!confirmando) {
    return (
      <button
        type="button"
        onClick={() => setConfirmando(true)}
        className="rounded-lg bg-verde px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-verde-escuro"
      >
        Montar carga →
      </button>
    )
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {erro && <span className="text-xs font-semibold text-red-700">{erro}</span>}
      <span className="text-xs text-gray-600">
        {qtdPedidos} pedido{qtdPedidos > 1 ? 's' : ''} · {NUM.format(totalPeso)} kg no {veiculoNome}?
      </span>
      <Btn type="button" variante="fantasma" onClick={() => setConfirmando(false)} disabled={pendente} className="!px-2.5 !py-1 !text-xs">
        Não
      </Btn>
      <button
        type="button"
        onClick={montar}
        disabled={pendente}
        className={cls(
          'rounded-lg bg-verde px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-verde-escuro',
          pendente && 'opacity-50',
        )}
      >
        {pendente ? 'Montando…' : 'Montar'}
      </button>
    </div>
  )
}
