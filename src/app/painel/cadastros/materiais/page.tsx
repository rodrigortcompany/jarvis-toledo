// Cadastros → Materiais: lista com status BAIXO/OK (paridade print 088).

import Link from 'next/link'
import { db, fmtNum } from '@/lib/data'
import { Badge, Card, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { estoqueBaixo, guardCadastros, rotuloUnidade, type MaterialRow } from '@/app/painel/cadastros/shared'
import { Banner, CadastrosTabs, LinkBtn } from '@/app/painel/cadastros/partes'

const CATEGORIA_LABEL: Record<string, string> = {
  BOBINA: 'Bobina',
  ISOLANTE: 'Isolante',
  COLA: 'Cola',
  FILME: 'Filme',
  OUTRO: 'Outro',
}

export default async function MateriaisPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardCadastros()
  const sp = await searchParams

  const { data, error } = await db().from('toledo_materiais').select('*').order('categoria').order('nome')
  if (error) throw new Error(`Erro ao carregar materiais: ${error.message}`)
  const materiais = (data ?? []) as unknown as MaterialRow[]

  return (
    <div>
      <PageHeader
        titulo="Materiais"
        sub="Bobinas, isolantes, cola e filme — peso por unidade, custos e mínimos de estoque"
        acoes={<LinkBtn href="/painel/cadastros/materiais/novo">+ Novo material</LinkBtn>}
      />
      <CadastrosTabs ativa="materiais" />
      <Banner erro={sp.erro} ok={sp.ok} />

      {materiais.length === 0 ? (
        <Card>
          <Vazio msg="Nenhum material cadastrado — comece pelas bobinas de aço." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Material</Th>
              <Th>Categoria</Th>
              <Th>Unidade</Th>
              <Th className="text-right">Peso/un (kg)</Th>
              <Th className="text-right">Custo ref. (R$)</Th>
              <Th className="text-right">Custo médio (R$)</Th>
              <Th className="text-right">Estoque atual</Th>
              <Th className="text-right">Mínimo</Th>
              <Th>Status</Th>
              <Th>Situação</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {materiais.map((m) => (
              <tr key={m.id} className={m.ativo ? '' : 'opacity-60'}>
                <Td className="font-medium">
                  <Link href={`/painel/cadastros/materiais/${m.id}`} className="hover:text-verde">
                    {m.nome}
                  </Link>
                </Td>
                <Td>{CATEGORIA_LABEL[m.categoria] ?? m.categoria}</Td>
                <Td>{rotuloUnidade(m.unidade)}</Td>
                <Td className="text-right">
                  {m.peso_kg_por_unidade != null ? (
                    fmtNum(Number(m.peso_kg_por_unidade))
                  ) : (
                    <Badge v="amarelo">SEM PESO</Badge>
                  )}
                </Td>
                <Td className="text-right">{m.custo_referencia != null ? fmtNum(Number(m.custo_referencia)) : '—'}</Td>
                <Td className="text-right">{m.custo_medio != null ? fmtNum(Number(m.custo_medio)) : '—'}</Td>
                <Td className="text-right whitespace-nowrap">
                  {fmtNum(Number(m.estoque_atual), 0)} <span className="text-gray-400">{rotuloUnidade(m.unidade)}</span>
                </Td>
                <Td className="text-right whitespace-nowrap text-gray-500">
                  {m.min_kg != null
                    ? `${fmtNum(Number(m.min_kg), 0)} kg`
                    : m.min_bobinas != null
                      ? `${fmtNum(Number(m.min_bobinas), 0)} bobinas`
                      : '—'}
                </Td>
                <Td>
                  {m.min_kg == null && m.min_bobinas == null ? (
                    <Badge v="cinza">SEM MÍNIMO</Badge>
                  ) : estoqueBaixo(m) ? (
                    <Badge v="vermelho">BAIXO</Badge>
                  ) : (
                    <Badge v="verde">OK</Badge>
                  )}
                </Td>
                <Td>{m.ativo ? <Badge v="verde">ATIVO</Badge> : <Badge v="vermelho">INATIVO</Badge>}</Td>
                <Td>
                  <Link href={`/painel/cadastros/materiais/${m.id}`} className="text-sm font-semibold text-verde hover:underline">
                    Editar
                  </Link>
                </Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
      <p className="text-xs text-gray-500 mt-3">
        O saldo (estoque atual) é movimentado na tela <Link href="/painel/estoque" className="underline">Estoque MP</Link> — aqui
        só o cadastro.
      </p>
    </div>
  )
}
