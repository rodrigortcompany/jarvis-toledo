// Funcionários → Editar + desativar/reativar.
//
// Mostra, junto do formulário, a situação de férias e o custo mensal REAL
// desta pessoa (`situacaoFerias`/`custoMensal`, já usadas em rh/page.tsx) —
// é o que a task pediu para não obrigar quem cadastra a abrir outra tela
// para conferir o que acabou de gravar.

import { notFound } from 'next/navigation'
import { Badge, Btn, Card, PageHeader } from '@/components/ui'
import { fmtNum } from '@/lib/data'
import { guardaRh, funcionario, cargos, jornadas, perfisParaVincular, encargos, beneficiosPorFuncionario } from '@/app/painel/rh/shared'
import { alternarAtivoFuncionario } from '@/app/painel/rh/funcionarios/actions'
import { FormFuncionario } from '@/app/painel/rh/funcionarios/form'
import { custoMensal, situacaoFerias } from '@/domain/rh/custo-pessoal'

export const dynamic = 'force-dynamic'

const reais = (v: number) => `R$ ${fmtNum(v, 2)}`

export default async function EditarFuncionarioPage({ params }: { params: Promise<{ id: string }> }) {
  await guardaRh()
  const { id } = await params
  const [f, listaCargos, listaJornadas, listaPerfis, enc, benef] = await Promise.all([
    funcionario(id),
    cargos(),
    jornadas(),
    perfisParaVincular(),
    encargos(),
    beneficiosPorFuncionario(),
  ])
  if (!f) notFound()

  const hoje = new Date().toISOString().slice(0, 10)
  const ferias = situacaoFerias({ inicioAquisitivo: f.feriasInicioAquisitivo ?? f.admissao, hoje })
  // `null` sem salário — 0 aqui afirmaria um custo que ninguém calculou (a
  // constraint #3 do plano: zero é uma AFIRMAÇÃO, não ausência de dado).
  const custo = f.salario != null ? custoMensal({ salario: f.salario, encargos: enc, beneficios: benef[f.id] ?? 0 }) : null

  return (
    <div className="p-4 sm:p-6">
      <PageHeader titulo={f.nome} sub="Editar funcionário" />

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Situação de férias</p>
          {ferias == null ? (
            <p className="mt-1.5 text-sm text-gray-400">Sem data válida para calcular.</p>
          ) : (
            <div className="mt-1.5 flex items-center gap-2">
              {ferias.vencidas ? (
                <Badge v="vermelho">vencidas — pagamento em dobro</Badge>
              ) : ferias.periodoCompleto ? (
                <Badge v="amarelo">{ferias.diasAdquiridos} dias adquiridos</Badge>
              ) : (
                <span className="text-sm text-grafite/80">{ferias.mesesTrabalhados}/12 meses trabalhados</span>
              )}
            </div>
          )}
          {!f.feriasInicioAquisitivo && (
            <p className="mt-1.5 text-[11px] leading-snug text-gray-400">
              Sem período aquisitivo próprio cadastrado — contando a partir da admissão ({f.admissao.split('-').reverse().join('/')}).
            </p>
          )}
        </Card>

        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Custo mensal real</p>
          {custo == null ? (
            <>
              <p className="mt-1 text-lg font-extrabold text-gray-400">—</p>
              <p className="mt-1 text-[11px] leading-snug text-gray-400">Sem salário cadastrado, não há custo para calcular.</p>
            </>
          ) : (
            <>
              <p className="mt-1 text-lg font-extrabold tabular-nums text-grafite">
                {reais(custo.custoTotal)}
                {custo.fatorSobreSalario > 0 && (
                  <span className="ml-1 text-[11px] font-normal text-gray-400">×{fmtNum(custo.fatorSobreSalario, 2)}</span>
                )}
              </p>
              <p className="mt-1 text-[11px] leading-snug text-gray-400">
                Salário + 1/12 de 13º e férias + encargos + benefícios.
                {custo.encargosNaoConfigurados && ' Encargos patronais ainda não configurados — este número está subestimado.'}
              </p>
            </>
          )}
        </Card>
      </div>

      <FormFuncionario funcionario={f} cargos={listaCargos} jornadas={listaJornadas} perfis={listaPerfis} />

      <Card className="mt-4 flex flex-wrap items-center justify-between gap-4 p-5">
        <p className="text-sm text-gray-500">
          {f.ativo
            ? 'Desativar tira a pessoa da lista padrão e das opções de cadastro novo — o histórico de ponto dela continua intacto.'
            : 'Reativar volta a pessoa para a lista e as opções de cadastro.'}
        </p>
        <form action={alternarAtivoFuncionario}>
          <input type="hidden" name="id" value={f.id} />
          <input type="hidden" name="ativo" value={f.ativo ? '0' : '1'} />
          <Btn variante={f.ativo ? 'perigo' : 'secundario'}>{f.ativo ? 'Desativar funcionário' : 'Reativar funcionário'}</Btn>
        </form>
      </Card>
    </div>
  )
}
