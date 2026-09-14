// CONFIGURAÇÕES → Painel de TV — onde o Kaique escolhe o que a fábrica vê na
// parede pública (`/tv/<código>`), em que ordem, e por quantos segundos cada
// painel fica. `admin` e só admin (ver o comentário de `guardaPainelTv` em
// shared.ts): entre os sete painéis do catálogo estão VISAO_GERAL, VENDAS_MES,
// FUNIL e FINANCEIRO, e quem configura decide também se a parede estampa faturamento
// para qualquer um que passar na frente dela.

import { PageHeader, Card } from '@/components/ui'
import { guardaPainelTv, lerConfigTv } from './shared'
import { FormPainelTv } from './form'

export const dynamic = 'force-dynamic'

export default async function PainelTvPage({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  await guardaPainelTv()
  const sp = await searchParams
  const config = await lerConfigTv()

  return (
    <div className="p-4 sm:p-6">
      <PageHeader titulo="Painel de TV" sub="A TV da fábrica: o que aparece, em que ordem e por quanto tempo" />

      {sp.erro && <Card className="mb-4 border-l-4 border-l-perigo p-3 text-sm text-perigo">{sp.erro}</Card>}
      {sp.ok && <Card className="mb-4 border-l-4 border-l-verde p-3 text-sm text-verde-escuro">{sp.ok}</Card>}

      <FormPainelTv config={config} />
    </div>
  )
}
