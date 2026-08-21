// A TELA QUE FALTAVA ENTRE A PRODUÇÃO E O CAMINHÃO.
//
// Rodrigo, 19/08/2026: "quando finaliza a produção ele dá como finalizado e não
// tá indo pra lugar nenhum de romaneio. Precisa ter algum lugar em logística que
// a gente consiga organizar melhor o carregamento, e selecionar o caminhão."
//
// O sistema já sabia a resposta e não a mostrava: o veículo é escolhido no PCP
// ao programar a produção. O que faltava era a pergunta de uma linha — **o que
// está pronto, e quem leva?** — e um caminho de um clique até a carga montada,
// no lugar dos cinco passos de Romaneios › Novo romaneio › caçar o número numa
// lista plana.
//
// Ver `domain/carregamento` para por que agrupar por caminhão não é cosmética.

import Link from 'next/link'
import { Badge, Card, PageHeader, Vazio } from '@/components/ui'
import { db } from '@/lib/data'
import { guardLogistica } from '@/app/painel/logistica/shared'
import { listarPedidosProntos } from '@/app/painel/logistica/dados'
import { agruparPorVeiculo, excedeCapacidade } from '@/domain/carregamento'
import { MontarCargaDoVeiculo } from './montar-carga'

export const dynamic = 'force-dynamic'

const NUM = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmt = (n: number) => NUM.format(Number.isFinite(n) ? n : 0)

