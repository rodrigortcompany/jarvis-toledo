// METAS — da empresa e de cada vendedora, no mesmo lugar.
//
// ORIGEM (Rodrigo, 04/08/2026): "metas poderiam ficar um card separado METAS. E
// daí dentro, meta de cada vendedora e meta geral da empresa."
//
// ⚠️ A tela mostra as DUAS e DENUNCIA a diferença. Meta da empresa e soma das
// individuais são números diferentes por natureza (é comum a da empresa ser
// maior, como colchão) — o problema não é divergirem, é divergirem sem ninguém
// perceber e cada painel contar uma história.

import Link from 'next/link'
import { db, fmtNum } from '@/lib/data'
import { Badge, Card, Input, Kpi, PageHeader, Tabela, Td, Th, Textarea, Vazio } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { guardComercial } from '@/app/painel/comercial/shared'
import { hojeSP } from '@/domain/kanban'
import { progressoMeta } from '@/domain/meta'
import { salvarMetaEmpresa, salvarMetaVendedora } from './actions'

const reais = (v: number) => `R$ ${fmtNum(v, 0)}`

export default async function MetasPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erro?: string }>
}) {
  await guardComercial()
  const sp = await searchParams
  const hoje = hojeSP()
  const mes = hoje.slice(0, 7)
  const mesInicioISO = `${mes}-01T00:00:00-03:00`

  const [{ data: perfis }, { data: comNegocio }, { data: configs }, { data: metaEmp }, { data: ganhos }] =
    await Promise.all([
      db().from('toledo_profiles').select('user_id, nome, papel, ativo').eq('ativo', true).order('nome'),
      db().from('toledo_negocios').select('vendedor_id').not('vendedor_id', 'is', null).limit(3000),
      db().from('toledo_vendedores').select('user_id, meta_mensal_valor'),
      db().from('toledo_metas_empresa').select('mes, valor, observacao').eq('mes', mes).maybeSingle(),
      db()
        .from('toledo_negocios')
        .select('vendedor_id, valor_estimado')
        .eq('etapa', 'VENDIDO')
        .gte('ganho_em', mesInicioISO),
    ])

  // Quem vende: papel `vendedor` MAIS quem já tem carteira (o Kaique é admin e
  // atende cliente — mesma regra da lista de Vendedoras e do filtro do painel).
  const temCarteira = new Set((comNegocio ?? []).map((n) => n.vendedor_id as string))
  const time = ((perfis ?? []) as { user_id: string; nome: string; papel: string }[]).filter(
    (p) => p.papel === 'vendedor' || temCarteira.has(p.user_id),
  )

  const metaPor = new Map<string, number>()
  for (const c of (configs ?? []) as { user_id: string; meta_mensal_valor: number | string | null }[]) {
    const v = Number(c.meta_mensal_valor)
    if (Number.isFinite(v) && v > 0) metaPor.set(c.user_id, v)
  }
  const ganhoPor = new Map<string, number>()
  for (const g of (ganhos ?? []) as { vendedor_id: string | null; valor_estimado: number | string | null }[]) {
    if (!g.vendedor_id) continue
    ganhoPor.set(g.vendedor_id, (ganhoPor.get(g.vendedor_id) ?? 0) + Number(g.valor_estimado ?? 0))
  }

  const somaIndividuais = time.reduce((a, p) => a + (metaPor.get(p.user_id) ?? 0), 0)
  const realizadoTime = time.reduce((a, p) => a + (ganhoPor.get(p.user_id) ?? 0), 0)
  const metaEmpresa = metaEmp?.valor != null ? Number(metaEmp.valor) : null
  const diferenca = metaEmpresa != null ? metaEmpresa - somaIndividuais : 0
  const progEmpresa = progressoMeta(metaEmpresa, realizadoTime, hoje)

  return (
    <div>
      <PageHeader
        titulo="Metas"
        sub={`Meta da empresa e de cada vendedora — ${mes}`}
        acoes={
          <Link
            href="/painel/comercial"
            className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            ← Voltar
          </Link>
        }
      />

      {sp.ok && <Card className="mb-4 border-green-300 bg-green-50 p-3 text-sm text-green-800">{sp.ok}</Card>}
      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi titulo="Meta da empresa" valor={metaEmpresa != null ? reais(metaEmpresa) : '—'} sub={mes} v="azul" />
        <Kpi titulo="Soma das vendedoras" valor={reais(somaIndividuais)} sub={`${time.length} pessoa(s)`} v="cinza" />
        <Kpi titulo="Realizado no mês" valor={reais(realizadoTime)} sub="negócios ganhos" v="verde" />
        <Kpi
          titulo="Da meta da empresa"
          valor={metaEmpresa != null ? `${fmtNum(progEmpresa.percentual, 1)}%` : '—'}
          sub={metaEmpresa != null ? `${fmtNum(progEmpresa.ritmoEsperado * 100, 0)}% do mês corrido` : 'defina abaixo'}
          v={progEmpresa.noRitmo ? 'verde' : 'amarelo'}
        />
      </div>

      {/* A divergência é informação, não erro — mas precisa estar à vista. */}
      {metaEmpresa != null && Math.abs(diferenca) > 0.5 && (
        <Card
          className={`mb-6 p-3 text-sm ${diferenca > 0 ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-blue-300 bg-blue-50 text-blue-900'}`}
        >
          {diferenca > 0 ? (
            <>
              A meta da empresa é <strong>{reais(diferenca)}</strong> MAIOR que a soma das individuais. Ou seja: mesmo
              todas as vendedoras batendo a meta delas, a empresa fecha em{' '}
              <strong>{fmtNum((somaIndividuais / metaEmpresa) * 100, 0)}%</strong>. Se for proposital (colchão), tudo
              bem — só não pode ser surpresa no fim do mês.
            </>
          ) : (
            <>
              A soma das metas individuais passa a da empresa em <strong>{reais(Math.abs(diferenca))}</strong>. O time
              bate a meta da empresa antes de todas baterem a delas.
            </>
          )}
        </Card>
      )}

      {/* Meta da empresa */}
      <Card className="mb-6 p-4">
        <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-gray-500">Meta da empresa · {mes}</h2>
        <p className="mb-3 text-xs text-gray-500">
          É a meta do mês corrente. Guardamos por mês para dar para olhar depois quanto foi pedido × quanto saiu.
        </p>
        <form action={salvarMetaEmpresa} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="mes" value={mes} />
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500">Valor (R$)</span>
            <Input name="valor" defaultValue={metaEmpresa != null ? String(metaEmpresa) : ''} inputMode="decimal" className="!w-44" />
          </label>
          <label className="block flex-1 min-w-56">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500">
              Observação (opcional)
            </span>
            <Textarea name="observacao" rows={1} defaultValue={metaEmp?.observacao ?? ''} />
          </label>
          <BtnSubmit pendingText="Salvando…">Salvar meta da empresa</BtnSubmit>
        </form>
      </Card>

      {/* Meta de cada vendedora */}
      <Card className="p-4">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">Meta de cada vendedora</h2>
        {time.length === 0 ? (
          <Vazio msg="Ninguém com carteira ainda." />
        ) : (
          <Tabela>
            <thead>
              <tr>
                <Th>Vendedora</Th>
                <Th className="text-right">Meta mensal</Th>
                <Th className="text-right">Realizado</Th>
                <Th>Progresso</Th>
              </tr>
            </thead>
            <tbody>
              {time.map((p) => {
                const meta = metaPor.get(p.user_id) ?? null
                const feito = ganhoPor.get(p.user_id) ?? 0
                const prog = progressoMeta(meta, feito, hoje)
                return (
                  <tr key={p.user_id} className="hover:bg-gray-50">
                    <Td className="font-medium">
                      {p.nome}
                      {p.papel !== 'vendedor' && <Badge v="cinza" className="ml-2">{p.papel}</Badge>}
                    </Td>
                    <Td>
                      <form action={salvarMetaVendedora} className="flex items-center justify-end gap-2">
                        <input type="hidden" name="user_id" value={p.user_id} />
                        <span className="text-sm text-gray-400">R$</span>
                        <Input
                          name="meta"
                          defaultValue={meta != null ? String(meta) : ''}
                          inputMode="decimal"
                          className="!w-32 text-right"
                        />
                        <BtnSubmit variante="fantasma" className="!py-1 text-xs" pendingText="…">
                          Salvar
                        </BtnSubmit>
                      </form>
                    </Td>
                    <Td className="text-right tnum">{reais(feito)}</Td>
                    <Td>
                      {meta == null ? (
                        <span className="text-xs text-gray-400">sem meta</span>
                      ) : (
                        <div className="min-w-32">
                          <div className="mb-1 flex justify-between text-[11px] text-gray-500">
                            <span>{fmtNum(prog.percentual, 1)}%</span>
                            <span>{prog.noRitmo ? 'no ritmo' : 'atrás'}</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                            <div
                              className={prog.percentual >= 100 ? 'h-full bg-verde' : prog.noRitmo ? 'h-full bg-blue-400' : 'h-full bg-amber-400'}
                              style={{ width: `${Math.min(100, Math.max(0, prog.percentual))}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </Tabela>
        )}
        <p className="mt-3 text-xs text-gray-400">
          Realizado = negócios GANHOS no mês. É o número que a vendedora reconhece como &quot;o que eu vendi&quot;.
        </p>
      </Card>
    </div>
  )
}
