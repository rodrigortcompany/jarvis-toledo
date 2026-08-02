// Configurações → Log — "LOG DE TUDO, QUEM ALTEROU, QUEM FEZ, ETC" (mapa mental 9.1).
//
// A tabela `toledo_auditoria` grava desde a migration 001; o que faltava era poder
// CONSULTAR. Esta tela é a consulta — e é a mesma fonte que o Luís lê para
// responder "quem criou o pedido 10007?".
//
// ADMIN-ONLY: auditoria completa mostra o que cada pessoa fez. Não é tela de
// operação, é tela de dono.

import { redirect } from 'next/navigation'
import { db, exigirTelaDaRota, fmtData } from '@/lib/data'
import { Badge, Card, Input, PageHeader, Select, Tabela, Td, Th, Vazio, type BadgeVariante } from '@/components/ui'
import { AREAS, areaDaAcao, descreverMudanca, rotuloAcao, type AreaAuditoria } from '@/domain/auditoria'

const POR_PAGINA = 100
/**
 * Janela lida do banco quando há filtro de ÁREA (que só existe em memória).
 * Grande o bastante para o uso real do log e limitada de propósito — sem teto,
 * escolher uma área faria a tela puxar a auditoria inteira.
 */
const JANELA_AREA = 3000

const COR_AREA: Record<AreaAuditoria, BadgeVariante> = {
  COMERCIAL: 'roxo',
  PEDIDOS: 'azul',
  FINANCEIRO: 'verde',
  PRODUCAO: 'amarelo',
  LOGISTICA: 'azul',
  ESTOQUE: 'cinza',
  OUTRO: 'cinza',
}

interface LinhaLog {
  id: string
  usuario_id: string | null
  acao: string
  entidade: string
  entidade_id: string | null
  antes: unknown
  depois: unknown
  ts: string
}

