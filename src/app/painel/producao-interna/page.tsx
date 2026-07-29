// Produção › Produção interna — o que a fábrica precisa produzir PARA SI MESMA.
//
// ORIGEM (call, §8 do MELHORIAS_MAPA_MENTAL). Kaique descrevendo o processo atual:
//   "Toda semana tem que ir lá e fazer conferência de quantos blocos de EPS tem,
//    fazer a soma pra passar pra mim quanto falta comprar pra semana que vem."
//   "Preciso de 2.600 placas; tem só 1.000 em estoque, então tenho que comprar 2.000."
//
// Este relatório substitui essa contagem manual: sai da programação real do PCP.
//
// A NECESSIDADE não é recalculada aqui — vem do `consumo_calculado` que a própria
// geração da OP já gravou (mesma receita, mesma explosão). Recalcular por fora
// criaria uma segunda verdade que dia desanda.

import { redirect } from 'next/navigation'
import Link from 'next/link'
import { db, exigirTelaDaRota, fmtNum } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader, Select, Tabela, Td, Th, Vazio } from '@/components/ui'
import { deltaEstoque, type TipoMovimentacao } from '@/app/painel/estoque/apoio'
import { hojeSP } from '@/domain/kanban'
import { dataPorExtenso } from '@/domain/entrega'
import { montarPlanoInterno, type ConsumoDeOP } from '@/domain/producao-interna'

/** Janelas de programação. A fábrica fecha a semana seguinte toda quarta (call). */
const JANELAS = [7, 15, 30] as const
const JANELA_PADRAO = 7

/** O que interessa produzir internamente hoje: isolante (EPS/PIR). */
const CATEGORIAS_INTERNAS = ['ISOLANTE']

function somarDias(iso: string, n: number): string {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10)
}

interface OpRow {
  id: string
  status: string
  consumo_calculado: { material_id: string; qtd: number }[] | null
  pedido: { numero: number; data_prevista_pcp: string | null } | null
  op_itens: { item: { produto: { nome: string; tipo: string } | null } | null }[]
}

