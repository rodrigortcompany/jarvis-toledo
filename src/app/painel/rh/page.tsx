// PESSOAS & RH — a lista de quem trabalha na Toledo.
//
// 🔴 ESTA NÃO É A TELA DE "EQUIPE & PERMISSÕES". Aquela mostra quem LOGA no
// sistema (13 perfis: vendedoras, financeiro, admin). Esta mostra quem
// TRABALHA — e o operário da perfiladeira está aqui e não tem login.
//
// Quando a mesma pessoa é as duas coisas, `profile_id` liga as duas pontas.

import Link from 'next/link'
import { Badge, Card, Kpi, PageHeader, Vazio } from '@/components/ui'
import { fmtNum } from '@/lib/data'
import { guardaRh, funcionarios, encargos, beneficiosPorFuncionario } from './shared'
import { custoDaFolha, custoMensal, situacaoFerias } from '@/domain/rh/custo-pessoal'

export const dynamic = 'force-dynamic'

const reais = (v: number) => `R$ ${fmtNum(v, 2)}`
const dataBR = (iso: string) => iso.split('-').reverse().join('/')

export default async function RhPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardaRh()
  const sp = await searchParams
  const [todos, enc, benef] = await Promise.all([funcionarios(true), encargos(), beneficiosPorFuncionario()])

  // 🔴 A LISTA MOSTRA TODO MUNDO (achado da revisão final, 08/09/2026) — antes
  // só vinham os ativos, e desativar alguém tirava a pessoa da ÚNICA lista que
  // existe: o botão "Reativar funcionário" (em funcionarios/[id]) ficava numa
  // página que ninguém mais conseguia abrir a partir daqui. KPI e custo da
  // folha continuam só com quem está ATIVO — contar quem saiu infla a folha
  // com gente que não recebe mais.
  const ativos = todos.filter((f) => f.ativo)

  const hoje = new Date().toISOString().slice(0, 10)
  const folha = custoDaFolha(
    ativos.map((f) => ({ salario: f.salario ?? 0, beneficios: benef[f.id] ?? 0 })),
    enc,
  )

  // 🔴 FÉRIAS VENCIDAS CUSTAM EM DOBRO (art. 137). É o prazo que ninguém vê
  // passar, e por isso vira KPI em vez de coluna no fim da tabela.
  const situacoes = todos.map((f) => ({
    f,
    ferias: situacaoFerias({ inicioAquisitivo: f.feriasInicioAquisitivo ?? f.admissao, hoje }),
    // Custo por pessoa só existe para quem está ativo — é exatamente quem
    // entra na soma de `folha` acima. Calcular um número para quem já saiu
    // sugeriria que ele pesa no total, e não pesa.
    custo: f.ativo ? custoMensal({ salario: f.salario ?? 0, encargos: enc, beneficios: benef[f.id] ?? 0 }) : null,
  }))
  const vencidas = situacoes.filter((s) => s.f.ativo && s.ferias?.vencidas)
  const semSalario = ativos.filter((f) => f.salario == null || f.salario <= 0)

  return (
    <div className="p-4 sm:p-6">
      <PageHeader
        titulo="Pessoas & RH"
        sub="Quem trabalha na Toledo — jornada, férias e o que a folha custa."
        acoes={
          <>
            <Link
              href="/painel/rh/funcionarios/novo"
              className="rounded-lg bg-verde px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-verde-escuro"
            >
              + Cadastrar funcionário
            </Link>
            <Link
              href="/painel/rh/ponto"
              className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-grafite transition hover:bg-gray-50"
            >
              Ponto & Jornada
            </Link>
          </>
        }
      />

      {sp.erro && <Card className="mb-4 border-l-4 border-l-perigo p-3 text-sm text-perigo">{sp.erro}</Card>}
      {sp.ok && <Card className="mb-4 border-l-4 border-l-verde p-3 text-sm text-verde-escuro">{sp.ok}</Card>}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi titulo="Funcionários ativos" valor={String(ativos.length)} />
        <Kpi
          titulo="Custo mensal da folha"
          valor={reais(folha.total)}
          sub={folha.encargosNaoConfigurados ? 'sem encargos configurados' : 'com provisões e encargos'}
          v={folha.encargosNaoConfigurados ? 'amarelo' : 'verde'}
        />
        <Kpi
          titulo="Férias vencidas"
          valor={String(vencidas.length)}
          sub={vencidas.length > 0 ? 'pagamento em dobro (art. 137)' : 'nenhuma'}
          v={vencidas.length > 0 ? 'vermelho' : 'verde'}
        />
        <Kpi
          titulo="Sem salário cadastrado"
          valor={String(semSalario.length)}
          sub={semSalario.length > 0 ? 'ficam de fora do custo' : 'todos com salário'}
          v={semSalario.length > 0 ? 'amarelo' : 'verde'}
        />
      </div>

      {/* 🔴 O CUSTO SUBESTIMADO PRECISA DIZER QUE ESTÁ SUBESTIMADO.
          Sem encargo configurado a folha sai só com salário e provisões — pode
          faltar mais de um terço. Um número desses no DRE, sem aviso, é pior que
          número nenhum: ele parece apurado. */}
      {folha.encargosNaoConfigurados && ativos.length > 0 && (
        <Card className="mb-5 border-l-4 border-l-amber-500 p-4">
          <p className="text-sm font-semibold text-amber-900">Os encargos patronais ainda não foram configurados</p>
          <p className="mt-1 text-sm leading-snug text-grafite/80">
            O custo acima traz salário, 13º e férias, mas <strong>nenhum encargo</strong> — INSS patronal, RAT,
            terceiros e FGTS estão em zero. No Lucro Real isso costuma somar cerca de 35% sobre a base; no Simples,
            bem menos.
          </p>
          <p className="mt-1.5 text-[11px] leading-snug text-grafite/70">
            Nasceram zerados de propósito: o regime tributário da Toledo é <code>PEND-002</code> e não está
            confirmado por documento. Um percentual chutado entraria no DRE com cara de apurado.
          </p>
          <Link
            href="/painel/rh/encargos"
            className="mt-3 inline-flex items-center rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700"
          >
            Configurar encargos
          </Link>
        </Card>
      )}

      {vencidas.length > 0 && (
        <Card className="mb-5 border-l-4 border-l-perigo p-4">
          <p className="text-sm font-semibold text-perigo">
            {vencidas.length === 1 ? '1 pessoa está' : `${vencidas.length} pessoas estão`} com férias vencidas
          </p>
          <ul className="mt-1.5 space-y-0.5 text-sm text-grafite">
            {vencidas.map((s) => (
              <li key={s.f.id}>
                <strong>{s.f.nome}</strong> — {s.ferias!.diasAdquiridos} dias adquiridos, período concessivo
                encerrado há {Math.abs(s.ferias!.diasAteVencer)} dias
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-[11px] text-grafite/70">
            Art. 134 + 137 da CLT: concedidas fora dos 12 meses seguintes ao período aquisitivo, as férias são pagas
            em dobro.
          </p>
        </Card>
      )}

      <Card className="p-0">
        {todos.length === 0 ? (
          <div className="p-6">
            <Vazio msg="Nenhum funcionário cadastrado ainda." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[900px] w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-left">
                  <Th>Nome</Th>
                  <Th>Cargo / setor</Th>
                  <Th>Admissão</Th>
                  <Th>Jornada</Th>
                  <Th className="text-right">Salário</Th>
                  <Th className="text-right">Custo real</Th>
                  <Th>Férias</Th>
                </tr>
              </thead>
              <tbody>
                {situacoes.map(({ f, ferias, custo }) => {
                  return (
                    <tr key={f.id} className={`border-b border-gray-100 last:border-0${f.ativo ? '' : ' opacity-60'}`}>
                      <Td>
                        {/* A tela de edição mora em rh/funcionarios/[id], não em
                            rh/[id] — este era um link morto antes da task-2
                            (cadastro de funcionário) criar a rota. */}
                        <Link href={`/painel/rh/funcionarios/${f.id}`} className="font-semibold text-verde-escuro hover:underline">
                          {f.nome}
                        </Link>
                        {!f.ativo && (
                          <Badge v="vermelho" className="ml-2">
                            Inativo
                          </Badge>
                        )}
                        {f.matricula && <span className="ml-2 text-[11px] text-gray-400">#{f.matricula}</span>}
                      </Td>
                      <Td className="text-grafite/80">
                        {f.cargo ?? '—'}
                        {f.setor && <span className="block text-[11px] text-gray-400">{f.setor}</span>}
                      </Td>
                      <Td className="tabular-nums text-grafite/80">{dataBR(f.admissao)}</Td>
                      <Td className="text-grafite/80">
                        {f.jornadaNome ?? <span className="text-amber-800">sem jornada</span>}
                      </Td>
                      <Td className="text-right tabular-nums">
                        {f.salario != null && f.salario > 0 ? (
                          reais(f.salario)
                        ) : (
                          <span className="text-amber-800">—</span>
                        )}
                      </Td>
                      {/* O custo REAL é o que vai para o DRE: salário + 13º + férias
                          + encargos + benefícios. O fator ao lado é o farejador de
                          erro de configuração. Quem está inativo não entra na soma
                          de `folha` acima — mostrar um número aqui inventaria um
                          custo que não é contado em lugar nenhum. */}
                      <Td className="text-right tabular-nums font-semibold text-grafite">
                        {custo ? (
                          <>
                            {reais(custo.custoTotal)}
                            {custo.fatorSobreSalario > 0 && (
                              <span className="ml-1 text-[11px] font-normal text-gray-400">
                                ×{fmtNum(custo.fatorSobreSalario, 2)}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </Td>
                      <Td>
                        {ferias == null ? (
                          '—'
                        ) : ferias.vencidas ? (
                          <Badge v="vermelho">vencidas</Badge>
                        ) : ferias.periodoCompleto ? (
                          <Badge v="amarelo">{ferias.diasAdquiridos} dias</Badge>
                        ) : (
                          <span className="text-[11px] text-gray-400">{ferias.mesesTrabalhados}/12 meses</span>
                        )}
                      </Td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <p className="mt-4 text-[11px] leading-snug text-gray-400">
        Controle gerencial de jornada e custo. <strong>Não é REP-P</strong> (a Portaria 671/2021 exige registro no
        INPI) nem folha de pagamento. Antes de usar como registro oficial de ponto, valide com o contador.
      </p>
    </div>
  )
}

function Th({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <th className={`px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-gray-500 ${className}`}>
      {children}
    </th>
  )
}
function Td({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <td className={`px-3 py-2.5 align-top ${className}`}>{children}</td>
}
