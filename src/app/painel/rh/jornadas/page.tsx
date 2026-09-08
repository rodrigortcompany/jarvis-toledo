// PESSOAS & RH → Jornadas — os horários que o Espelho de Ponto usa para apurar
// cada dia (`previstoDoDia`, em domain/rh/espelho-ponto.ts). Vem ANTES do
// funcionário: sem jornada cadastrada, todo dia do espelho de ponto vira
// folga — esta tela é a porta que faltava para o setor de RH ter o que apurar.

import Link from 'next/link'
import { Badge, Card, PageHeader, Tabela, Td, Th, Vazio } from '@/components/ui'
import { guardaRh, jornadas, funcionarios } from '@/app/painel/rh/shared'
import { horas } from '@/domain/rh/espelho-ponto'

export const dynamic = 'force-dynamic'

export default async function JornadasPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardaRh()
  const sp = await searchParams
  const [listaJornadas, pessoal] = await Promise.all([jornadas(), funcionarios()])

  const usoPorJornada = new Map<string, number>()
  for (const f of pessoal) {
    if (!f.jornadaId) continue
    usoPorJornada.set(f.jornadaId, (usoPorJornada.get(f.jornadaId) ?? 0) + 1)
  }

  return (
    <div className="p-4 sm:p-6">
      <PageHeader
        titulo="Jornadas"
        sub="Os horários que o espelho de ponto usa para apurar cada dia. Cadastre a jornada antes do funcionário."
        acoes={
          <Link
            href="/painel/rh/jornadas/novo"
            className="rounded-lg bg-verde px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-verde-escuro"
          >
            + Nova jornada
          </Link>
        }
      />

      {sp.erro && <Card className="mb-4 border-l-4 border-l-perigo p-3 text-sm text-perigo">{sp.erro}</Card>}
      {sp.ok && <Card className="mb-4 border-l-4 border-l-verde p-3 text-sm text-verde-escuro">{sp.ok}</Card>}

      {listaJornadas.length === 0 ? (
        <Card>
          <Vazio msg="Nenhuma jornada cadastrada ainda — cadastre a primeira antes de criar um funcionário." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Jornada</Th>
              <Th className="text-right">Carga semanal</Th>
              <Th className="text-right">Funcionários</Th>
              <Th>Situação</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {listaJornadas.map((j) => (
              <tr key={j.id} className={j.ativo ? '' : 'opacity-60'}>
                <Td className="font-medium">
                  <Link href={`/painel/rh/jornadas/${j.id}`} className="hover:text-verde-escuro">
                    {j.nome}
                  </Link>
                </Td>
                <Td className="text-right tabular-nums">{j.cargaSemanalMin != null ? horas(j.cargaSemanalMin) : '—'}</Td>
                <Td className="text-right tabular-nums">{usoPorJornada.get(j.id) ?? 0}</Td>
                <Td>{j.ativo ? <Badge v="verde">ATIVA</Badge> : <Badge v="vermelho">INATIVA</Badge>}</Td>
                <Td>
                  <Link href={`/painel/rh/jornadas/${j.id}`} className="text-sm font-semibold text-verde hover:underline">
                    Editar
                  </Link>
                </Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
    </div>
  )
}