export default async function ProducaoInternaPage({
  searchParams,
}: {
  searchParams: Promise<{ dias?: string }>
}) {
  // try/catch obrigatório: sem ele o AcessoNegado sobe como erro e a pessoa vê
  // uma PÁGINA EM BRANCO em vez de "sem acesso" (achado testando com a vendedora).
  try {
    await exigirTelaDaRota('pcp')
  } catch {
    redirect('/sem-acesso')
  }
  const sp = await searchParams
  const hoje = hojeSP()

  const diasNum = Number(sp.dias)
  const janela = JANELAS.includes(diasNum as (typeof JANELAS)[number]) ? diasNum : JANELA_PADRAO
  const ate = somarDias(hoje, janela)

  const [rOps, rMateriais, rMovs] = await Promise.all([
    // Só o que está programado e ainda NÃO foi produzido: PENDENTE e EM_PRODUCAO.
    // Finalizado já consumiu o estoque — contar de novo inflaria a compra.
    db()
      .from('toledo_ordens_producao')
      .select(
        `id, status, consumo_calculado,
         pedido:pedido_id!inner(numero, data_prevista_pcp),
         op_itens:toledo_op_itens(item:toledo_itens_pedido(produto:toledo_produtos(nome, tipo)))`,
      )
      .in('status', ['PENDENTE', 'EM_PRODUCAO'])
      .not('pedido.data_prevista_pcp', 'is', null)
      .lte('pedido.data_prevista_pcp', ate),
    db().from('toledo_materiais').select('id, nome, categoria, unidade').in('categoria', CATEGORIAS_INTERNAS),
    db().from('toledo_movimentacao_estoque').select('material_id, tipo, qtd').limit(10000),
  ])

  const materiais = (rMateriais.data ?? []) as { id: string; nome: string; categoria: string; unidade: string }[]
  const infoMaterial = new Map(materiais.map((m) => [m.id, m]))

  // Saldo por material (mesma regra do módulo de estoque).
  const saldoPor = new Map<string, number>()
  for (const mv of (rMovs.data ?? []) as { material_id: string; tipo: string; qtd: number }[]) {
    if (!infoMaterial.has(mv.material_id)) continue
    saldoPor.set(
      mv.material_id,
      (saldoPor.get(mv.material_id) ?? 0) + deltaEstoque(mv.tipo as TipoMovimentacao, Number(mv.qtd)),
    )
  }

  // Consumo programado → só os materiais internos.
  const ops = (rOps.data ?? []) as unknown as OpRow[]
  const consumos: ConsumoDeOP[] = []
  let opsSemConsumo = 0
  for (const op of ops) {
    if (!op.consumo_calculado || op.consumo_calculado.length === 0) {
      opsSemConsumo += 1
      continue
    }
    const modelo = op.op_itens?.[0]?.item?.produto?.nome ?? 'Sem modelo'
    for (const c of op.consumo_calculado) {
      const info = infoMaterial.get(c.material_id)
      if (!info) continue
      consumos.push({ modelo, material_id: c.material_id, material: info.nome, qtd: Number(c.qtd) })
    }
  }

  const plano = montarPlanoInterno(
    consumos,
    [...saldoPor.entries()].map(([material_id, saldo]) => ({ material_id, saldo })),
  )

  const unidade = (id: string) => infoMaterial.get(id)?.unidade ?? ''

  return (
    <div>
      <PageHeader
        titulo="Produção interna"
        sub="O que a fábrica precisa cortar e comprar para dar conta da programação"
        acoes={
          <Link
            href="/painel/estoque"
            className="inline-block rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Ver estoque
          </Link>
        }
      />

      <Card className="mb-6 p-4">
        <form method="get" action="/painel/producao-interna" className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500">Programação de</span>
            <Select name="dias" defaultValue={String(janela)} className="w-48">
              {JANELAS.map((d) => (
                <option key={d} value={d}>
                  próximos {d} dias
                </option>
              ))}
            </Select>
          </label>
          <button
            type="submit"
            className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Atualizar
          </button>
          <p className="ml-auto text-sm text-gray-500">
            Entregas até <strong className="text-grafite">{dataPorExtenso(ate)}</strong> ·{' '}
            {ops.length} {ops.length === 1 ? 'ordem' : 'ordens'} de produção
          </p>
        </form>
      </Card>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Kpi titulo="Necessário" valor={fmtNum(plano.totalNecessario, 0)} sub="para a programação" />
        <Kpi
          titulo="Falta"
          valor={fmtNum(plano.totalFalta, 0)}
          sub="cortar ou comprar"
          v={plano.totalFalta > 0 ? 'vermelho' : 'verde'}
        />
        <Kpi titulo="Frentes de corte" valor={String(plano.grupos.length)} sub="modelos diferentes" />
      </div>

      {opsSemConsumo > 0 && (
        <Card className="mb-6 border-amber-300 bg-amber-50 p-4">
          <p className="text-sm text-amber-900">
            ⚠️ <strong>{opsSemConsumo} ordem(ns) sem consumo calculado</strong> — normalmente falta receita cadastrada
            para a variante. Essas não entraram na conta, então o número abaixo pode estar <em>subestimado</em>.
          </p>
        </Card>
      )}

      {/* Necessidade × estoque */}
      <Card className="mb-6 p-5">
        <h2 className="mb-1 font-bold text-grafite">O que falta</h2>
        <p className="mb-3 text-sm text-gray-500">
          Necessidade da programação contra o que já existe em estoque. É a conta que hoje é feita na mão toda semana.
        </p>
        {plano.linhas.length === 0 ? (
          <Vazio msg="Nenhum material interno na programação deste período." />
        ) : (
          <Tabela>
            <thead>
              <tr>
                <Th>Material</Th>
                <Th className="text-right">Necessário</Th>
                <Th className="text-right">Em estoque</Th>
                <Th className="text-right">Falta</Th>
                <Th>Situação</Th>
              </tr>
            </thead>
            <tbody>
              {plano.linhas.map((l) => (
                <tr key={l.material_id}>
                  <Td className="font-medium text-grafite">{l.material}</Td>
                  <Td className="tnum text-right text-gray-700">
                    {fmtNum(l.necessario, 0)} {unidade(l.material_id)}
                  </Td>
                  <Td className="tnum text-right text-gray-600">{fmtNum(l.em_estoque, 0)}</Td>
                  <Td className="tnum text-right font-bold text-grafite">
                    {l.falta > 0 ? fmtNum(l.falta, 0) : <span className="text-gray-300">—</span>}
                  </Td>
                  <Td>
                    {l.falta > 0 ? (
                      <Badge v="vermelho">comprar / cortar</Badge>
                    ) : (
                      <Badge v="verde">cobre · sobra {fmtNum(l.sobra, 0)}</Badge>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Tabela>
        )}
      </Card>

      {/* Ordem de corte por modelo */}
      <Card className="p-5">
        <h2 className="mb-1 font-bold text-grafite">Ordem de corte</h2>
        <p className="mb-4 text-sm text-gray-500">
          Agrupada por <strong>modelo</strong>, não por pedido: trocar de modelo obriga a desmontar a linha de fios e
          regular a máquina de novo. Corte cada bloco de uma vez.
        </p>
        {plano.grupos.length === 0 ? (
          <Vazio msg="Nada a cortar neste período." />
        ) : (
          <ol className="space-y-3">
            {plano.grupos.map((g, i) => (
              <li key={g.modelo} className="rounded-lg border border-gray-200 p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-bold text-grafite">
                    <span className="mr-2 text-gray-400">{i + 1}º</span>
                    {g.modelo}
                  </span>
                  <span className="tnum text-sm text-gray-500">{fmtNum(g.total, 0)} no total</span>
                </div>
                <ul className="mt-2 space-y-1">
                  {g.itens.map((it) => (
                    <li key={it.material_id} className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="text-gray-700">{it.material}</span>
                      <span className="tnum font-semibold text-grafite">
                        {fmtNum(it.qtd, 0)} {unidade(it.material_id)}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  )
}
