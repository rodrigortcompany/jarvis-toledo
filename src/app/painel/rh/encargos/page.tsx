// PESSOAS & RH → Encargos patronais — os quatro percentuais que faltavam para
// `custoDaFolha` (domain/rh/custo-pessoal.ts) sair do "salário + provisões" e
// virar o número que o Kaique pediu para o DRE. É o destino do aviso amarelo
// que já existe em rh/page.tsx ("Os encargos patronais ainda não foram
// configurados") — antes dele só dava para preencher por SQL direto no banco.

import Link from 'next/link'
import { PageHeader, Card } from '@/components/ui'
import { guardaRh, funcionarios, encargos, beneficiosPorFuncionario } from '@/app/painel/rh/shared'
import { FormEncargos } from './form'

export const dynamic = 'force-dynamic'

export default async function EncargosPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardaRh()
  const sp = await searchParams
  // `funcionarios()` sem argumento já filtra só ATIVO — é a mesma base que
  // `custoDaFolha` soma na tela de Pessoas & RH; contar quem saiu infla a
  // prévia com gente que não recebe mais.
  const [ativos, encargosAtuais, benef] = await Promise.all([funcionarios(), encargos(), beneficiosPorFuncionario()])

  // Só o que `custoDaFolha` usa de fato — a folha não precisa viajar até o
  // cliente com nome, cargo ou CPF, só com o que entra na conta.
  //
  // 🔴 SEM FILTRAR QUEM ESTÁ SEM SALÁRIO. `rh/page.tsx` soma TODOS os ativos
  // (salário ausente vira 0, não some da lista) porque quem não tem salário
  // ainda pode ter benefício custando algo. Filtrar aqui faria o "Hoje" desta
  // tela divergir do "Custo mensal da folha" que já aparece no KPI da tela
  // principal — dois números para a mesma pergunta é exatamente o defeito que
  // a varredura de 17/08/2026 caçou.
  const pessoas = ativos.map((f) => ({ salario: f.salario ?? 0, beneficios: benef[f.id] ?? 0 }))

  return (
    <div className="p-4 sm:p-6">
      <PageHeader
        titulo="Encargos patronais"
        sub="O que a empresa paga por cima do salário — a peça que faltava no custo de pessoal do DRE."
        acoes={
          <Link
            href="/painel/rh"
            className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-grafite transition hover:bg-gray-50"
          >
            ← Pessoas & RH
          </Link>
        }
      />

      {sp.erro && <Card className="mb-4 border-l-4 border-l-perigo p-3 text-sm text-perigo">{sp.erro}</Card>}
      {sp.ok && <Card className="mb-4 border-l-4 border-l-verde p-3 text-sm text-verde-escuro">{sp.ok}</Card>}

      {/* ── QUEM MANDA É O REGIME, NÃO A TELA ──
          🔴 SEM BOTÃO DE "PREENCHER COM O PADRÃO DO LUCRO REAL", DE PROPÓSITO
          (task-1-brief.md). O regime tributário da Toledo é PEND-002 e não
          está confirmado por documento (docs/fiscal/FISCAL_DECISIONS_PENDING.md)
          — um botão desses seria o SISTEMA escolhendo o regime tributário do
          cliente. Os dois cenários ficam em texto; quem sabe o regime é quem
          digita. */}
      <Card className="mb-5 p-4">
        <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-gray-500">Depende do regime tributário</h2>
        <p className="text-sm leading-relaxed text-grafite/80">
          No <strong>Simples Nacional</strong>, a folha já está dentro da guia única (DAS) — não há INSS patronal nem
          contribuição a terceiros para lançar aqui; só o FGTS continua sendo recolhido à parte. No{' '}
          <strong>Lucro Real ou Presumido</strong>, os quatro incidem por fora: INSS patronal costuma ser 20%, RAT de
          1% a 3% conforme o risco da atividade (ajustado pelo FAP), terceiros até 5,8%, e FGTS 8%.
        </p>
        <p className="mt-2 text-xs leading-relaxed text-amber-800">
          O regime da Toledo ainda não está confirmado por documento (<code>PEND-002</code>). Preencher com o padrão de
          um regime que pode não ser o da empresa entraria no DRE com cara de apurado — confirme com o contador antes
          de digitar.
        </p>
      </Card>

      <FormEncargos encargosAtuais={encargosAtuais} pessoas={pessoas} />
    </div>
  )
}
