// Comercial → Vendedoras (lista). Junta o LOGIN (toledo_profiles papel='vendedor')
// com a CONFIG comercial (toledo_vendedores) e um retrato da carteira: nº de
// clientes, negócios abertos e vendidos. Gestão apenas (admin + pcp).

import Link from 'next/link'
import { db, fmtNum } from '@/lib/data'
import { Badge, Card, Kpi, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { guardComercial } from '@/app/painel/comercial/shared'
import type { CadenciaRow, VendedorConfigRow } from '@/app/painel/comercial/tipos'
import { semRamal } from '@/domain/ligacao'

interface ProfileVendedora {
  user_id: string
  nome: string
  ativo: boolean
}

export default async function VendedorasPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardComercial()
  const sp = await searchParams

  // QUEM APARECE AQUI: papel `vendedor` MAIS quem já tem negócio na carteira.
  //
  // ORIGEM (Rodrigo, 04/08/2026): "não tem opção da META MENSAL". O campo sempre
  // existiu no formulário — o que faltava era ELE aparecer na lista: Kaique é
  // `admin` e atende cliente, então filtrar só por papel = vendedor escondia
  // dele a própria meta. Mesma correção já feita no filtro do painel comercial.
  const [{ data: perfis, error }, { data: comNegocio }] = await Promise.all([
    db()
      .from('toledo_profiles')
      .select('user_id, nome, ativo, papel')
      .order('ativo', { ascending: false })
      .order('nome'),
    db().from('toledo_negocios').select('vendedor_id').not('vendedor_id', 'is', null).limit(3000),
  ])
  if (error) throw new Error(`Erro ao carregar as vendedoras: ${error.message}`)
  const temCarteira = new Set((comNegocio ?? []).map((n) => n.vendedor_id as string))
  const vendedoras = ((perfis ?? []) as unknown as (ProfileVendedora & { papel: string })[]).filter(
    (v) => v.papel === 'vendedor' || temCarteira.has(v.user_id),
  ) as unknown as ProfileVendedora[]
  const ids = vendedoras.map((v) => v.user_id)

  // Config + catálogo de cadências (um por vendedora / catálogo pequeno).
  const [configsRes, cadenciasRes] = await Promise.all([
    ids.length ? db().from('toledo_vendedores').select('*').in('user_id', ids) : Promise.resolve({ data: [] as unknown[] }),
    db().from('toledo_cadencias').select('id, nome, descricao, ativo, tipo_funil, padrao'),
  ])
  const configPorId = new Map<string, VendedorConfigRow>(
    ((configsRes.data ?? []) as unknown as VendedorConfigRow[]).map((c) => [c.user_id, c]),
  )
  const cadenciaPorId = new Map<string, CadenciaRow>(
    ((cadenciasRes.data ?? []) as unknown as CadenciaRow[]).map((c) => [c.id, c]),
  )

  // Carteira/funil por vendedora via COUNT (head:true) — não depende de trazer todas
  // as linhas (foge do teto de 1000 do PostgREST) e usa "vendido = etapa VENDIDO",
  // a mesma definição da tela de detalhe.
  const metricas = await Promise.all(
    vendedoras.map(async (v) => {
      const [cli, ab, vd] = await Promise.all([
        db().from('toledo_clientes').select('id', { count: 'exact', head: true }).eq('vendedor_dono_id', v.user_id),
        db().from('toledo_negocios').select('id', { count: 'exact', head: true }).eq('vendedor_id', v.user_id).not('etapa', 'in', '(VENDIDO,PERDIDO)'),
        db().from('toledo_negocios').select('id', { count: 'exact', head: true }).eq('vendedor_id', v.user_id).eq('etapa', 'VENDIDO'),
      ])
      return { id: v.user_id, clientes: cli.count ?? 0, abertos: ab.count ?? 0, vendidos: vd.count ?? 0 }
    }),
  )
  const metricaPorId = new Map(metricas.map((m) => [m.id, m]))

  const comMeta = vendedoras.filter((v) => {
    const c = configPorId.get(v.user_id)
    return c?.meta_mensal_valor != null || c?.meta_mensal_m2 != null
  }).length

  // Quem não consegue ligar. A regra é do domínio (`semRamal`) para a tela e a
  // action não discordarem sobre o que é "sem ramal" — string com espaço em
  // branco conta como vazia nos dois lados.
  const faltamRamal = semRamal(
    vendedoras.map((v) => ({ user_id: v.user_id, ramal_api4com: configPorId.get(v.user_id)?.ramal_api4com })),
  )
  const faltaRamal = new Set(faltamRamal)

  return (
    <div>
      <PageHeader titulo="Vendedoras" sub="Metas, alçada de desconto, carteira e cadência de follow-up de cada vendedora" />

      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}
      {sp.ok && <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>}

      {/* 🔴 Quem está sem ramal NÃO consegue ligar — e descobria isso clicando
          em "Ligar" com o cliente na linha. A tela passa a cobrar o cadastro.
          O ramal é individual de propósito: a central toca NELE antes de discar,
          então ramal compartilhado faria tocar o telefone da pessoa errada. */}
      {faltamRamal.length > 0 && (
        <Card className="mb-4 border-l-4 border-l-red-500 p-3 text-sm">
          <span className="font-semibold text-red-700">
            {faltamRamal.length} {faltamRamal.length === 1 ? 'vendedora está' : 'vendedoras estão'} sem ramal
          </span>
          <span className="text-gray-700">
            {' '}— {faltamRamal.length === 1 ? 'ela não consegue' : 'elas não conseguem'} ligar pelo sistema. Crie o
            ramal na API4COM e preencha em Configurar.
          </span>
        </Card>
      )}

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Kpi titulo="Vendedoras" valor={String(vendedoras.length)} sub="com papel Vendedor" />
        <Kpi titulo="Com meta definida" valor={String(comMeta)} sub="meta mensal cadastrada" v="verde" />
        <Kpi
          titulo="Podem ligar"
          valor={`${vendedoras.length - faltamRamal.length}/${vendedoras.length}`}
          sub="com ramal na central"
          v={faltamRamal.length > 0 ? 'vermelho' : 'verde'}
        />
      </div>

      {vendedoras.length === 0 ? (
        <Card>
          <Vazio msg="Ninguém com carteira ainda. Crie o acesso em Equipe (papel Vendedor) — ou atribua um lead a alguém — e volte aqui para configurar metas e alçada." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Vendedora</Th>
              <Th>Meta (R$)</Th>
              <Th>Alçada</Th>
              <Th>Ramal</Th>
              <Th>Carteira</Th>
              <Th>Funil</Th>
              <Th>Cadência</Th>
              <Th className="text-right">Ação</Th>
            </tr>
          </thead>
          <tbody>
            {vendedoras.map((v) => {
              const cfg = configPorId.get(v.user_id)
              const cad = cfg?.cadencia_id ? cadenciaPorId.get(cfg.cadencia_id) : null
              const m = metricaPorId.get(v.user_id)
              const clientes = m?.clientes ?? 0
              const abertos = m?.abertos ?? 0
              const vendidos = m?.vendidos ?? 0
              const metaValor = cfg?.meta_mensal_valor != null ? Number(cfg.meta_mensal_valor) : null
              const alcadaPct = cfg?.alcada_desconto_pct != null ? Number(cfg.alcada_desconto_pct) : 0
              return (
                <tr key={v.user_id} className={v.ativo ? '' : 'opacity-60'}>
                  <Td className="font-medium text-grafite">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>{v.nome}</span>
                      {cfg?.apelido && <span className="text-xs text-gray-400">“{cfg.apelido}”</span>}
                      {!v.ativo && <Badge v="cinza">Inativa</Badge>}
                    </div>
                  </Td>
                  <Td className="tnum">{metaValor != null ? `R$ ${fmtNum(metaValor, 0)}` : <span className="text-gray-400">—</span>}</Td>
                  <Td className="tnum">{alcadaPct > 0 ? `${fmtNum(alcadaPct, 0)}%` : <span className="text-gray-400">0%</span>}</Td>
                  <Td className="tnum">
                    {faltaRamal.has(v.user_id) ? (
                      // Vermelho, não "—": traço lê-se como "não se aplica", e
                      // aqui se aplica muito — é a pessoa que não liga.
                      <span className="font-semibold text-red-700" title="Sem ramal na central: não consegue ligar pelo sistema.">
                        sem ramal
                      </span>
                    ) : (
                      <span className="text-grafite">{cfg?.ramal_api4com}</span>
                    )}
                  </Td>
                  <Td className="tnum">{clientes} {clientes === 1 ? 'cliente' : 'clientes'}</Td>
                  <Td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge v="azul">{abertos} abertos</Badge>
                      <Badge v="verde">{vendidos} vendidos</Badge>
                    </div>
                  </Td>
                  <Td>
                    {cad ? (
                      <span className="text-grafite">{cad.nome}</span>
                    ) : (
                      <span className="text-gray-400">Padrão global</span>
                    )}
                  </Td>
                  <Td className="text-right">
                    <Link
                      href={`/painel/comercial/vendedores/${v.user_id}`}
                      className="inline-block rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
                    >
                      Configurar
                    </Link>
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Tabela>
      )}

      <p className="mt-4 text-xs text-gray-400">
        A carteira vem dos clientes com dono e dos negócios do CRM. Para criar ou desativar o login de uma vendedora, use{' '}
        <Link href="/painel/equipe" className="text-verde-escuro underline">Equipe</Link>.
      </p>
    </div>
  )
}
