// Funcionários → Novo.
//
// Jornada é cadastrada ANTES do funcionário (ver rh/jornadas/page.tsx) — por
// isso esta tela já lista o que existir, mesmo vazio: cadastrar sem jornada
// é uma escolha válida, só que o espelho de ponto da pessoa vira folga todo
// dia até alguém voltar aqui e escolher uma.

import { PageHeader } from '@/components/ui'
import { guardaRh, cargos, jornadas, perfisParaVincular } from '@/app/painel/rh/shared'
import { FormFuncionario } from '@/app/painel/rh/funcionarios/form'

export const dynamic = 'force-dynamic'

export default async function NovoFuncionarioPage() {
  await guardaRh()
  const [listaCargos, listaJornadas, listaPerfis] = await Promise.all([cargos(), jornadas(), perfisParaVincular()])

  return (
    <div className="p-4 sm:p-6">
      <PageHeader titulo="Cadastrar funcionário" sub="Nome e admissão são obrigatórios — o resto pode ser preenchido depois." />
      <FormFuncionario cargos={listaCargos} jornadas={listaJornadas} perfis={listaPerfis} />
    </div>
  )
}