/** 'yyyy-mm-dd' → 'sex 28/08'. Sem `new Date()`, que muda de dia por fuso. */
function dataCurta(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dias = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
  const semana = dias[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return `${semana} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`
}

export default async function CarregamentoPage() {
  await guardLogistica()

  const prontos = await listarPedidosProntos()
  const grupos = agruparPorVeiculo(
    prontos.map((p) => ({
      id: p.id,
      numero: p.numero,
      cliente: p.cliente,
      cidade: p.cidade,
      peso_kg: p.peso_kg,
      area_m2: p.area_m2,
      previsao_entrega: p.previsao_entrega,
      partes: p.partes,
      veiculoId: p.veiculoId,
      veiculoNome: p.veiculoNome,
    })),
  )
  const capacidadePorVeiculo = new Map(prontos.filter((p) => p.veiculoId).map((p) => [p.veiculoId!, p.veiculoCapacidadeKg]))
  const totalPedidos = prontos.length

  // 🔴 VAZIO TEM QUE DIZER ONDE AS COISAS ESTÃO (Rodrigo, 21/08/2026: "esses
  // pedidos no PCP estão finalizados e não estão mostrando no carregamento").
  //
  // Estava CERTO — o pedido dele já tinha ido para um romaneio, e a lista de
  // carregamento exclui quem já está em carga. Mas a tela dizia "tudo que a
  // produção finalizou já está em algum romaneio", que é verdade literal e não
  // ajuda ninguém: quem acabou de ver dois cards FINALIZADO no PCP conclui que
  // o sistema perdeu o pedido.
  //
  // Vazio que não diz para onde olhar é indistinguível de vazio quebrado. Aqui
  // ele passa a mostrar as cargas em aberto, com o número dos pedidos.
  const { data: emCargaRaw } = await db()
    .from('toledo_romaneio_pedidos')
    .select('romaneio_id, pedido:pedido_id(numero), romaneio:romaneio_id(id, status, veiculo:veiculo_id(identificacao))')
    .limit(200)
  const emCarga = new Map<string, { id: string; status: string; veiculo: string | null; pedidos: number[] }>()
  for (const r of (emCargaRaw ?? []) as unknown as {
    romaneio_id: string
    pedido: { numero: number } | null
    romaneio: { id: string; status: string; veiculo: { identificacao: string } | null } | null
  }[]) {
    if (!r.romaneio || r.romaneio.status === 'ENTREGUE' || r.romaneio.status === 'CANCELADO') continue
    const atual = emCarga.get(r.romaneio_id) ?? {
      id: r.romaneio.id,
      status: r.romaneio.status,
      veiculo: r.romaneio.veiculo?.identificacao ?? null,
      pedidos: [],
    }
    if (r.pedido?.numero) atual.pedidos.push(r.pedido.numero)
    emCarga.set(r.romaneio_id, atual)
  }
  const cargasAbertas = [...emCarga.values()]

  return (
    <div>
      <PageHeader
        titulo="Carregamento"
        sub="O que saiu da produção, agrupado pelo caminhão que vai levar"
        acoes={
          <Link
            href="/painel/logistica/romaneios"
            className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Ver romaneios
          </Link>
        }
      />

      {totalPedidos === 0 ? (
        <Card className="p-0">
          {cargasAbertas.length === 0 ? (
            <Vazio msg="Nada esperando carregamento — a produção ainda não finalizou nenhum pedido inteiro." />
          ) : (
            <div className="p-4">
              <p className="text-sm text-gray-600">
                Nada <strong>esperando</strong> carregamento: o que a produção finalizou já foi para carga.
              </p>
              <ul className="mt-3 divide-y divide-gray-100 rounded-lg border border-gray-200">
                {cargasAbertas.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
                    <Link href={`/painel/logistica/romaneios/${c.id}`} className="font-semibold text-verde-escuro hover:underline">
                      {c.veiculo ?? 'Carga sem veículo'}
                    </Link>
                    <Badge v={c.status === 'MONTANDO' ? 'cinza' : 'amarelo'}>
                      {c.status === 'MONTANDO' ? 'Separação' : c.status === 'CARREGANDO' ? 'Carregamento' : c.status}
                    </Badge>
                    <span className="text-gray-600">
                      Pedido{c.pedidos.length > 1 ? 's' : ''} {c.pedidos.sort((a, b) => a - b).join(', ')}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      ) : (
        <div className="space-y-4">
          {grupos.map((g) => {
            const capacidade = g.veiculoId ? capacidadePorVeiculo.get(g.veiculoId) ?? null : null
            const passou = excedeCapacidade(g.totalPeso, capacidade)
            const semCaminhao = !g.veiculoId

            return (
              <Card key={g.veiculoId ?? '__sem__'} className="overflow-hidden p-0">
                <div
                  className={
                    semCaminhao
                      ? 'flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-amber-50/70 px-4 py-3'
                      : 'flex flex-wrap items-center justify-between gap-3 border-b border-gray-200/80 bg-gray-50/70 px-4 py-3'
                  }
                >
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-grafite">
                      {semCaminhao ? (
                        <>
                          <span className="text-amber-900">Sem caminhão definido</span>
                          {/* Pendência, não carga: pedido pronto sem veículo é
                              trabalho de alguém, e some do pátio se a tela não
                              mostrar. */}
                          <Badge v="amarelo">defina no PCP para montar a carga</Badge>
                        </>
                      ) : (
                        <>
                          <span aria-hidden>🚚</span>
                          {g.veiculoNome ?? 'Caminhão'}
                        </>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-gray-500 tnum">
                      {g.pedidos.length} pedido{g.pedidos.length > 1 ? 's' : ''} · {fmt(g.totalArea)} m² ·{' '}
                      {fmt(g.totalPeso)} kg
                      {g.entregaMaisProxima && <> · 1ª entrega {dataCurta(g.entregaMaisProxima)}</>}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Só fala de capacidade quando ela está cadastrada — ver
                        `excedeCapacidade`. Veredito inventado manda carregar e o
                        problema aparece com o caminhão cheio. */}
                    {passou === true && (
                      <Badge v="vermelho" className="ring-1 ring-inset ring-red-300">
                        passa da capacidade ({fmt(capacidade ?? 0)} kg)
                      </Badge>
                    )}
                    {!semCaminhao && (
                      <MontarCargaDoVeiculo
                        veiculoId={g.veiculoId!}
                        veiculoNome={g.veiculoNome ?? 'Caminhão'}
                        pedidoIds={g.pedidos.map((p) => p.id)}
                        totalPeso={g.totalPeso}
                        qtdPedidos={g.pedidos.length}
                      />
                    )}
                  </div>
                </div>

                <ul className="divide-y divide-gray-100">
                  {g.pedidos.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                      <Link
                        href={`/painel/pedidos/${p.id}`}
                        className="text-sm font-bold text-grafite hover:text-verde-escuro hover:underline"
                      >
                        Pedido {p.numero}
                      </Link>
                      {/* O mesmo aviso vermelho do PCP e do romaneio: pedido
                          partido carregado pela metade vira segunda viagem por
                          conta da fábrica. */}
                      {p.partes > 1 && (
                        <Badge v="vermelho" className="whitespace-nowrap ring-1 ring-inset ring-red-300">
                          são {p.partes} lotes
                        </Badge>
                      )}
                      <span className="min-w-0 flex-1 truncate text-sm text-gray-700">
                        {p.cliente}
                        {p.cidade && <span className="text-gray-400"> · {p.cidade}</span>}
                      </span>
                      {p.previsao_entrega && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-700">
                          entrega {dataCurta(p.previsao_entrega)}
                        </span>
                      )}
                      <span className="text-right text-xs text-gray-500 tnum">
                        {fmt(p.area_m2)} m² · {fmt(p.peso_kg)} kg
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
