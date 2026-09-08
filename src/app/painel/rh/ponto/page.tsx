// IMPORTAÇÃO DE PONTO (AFD) — tela.
//
// Rodrigo, 07/09/2026: o relógio de ponto exporta o arquivo; esta tela SOBE
// esse arquivo, mostra o que vai acontecer (leiaute, período, quem casou e
// quem não) e só grava depois de um segundo clique explícito — ver o porquê
// do fluxo de dois passos em `importar.tsx` e `actions.ts`.

import { PageHeader } from '@/components/ui'
import { guardaRh } from '../shared'
import { ImportarAFD } from './importar'

export const dynamic = 'force-dynamic'

export default async function PontoPage() {
  // Mesma guarda das outras telas de RH: sem ela, a tela renderiza o shell
  // (mesmo vazio) para quem não tem papel de admin, e só o clique de
  // confirmar esbarraria na permissão — tarde demais para ser a defesa.
  await guardaRh()

  return (
    <div className="p-4 sm:p-6">
      <PageHeader
        titulo="Importação de ponto (AFD)"
        sub="Sobe o arquivo que o relógio exporta, mostra o que vai acontecer e só grava com confirmação."
      />
      <ImportarAFD />
    </div>
  )
}
