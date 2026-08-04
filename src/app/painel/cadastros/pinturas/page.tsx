// PINTURA ELETROSTÁTICA — preço por metro de cada cor, editável.
//
// ORIGEM (Rodrigo, 04/08/2026): "está faltando cadastro das Pinturas
// Eletrostáticas (pra ele conseguir alterar valor quando tiver aumento)".
//
// As 15 cores já existiam em toledo_cores (tipo ELETROSTATICA) e já eram
// cobradas no orçamento — só não havia por onde mexer no preço sem SQL.

import Link from 'next/link'
import { db, fmtNum } from '@/lib/data'
import { Badge, Card, Input, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { guardCadastros } from '@/app/painel/cadastros/shared'
import { alternarPintura, reajustarTodasPinturas, salvarPrecoPintura } from './actions'

interface CorRow {
  nome: string
  preco_adicional_m2: number | string | null
  ordem: number | null
  ativo: boolean
}

export default async function PinturasPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erro?: string }>
}) {
  await guardCadastros()
  const sp = await searchParams

  const { data } = await db()
    .from('toledo_cores')
    .select('nome, preco_adicional_m2, ordem, ativo')
    .eq('tipo', 'ELETROSTATICA')
    .order('ordem')
    .order('nome')
  const cores = (data ?? []) as CorRow[]
  const ativas = cores.filter((c) => c.ativo)
  const semPreco = ativas.filter((c) => !(Number(c.preco_adicional_m2) > 0))

  return (
    <div>
      <PageHeader
        titulo="Pintura eletrostática"
        sub="Preço por METRO de cada cor — some ao valor da telha, por face pintada"
        acoes={
          <Link
            href="/painel/cadastros"
            className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            ← Cadastros
          </Link>
        }
      />

      {sp.ok && <Card className="mb-4 border-green-300 bg-green-50 p-3 text-sm text-green-800">{sp.ok}</Card>}
      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}

      {/* Cor ativa SEM preço não aparece na venda (a cascata filtra preço > 0).
          Denunciar é melhor que deixar a vendedora procurar uma cor que sumiu. */}
      {semPreco.length > 0 && (
        <Card className="mb-4 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          ⚠️ {semPreco.length} cor(es) ativa(s) sem preço não aparecem na venda:{' '}
          <strong>{semPreco.map((c) => c.nome).join(', ')}</strong>. Cobrar zero seria pintar de graça.
        </Card>
      )}

      {/* Reajuste em lote — "quando tiver aumento" costuma valer para todas. */}
      <Card className="mb-6 p-4">
        <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-gray-500">Reajuste geral</h2>
        <p className="mb-3 text-xs text-gray-500">
          Aplica o percentual em todas as cores ativas de uma vez. Editar 15 preços à mão é como uma cor fica para
          trás e passa a vender no prejuízo sem ninguém notar.
        </p>
        <form action={reajustarTodasPinturas} className="flex flex-wrap items-center gap-2">
          <Input name="pct" placeholder="ex.: 8" inputMode="decimal" className="!w-28" />
          <span className="text-sm text-gray-500">% de aumento</span>
          <BtnSubmit variante="secundario" pendingText="Aplicando…">
            Aplicar em todas
          </BtnSubmit>
        </form>
      </Card>

      {cores.length === 0 ? (
        <Card>
          <Vazio msg="Nenhuma cor de pintura eletrostática cadastrada." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Cor</Th>
              <Th className="text-right">R$ / metro</Th>
              <Th>Situação</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {cores.map((c) => (
              <tr key={c.nome} className={c.ativo ? 'hover:bg-gray-50' : 'opacity-60'}>
                <Td className="font-medium">{c.nome}</Td>
                <Td>
                  <form action={salvarPrecoPintura} className="flex items-center justify-end gap-2">
                    <input type="hidden" name="nome" value={c.nome} />
                    <span className="text-sm text-gray-400">R$</span>
                    <Input
                      name="preco"
                      defaultValue={c.preco_adicional_m2 != null ? fmtNum(Number(c.preco_adicional_m2)) : ''}
                      inputMode="decimal"
                      className="!w-28 text-right"
                    />
                    <BtnSubmit variante="fantasma" className="!py-1 text-xs" pendingText="…">
                      Salvar
                    </BtnSubmit>
                  </form>
                </Td>
                <Td>
                  {c.ativo ? <Badge v="verde">Na venda</Badge> : <Badge v="cinza">Fora da venda</Badge>}
                </Td>
                <Td>
                  <form action={alternarPintura}>
                    <input type="hidden" name="nome" value={c.nome} />
                    <input type="hidden" name="ativar" value={c.ativo ? '0' : '1'} />
                    <BtnSubmit variante={c.ativo ? 'perigo' : 'fantasma'} className="!py-1 text-xs" pendingText="…">
                      {c.ativo ? 'Desativar' : 'Reativar'}
                    </BtnSubmit>
                  </form>
                </Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}

      <p className="mt-3 text-xs text-gray-400">
        {ativas.length} cor(es) na venda · o valor soma por FACE pintada, em metro linear, tanto ao preço cheio quanto
        ao mínimo — tinta não é margem de negociação.
      </p>
    </div>
  )
}
