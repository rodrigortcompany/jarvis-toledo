// Equipe (Fase 2 / CRM) — admin cria e gerencia os logins do time. Server Component:
// lista todos os toledo_profiles (qualquer papel), com troca de papel e ativar/desativar
// inline (server actions). Admin-only via guardEquipe().

import Link from 'next/link'
import { db } from '@/lib/data'
import { Badge, Btn, Card, Kpi, PageHeader, Select, Tabela, Td, Th, Vazio } from '@/components/ui'
import { guardEquipe } from '@/app/painel/crm/shared'
import { alternarAtivoPessoa, mudarPapel, redefinirSenha } from '@/app/painel/equipe/actions'
import { definirCargoDaPessoa } from '@/app/painel/equipe/cargos/actions'
import { PAPEIS, badgePapel, papelValido, rotuloPapel } from '@/app/painel/equipe/papeis'

interface PessoaRow {
  user_id: string
  nome: string
  papel: string
  ativo: boolean
  cargo_id: string | null
  telas: unknown
}

export default async function EquipePage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  const { perfil } = await guardEquipe()
  const sp = await searchParams

  const [{ data, error }, { data: cargosData }] = await Promise.all([
    db()
      .from('toledo_profiles')
      .select('user_id, nome, papel, ativo, cargo_id, telas')
      .order('ativo', { ascending: false })
      .order('nome'),
    db().from('toledo_cargos').select('id, nome').eq('ativo', true).order('nome'),
  ])
  // Quem tem ramal — para a lista cobrar quem não tem. Sem isto, "sem ramal" só
  // aparece quando alguém tenta ligar e nada acontece.
  const { data: ramaisData } = await db().from('toledo_vendedores').select('user_id, ramal_api4com')
  const ramalPorUsuario = new Map(
    ((ramaisData ?? []) as { user_id: string; ramal_api4com: string | null }[]).map((v) => [
      v.user_id,
      String(v.ramal_api4com ?? '').trim(),
    ]),
  )
  if (error) throw new Error('Erro ao carregar a equipe.')
  const pessoas = (data ?? []) as unknown as PessoaRow[]
  const cargos = (cargosData ?? []) as { id: string; nome: string }[]

  const total = pessoas.length
  const ativas = pessoas.filter((p) => p.ativo).length
  const vendedores = pessoas.filter((p) => p.papel === 'vendedor' && p.ativo).length

  return (
    <div>
      <PageHeader
        titulo="Equipe"
        sub="Logins do time — crie acessos, defina o papel e ative ou desative pessoas"
        acoes={
          <Link
            href="/painel/equipe/nova"
            className="inline-block rounded-lg bg-verde px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-verde-escuro"
          >
            + Nova pessoa
          </Link>
        }
      />

      {sp.erro && (
        <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>
      )}
      {sp.ok && (
        <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>
      )}

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Kpi titulo="Pessoas" valor={String(total)} sub="cadastradas" />
        <Kpi titulo="Ativas" valor={String(ativas)} sub="com acesso liberado" v="verde" />
        <Kpi titulo="Vendedores" valor={String(vendedores)} sub="ativos no funil do CRM" v="azul" />
      </div>

      {pessoas.length === 0 ? (
        <Card>
          <Vazio msg="Nenhuma pessoa cadastrada ainda. Clique em “+ Nova pessoa” para criar o primeiro acesso." />
        </Card>
      ) : (
        <Tabela>
          <thead>
            <tr>
              <Th>Pessoa</Th>
              <Th>Papel</Th>
              <Th>Cargo (telas)</Th>
              <Th>Situação</Th>
              <Th className="text-right">Acesso</Th>
            </tr>
          </thead>
          <tbody>
            {pessoas.map((p) => {
              const ehVoce = p.user_id === perfil.user_id
              const papelForaCatalogo = !papelValido(p.papel)
              return (
                <tr key={p.user_id} className={p.ativo ? '' : 'opacity-60'}>
                  <Td className="font-medium text-grafite">
                    <span>{p.nome}</span>
                    {ehVoce && <Badge v="cinza" className="ml-2">Você</Badge>}
                    {/* 🔴 QUEM LIGA PRECISA DE RAMAL PRÓPRIO, senão a ligação
                        dela cai no balde comum e o painel por vendedora não
                        existe. Aqui a falta fica visível na lista, não só na
                        hora em que alguém tenta ligar e nada acontece. */}
                    {ramalPorUsuario.has(p.user_id) &&
                      (ramalPorUsuario.get(p.user_id) ? (
                        <span className="ml-2 text-xs text-gray-400 tnum">ramal {ramalPorUsuario.get(p.user_id)}</span>
                      ) : (
                        <Link href={`/painel/equipe/${p.user_id}`} className="ml-2 align-middle">
                          <Badge v="amarelo">sem ramal</Badge>
                        </Link>
                      ))}
                  </Td>

                  {/* Papel: badge + troca inline (server action) */}
                  <Td>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge v={badgePapel(p.papel)}>{rotuloPapel(p.papel)}</Badge>
                      <form action={mudarPapel} className="flex items-center gap-1.5">
                        <input type="hidden" name="user_id" value={p.user_id} />
                        <Select name="papel" defaultValue={p.papel} className="w-40 py-1 text-xs">
                          {papelForaCatalogo && (
                            <option value={p.papel}>{p.papel} (legado)</option>
                          )}
                          {PAPEIS.map((papel) => (
                            <option key={papel.valor} value={papel.valor}>
                              {papel.rotulo}
                            </option>
                          ))}
                        </Select>
                        <Btn variante="fantasma" className="px-2.5 py-1 text-xs">
                          Salvar
                        </Btn>
                      </form>
                    </div>
                  </Td>

                  {/* Cargo = template de telas. Sem cargo, vale o padrão do papel. */}
                  <Td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <form action={definirCargoDaPessoa} className="flex items-center gap-1.5">
                        <input type="hidden" name="user_id" value={p.user_id} />
                        <Select name="cargo_id" defaultValue={p.cargo_id ?? ''} className="w-44 py-1 text-xs">
                          <option value="">— padrão do papel —</option>
                          {cargos.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nome}
                            </option>
                          ))}
                        </Select>
                        <Btn variante="fantasma" className="px-2.5 py-1 text-xs">
                          Salvar
                        </Btn>
                      </form>
                      {p.telas !== null && p.telas !== undefined && (
                        <Badge v="amarelo" className="whitespace-nowrap">
                          acesso personalizado
                        </Badge>
                      )}
                      <Link
                        href={`/painel/equipe/${p.user_id}`}
                        className="text-[11px] font-semibold text-verde-escuro hover:underline"
                      >
                        ajustar telas
                      </Link>
                    </div>
                  </Td>

                  {/* Situação */}
                  <Td>
                    {p.ativo ? <Badge v="verde">Ativo</Badge> : <Badge v="cinza">Inativo</Badge>}
                  </Td>

                  {/* Ativar / desativar + redefinir senha */}
                  <Td className="text-right">
                    {/* SENHA NOVA GERADA, não digitada pelo admin (Rodrigo,
                        07/08/2026). Senha escolhida à mão vira "toledo123" em
                        todo mundo — e a que o admin inventa é a que ele lembra,
                        o que o deixa entrar como a vendedora depois. */}
                    <form action={redefinirSenha} className="mr-2 inline-block">
                      <input type="hidden" name="user_id" value={p.user_id} />
                      <Btn
                        variante="fantasma"
                        className="px-3 py-1.5 text-xs"
                        title="Gera uma senha nova e mostra uma vez, para você repassar"
                      >
                        Redefinir senha
                      </Btn>
                    </form>
                    <form action={alternarAtivoPessoa} className="inline-block">
                      <input type="hidden" name="user_id" value={p.user_id} />
                      <input type="hidden" name="ativar" value={String(!p.ativo)} />
                      {p.ativo ? (
                        <Btn
                          variante="perigo"
                          className="px-3 py-1.5 text-xs"
                          disabled={ehVoce}
                          title={ehVoce ? 'Você não pode desativar o seu próprio acesso.' : undefined}
                        >
                          Desativar
                        </Btn>
                      ) : (
                        <Btn variante="primario" className="px-3 py-1.5 text-xs">
                          Reativar
                        </Btn>
                      )}
                    </form>
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Tabela>
      )}

      <p className="mt-4 text-xs text-gray-400">
        Papel <b>Vendedor</b> entra no funil do CRM e enxerga apenas a própria carteira. Os demais papéis
        liberam os módulos correspondentes (PCP, Produção, Logística, Financeiro). Administrador acessa tudo.
      </p>
    </div>
  )
}
