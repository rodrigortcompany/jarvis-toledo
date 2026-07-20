// Cadências (playbooks de follow-up) — lista. Server Component, gestão apenas
// (admin + pcp) via guardComercial. Cada cadência dispara uma sequência de
// tarefas automáticas na entrada de um lead (estilo Pipedrive).

import Link from 'next/link'
import { db } from '@/lib/data'
import { Badge, Card, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { TIPOS_FUNIL_CADENCIA, type TipoFunilCadencia } from '@/domain/cadencia'
import { guardComercial } from '../shared'
import type { CadenciaRow } from '../tipos'

function rotuloFunil(tipo: TipoFunilCadencia): string {
  return TIPOS_FUNIL_CADENCIA.find((t) => t.valor === tipo)?.rotulo ?? tipo
}

export default async function CadenciasPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardComercial()
  const sp = await searchParams

  const svc = db()
  const [{ data: cadData, error }, { data: passosData }] = await Promise.all([
    svc.from('toledo_cadencias').select('id, nome, descricao, ativo, tipo_funil, padrao').order('padrao', { ascending: false }).order('nome'),
    svc.from('toledo_cadencia_passos').select('cadencia_id'),
  ])
  if (error) throw new Error(`Erro ao carregar as cadências: ${error.message}`)
  const cadencias = (cadData ?? []) as unknown as CadenciaRow[]

  // Conta passos por cadência em JS (evita N+1 counts).
  const contagem = new Map<string, number>()
  for (const p of (passosData ?? []) as { cadencia_id: string }[]) {
    contagem.set(p.cadencia_id, (contagem.get(p.cadencia_id) ?? 0) + 1)
  }

  return (
    <div>
      <PageHeader
        titulo="Cadências"
        sub="Sequências de tarefas que disparam automaticamente na entrada de um lead — a vendedora recebe o passo a passo do follow-up pronto"
        acoes={
          <Link
            href="/painel/comercial/cadencias/nova"
            className="inline-block rounded-lg bg-verde px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-verde-escuro"
          >
            ＋ Nova cadência
          </Link>
        }
      />

      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}
      {sp.ok && <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>}

      {cadencias.length === 0 ? (
        <Card>
          <Vazio msg="Nenhuma cadência cadastrada ainda. Clique em “＋ Nova cadência” para montar o primeiro playbook de follow-up." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Nome</Th>
              <Th>Aplica a</Th>
              <Th>Passos</Th>
              <Th>Padrão</Th>
              <Th>Situação</Th>
              <Th className="text-right">Ação</Th>
            </tr>
          </thead>
          <tbody>
            {cadencias.map((c) => (
              <tr key={c.id} className={c.ativo ? '' : 'opacity-60'}>
                <Td className="font-medium text-grafite">
                  {c.nome}
                  {c.descricao && <p className="mt-0.5 text-xs font-normal text-gray-400">{c.descricao}</p>}
                </Td>
                <Td className="text-gray-600">{rotuloFunil(c.tipo_funil)}</Td>
                <Td className="tnum text-gray-600">{contagem.get(c.id) ?? 0}</Td>
                <Td>{c.padrao ? <Badge v="ouro">Padrão</Badge> : <span className="text-gray-300">—</span>}</Td>
                <Td>{c.ativo ? <Badge v="verde">Ativa</Badge> : <Badge v="cinza">Inativa</Badge>}</Td>
                <Td className="text-right">
                  <Link href={`/painel/comercial/cadencias/${c.id}`} className="text-sm font-semibold text-verde-escuro hover:underline">
                    Editar
                  </Link>
                </Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}

      <p className="mt-4 text-xs text-gray-400">
        A cadência marcada como <b>Padrão</b> dispara para todo lead novo que não tenha uma cadência específica da vendedora.
        Só existe uma padrão por vez.
      </p>
    </div>
  )
}
