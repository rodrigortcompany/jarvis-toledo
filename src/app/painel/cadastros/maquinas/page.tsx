// Cadastros → Máquinas: lista com STATUS OPERACIONAL colorido (ADENDO A1).

import Link from 'next/link'
import { db, fmtData, fmtNum } from '@/lib/data'
import { Badge, Card, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { guardCadastros, infoStatusMaquina, rotuloTipoProduto, type MaquinaRow } from '@/app/painel/cadastros/shared'
import { Banner, CadastrosTabs, LinkBtn } from '@/app/painel/cadastros/partes'

export default async function MaquinasPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardCadastros()
  const sp = await searchParams

  const { data, error } = await db().from('toledo_maquinas').select('*').order('nome')
  if (error) throw new Error(`Erro ao carregar máquinas: ${error.message}`)
  const maquinas = (data ?? []) as unknown as MaquinaRow[]

  return (
    <div>
      <PageHeader
        titulo="Máquinas"
        sub="Perfiladeiras e linhas — modelos de fabricação, capacidade e status operacional"
        acoes={<LinkBtn href="/painel/cadastros/maquinas/novo">+ Nova máquina</LinkBtn>}
      />
      <CadastrosTabs ativa="maquinas" />
      <Banner erro={sp.erro} ok={sp.ok} />

      {maquinas.length === 0 ? (
        <Card>
          <Vazio msg="Nenhuma máquina cadastrada — cadastre as perfiladeiras e linhas da fábrica." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Máquina</Th>
              <Th>Modelos de fabricação</Th>
              <Th className="text-right">Largura bobina (m)</Th>
              <Th className="text-right">Capacidade (m²/dia)</Th>
              <Th>Status operacional</Th>
              <Th>Situação</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {maquinas.map((mq) => {
              const st = infoStatusMaquina(mq.status_operacional)
              return (
                <tr key={mq.id} className={mq.ativo ? '' : 'opacity-60'}>
                  <Td className="font-medium">
                    <Link href={`/painel/cadastros/maquinas/${mq.id}`} className="hover:text-verde">
                      {mq.nome}
                    </Link>
                  </Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      {mq.tipos_produto.map((t) => (
                        <Badge key={t} v="azul">
                          {rotuloTipoProduto(t)}
                        </Badge>
                      ))}
                    </div>
                  </Td>
                  <Td className="text-right">
                    {mq.largura_bobina_aceita != null ? fmtNum(Number(mq.largura_bobina_aceita)) : '—'}
                  </Td>
                  <Td className="text-right">
                    {mq.capacidade_m2_dia != null ? fmtNum(Number(mq.capacidade_m2_dia), 0) : '—'}
                  </Td>
                  <Td>
                    <div className="flex flex-col gap-0.5">
                      <Badge v={st.v}>{st.rotulo}</Badge>
                      <span className="text-xs text-gray-500">
                        desde {fmtData(mq.status_desde, true)}
                        {mq.status_motivo ? ` · ${mq.status_motivo}` : ''}
                      </span>
                    </div>
                  </Td>
                  <Td>{mq.ativo ? <Badge v="verde">ATIVA</Badge> : <Badge v="vermelho">INATIVA</Badge>}</Td>
                  <Td>
                    <Link href={`/painel/cadastros/maquinas/${mq.id}`} className="text-sm font-semibold text-verde hover:underline">
                      Editar
                    </Link>
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Tabela>
      )}
      <p className="text-xs text-gray-500 mt-3">
        Máquina QUEBRADA ou EM MANUTENÇÃO não recebe ordem de produção nova — o Kanban avisa na atribuição.
      </p>
    </div>
  )
}