export default async function LogPage({
  searchParams,
}: {
  searchParams: Promise<{ area?: string; usuario?: string; busca?: string; de?: string; ate?: string; pagina?: string }>
}) {
  // ADMIN-ONLY. ⚠️ Precisa ser exigirPapel('admin'): sem argumento, a checagem
  // é desligada (`papeis.length > 0`) e QUALQUER usuário logado entraria.
  //
  // O try/catch não é decoração: sem ele o AcessoNegado sobe como erro e a pessoa
  // vê uma PÁGINA EM BRANCO em vez de "sem acesso". Descoberto testando com a
  // vendedora — o dado não vazava, mas ela ficava sem entender o que aconteceu.
  try {
    await exigirTelaDaRota('admin')
  } catch {
    redirect('/sem-acesso')
  }
  const sp = await searchParams

  const pagina = Math.max(1, Number(sp.pagina) || 1)
  const busca = (sp.busca ?? '').trim()
  const areaFiltro = AREAS.some((a) => a.valor === sp.area) ? (sp.area as AreaAuditoria) : null

  let q = db()
    .from('toledo_auditoria')
    .select('id, usuario_id, acao, entidade, entidade_id, antes, depois, ts', { count: 'exact' })
    .order('ts', { ascending: false })
  if (sp.usuario) q = q.eq('usuario_id', sp.usuario)
  if (sp.de) q = q.gte('ts', `${sp.de}T00:00:00-03:00`)
  if (sp.ate) q = q.lte('ts', `${sp.ate}T23:59:59-03:00`)
  if (busca) q = q.or(`acao.ilike.%${busca}%,entidade.ilike.%${busca}%`)

  // ⚠️ A ÁREA é derivada da ação (regra pura), então o banco não sabe filtrar
  // por ela. Antes o filtro rodava DEPOIS do range() de paginação: a página 1
  // podia vir vazia com registros nas seguintes, e o total ignorava o filtro.
  // Com área escolhida, paginamos EM MEMÓRIA sobre uma janela maior.
  const filtrandoArea = areaFiltro != null
  const [{ data, count, error }, { data: pessoas }] = await Promise.all([
    filtrandoArea ? q.limit(JANELA_AREA) : q.range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1),
    db().from('toledo_profiles').select('user_id, nome').order('nome'),
  ])
  if (error) throw new Error(`Erro ao carregar o log: ${error.message}`)

  const nomePorId = new Map((pessoas ?? []).map((p) => [p.user_id as string, p.nome as string]))
  const todas = (data ?? []) as unknown as LinhaLog[]
  const daArea = filtrandoArea ? todas.filter((l) => areaDaAcao(l.acao, l.entidade) === areaFiltro) : todas
  const linhas = filtrandoArea ? daArea.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA) : daArea

  const total = filtrandoArea ? daArea.length : count ?? 0
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA))
  const qs = (p: number) => {
    const u = new URLSearchParams()
    if (sp.area) u.set('area', sp.area)
    if (sp.usuario) u.set('usuario', sp.usuario)
    if (busca) u.set('busca', busca)
    if (sp.de) u.set('de', sp.de)
    if (sp.ate) u.set('ate', sp.ate)
    u.set('pagina', String(p))
    return `?${u.toString()}`
  }

  return (
    <div>
      <PageHeader
        titulo="Log do sistema"
        sub="Tudo que foi feito, por quem e quando. Registro completo, sem apagar."
      />

      <Card className="mb-6 p-4">
        <form method="get" action="/painel/log" className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500">Área</span>
            <Select name="area" defaultValue={sp.area ?? ''} className="w-44">
              <option value="">Todas as áreas</option>
              {AREAS.map((a) => (
                <option key={a.valor} value={a.valor}>
                  {a.rotulo}
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500">Quem</span>
            <Select name="usuario" defaultValue={sp.usuario ?? ''} className="w-52">
              <option value="">Todo mundo</option>
              {(pessoas ?? []).map((p) => (
                <option key={p.user_id as string} value={p.user_id as string}>
                  {p.nome as string}
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500">De</span>
            <input
              type="date"
              name="de"
              defaultValue={sp.de ?? ''}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-verde focus:outline-none focus:ring-1 focus:ring-verde"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500">Até</span>
            <input
              type="date"
              name="ate"
              defaultValue={sp.ate ?? ''}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-verde focus:outline-none focus:ring-1 focus:ring-verde"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500">Buscar</span>
            <Input name="busca" defaultValue={busca} placeholder="ação ou entidade" className="w-52" />
          </label>
          <button
            type="submit"
            className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Filtrar
          </button>
          <a
            href="/painel/log"
            className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Limpar
          </a>
        </form>
      </Card>

      <p className="mb-2 text-xs text-gray-500">
        {total} registro{total === 1 ? '' : 's'}
        {areaFiltro && ` · ${linhas.length} nesta área, nesta página`}
        {totalPaginas > 1 && ` · página ${pagina} de ${totalPaginas}`}
      </p>

      {linhas.length === 0 ? (
        <Card>
          <Vazio msg="Nenhum registro com esses filtros." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th className="w-40">Quando</Th>
              <Th className="w-44">Usuário</Th>
              <Th className="w-28">Área</Th>
              <Th>O que aconteceu</Th>
              <Th>Mudança</Th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const area = areaDaAcao(l.acao, l.entidade)
              const mudancas = descreverMudanca(l.antes, l.depois)
              return (
                <tr key={l.id}>
                  <Td className="tnum whitespace-nowrap text-gray-500">{fmtData(l.ts, true)}</Td>
                  <Td className="font-semibold text-grafite">
                    {l.usuario_id ? (
                      (nomePorId.get(l.usuario_id) ?? 'Desconhecido')
                    ) : (
                      <span className="font-normal text-gray-400">Sistema</span>
                    )}
                  </Td>
                  <Td>
                    <Badge v={COR_AREA[area]}>{AREAS.find((a) => a.valor === area)?.rotulo ?? area}</Badge>
                  </Td>
                  <Td>
                    <span className="text-grafite">{rotuloAcao(l.acao)}</span>
                    <span className="ml-1 text-xs text-gray-400">({l.entidade})</span>
                  </Td>
                  <Td>
                    {mudancas.length === 0 ? (
                      <span className="text-gray-300">—</span>
                    ) : (
                      <ul className="space-y-0.5 text-xs text-gray-600">
                        {mudancas.map((m, i) => (
                          <li key={i}>{m}</li>
                        ))}
                      </ul>
                    )}
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Tabela>
      )}

      {totalPaginas > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <a
            href={qs(Math.max(1, pagina - 1))}
            aria-disabled={pagina === 1}
            className={`rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold transition ${pagina === 1 ? 'pointer-events-none opacity-40' : 'text-gray-700 hover:bg-gray-50'}`}
          >
            ← Anteriores
          </a>
          <span className="text-sm text-gray-500">
            {pagina} / {totalPaginas}
          </span>
          <a
            href={qs(Math.min(totalPaginas, pagina + 1))}
            aria-disabled={pagina >= totalPaginas}
            className={`rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold transition ${pagina >= totalPaginas ? 'pointer-events-none opacity-40' : 'text-gray-700 hover:bg-gray-50'}`}
          >
            Próximos →
          </a>
        </div>
      )}

      <p className="mt-4 text-xs text-gray-400">
        Ações registradas: {[...new Set(todas.map((l) => rotuloAcao(l.acao)))].length} tipos diferentes nesta página.
      </p>
    </div>
  )
}
