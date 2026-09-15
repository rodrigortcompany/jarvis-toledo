// Acessos de UMA pessoa — o ajuste fino em cima do cargo.
//
// PEDIDO (Rodrigo, 29/07/2026): "escolher CADA tela que os funcionários terão
// acesso". O cargo resolve o caso comum; esta tela resolve a exceção ("a Vera
// também precisa ver o Estoque"), sem obrigar a criar um cargo pra uma pessoa.
//
// ⚠️ Seguir o cargo grava NULL, não `[]`. Um significa "não configurado" (cai
// pro cargo/papel) e o outro "configurado pra não ver nada" — trocar os dois é
// o jeito clássico de trancar alguém do lado de fora sem entender por quê.

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db } from '@/lib/data'
import { Badge, Btn, Card, PageHeader } from '@/components/ui'
import { guardEquipe } from '@/app/painel/crm/shared'
import { ROTULO_DA_TELA, TODAS_AS_TELAS, telasPadraoDoPapel } from '@/app/painel/nav'
import { normalizarTelas, origemDaPermissao, telasPermitidas } from '@/domain/permissoes'
import { rotuloPapel } from '@/app/painel/equipe/papeis'
import { definirTelasDaPessoa } from '@/app/painel/equipe/cargos/actions'
import { SeletorTelas } from '@/app/painel/equipe/cargos/seletor-telas'
import { criarRamalApi4com, editarCadastroPessoa } from '@/app/painel/equipe/actions'
import { FormCadastro } from '@/app/painel/equipe/form-cadastro'
import { emailDoLogin } from '@/lib/auth-admin'

const EXPLICACAO: Record<string, string> = {
  admin: 'É administrador — enxerga todas as telas, sempre.',
  usuario: 'Tem acesso personalizado: as telas abaixo valem, ignorando o cargo.',
  cargo: 'Segue o cargo. Marque telas abaixo só se precisar fugir do padrão dele.',
  papel: 'Sem cargo — segue o acesso padrão do papel.',
}

export default async function AcessosDaPessoaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardEquipe()
  const { id } = await params
  const sp = await searchParams

  const { data } = await db()
    .from('toledo_profiles')
    .select('user_id, nome, papel, ativo, telas, cargo_id, cargo:cargo_id(nome, telas, ativo)')
    .eq('user_id', id)
    .maybeSingle()
  if (!data) notFound()

  // 🔴 RAMAL É REQUISITO DE RELATÓRIO, NÃO CONFORTO (Rodrigo, 21/08/2026:
  // "cada vendedor tem que ter um ramal mesmo, obrigatório"). Sem ramal próprio
  // a ligação cai num balde só e o painel POR vendedora deixa de existir — e
  // isso não se separa depois, o dado nasce misturado.
  //
  // Fica invisível até alguém tentar ligar; por isso a tela cobra.
  const { data: vend } = await db()
    .from('toledo_vendedores')
    .select('user_id, ramal_api4com')
    .eq('user_id', id)
    .maybeSingle()
  const ramal = String(vend?.ramal_api4com ?? '').trim()
  const email = await emailDoLogin(id)
  // Quem liga: vendedor e admin (o Kaique tem o 1000). Quem não liga não precisa
  // de assento pago.
  const precisaDeRamal = Boolean(vend) || data.papel === 'vendedor' || data.papel === 'admin'

  const p = data as unknown as {
    user_id: string
    nome: string
    papel: string
    ativo: boolean
    telas: unknown
    cargo: { nome: string; telas: unknown; ativo: boolean } | null
  }

  const cargoAtivo = p.cargo?.ativo ? p.cargo : null
  const fontes = {
    papel: p.papel,
    telasUsuario: normalizarTelas(p.telas, TODAS_AS_TELAS),
    telasCargo: cargoAtivo ? normalizarTelas(cargoAtivo.telas, TODAS_AS_TELAS) : null,
    padraoDoPapel: telasPadraoDoPapel(p.papel),
  }
  const origem = origemDaPermissao(fontes)
  const efetivas = telasPermitidas(fontes, TODAS_AS_TELAS)
  const segueCargo = fontes.telasUsuario === null

  return (
    <div>
      <PageHeader
        titulo={p.nome}
        sub="Cadastro, telefonia e as telas que esta pessoa enxerga"
        acoes={
          <Link
            href="/painel/equipe"
            className="rounded-lg border border-gray-300 px-3.5 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50"
          >
            ← Equipe
          </Link>
        }
      />

      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}
      {sp.ok && <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>}

      {/* O ADMIN EDITA TUDO (Rodrigo, 14/09/2026): nome, e-mail de login e senha. */}
      <Card className="mb-4 p-4">
        <p className="mb-3 text-sm font-bold text-grafite">Cadastro</p>
        {email === null && (
          <p className="mb-3 text-[11px] font-semibold text-amber-800">Não foi possível ler o e-mail de login agora. Salvar exige o e-mail preenchido.</p>
        )}
        <FormCadastro acao={editarCadastroPessoa} userId={p.user_id} nome={p.nome} email={email} pedirSenhaAtual={false} />
      </Card>

      {precisaDeRamal && (
        <Card className={ramal ? 'mb-4 p-4' : 'mb-4 border-amber-300 bg-amber-50/70 p-4'}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-grafite">
                Telefonia · {ramal ? `Ramal ${ramal}` : 'Sem ramal'}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-gray-600">
                {ramal ? (
                  <>As ligações desta pessoa entram no painel dela. A senha do ramal fica na central — o webphone busca sozinho.</>
                ) : (
                  <>
                    Não consegue ligar pelo sistema, e as ligações dela não aparecem separadas no painel.{' '}
                    {/* O custo dito ANTES do clique: desde ago/2025 a API4COM
                        cobra mensalidade por ramal. Botão que gasta dinheiro do
                        cliente sem avisar é o que esta linha evita. */}
                    <strong className="text-amber-900">Criar ramal gera mensalidade na API4COM.</strong>
                  </>
                )}
              </p>
            </div>
            {!ramal && (
              <form action={criarRamalApi4com} className="shrink-0">
                <input type="hidden" name="user_id" value={p.user_id} />
                <Btn type="submit">Criar ramal na API4COM</Btn>
              </form>
            )}
          </div>
        </Card>
      )}

      <Card className="mb-6 p-4">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Badge v="cinza">{rotuloPapel(p.papel)}</Badge>
          {precisaDeRamal && (
            <Badge v={ramal ? 'verde' : 'amarelo'}>{ramal ? `ramal ${ramal}` : 'sem ramal'}</Badge>
          )}
          {cargoAtivo ? <Badge v="azul">cargo: {cargoAtivo.nome}</Badge> : <Badge v="cinza">sem cargo</Badge>}
          <Badge v={p.ativo ? 'verde' : 'cinza'}>{p.ativo ? 'ativo' : 'inativo'}</Badge>
          <Badge v="verde">{efetivas.length} telas hoje</Badge>
        </div>
        <p className="text-sm text-gray-600">{EXPLICACAO[origem]}</p>
        {origem !== 'admin' && efetivas.length > 0 && (
          <p className="mt-2 text-xs leading-relaxed text-gray-500">
            Hoje enxerga: {efetivas.map((t) => ROTULO_DA_TELA[t] ?? t).join(' · ')}
          </p>
        )}
      </Card>

      {p.papel === 'admin' ? (
        <Card className="border-gray-200 bg-gray-50/60 p-4 text-sm text-gray-600">
          Administrador enxerga tudo por regra do sistema, e isso não é configurável — é o que garante que sempre exista
          alguém capaz de consertar uma permissão errada. Para restringir esta pessoa, mude o papel dela primeiro.
        </Card>
      ) : (
        <Card className="p-4">
          <form action={definirTelasDaPessoa} className="space-y-4">
            <input type="hidden" name="user_id" value={p.user_id} />

            <label className="flex items-start gap-2 rounded-lg border border-gray-200 bg-gray-50/60 p-3 text-sm">
              <input
                type="checkbox"
                name="seguir_cargo"
                defaultChecked={segueCargo}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-verde focus:ring-verde"
              />
              <span>
                <strong className="text-grafite">Seguir o cargo</strong>
                <span className="block text-gray-600">
                  Marcado, esta pessoa acompanha automaticamente o cargo{cargoAtivo ? ` "${cargoAtivo.nome}"` : ' (ou o padrão do papel)'} — inclusive quando ele mudar. Desmarque só pra fazer exceção.
                </span>
              </span>
            </label>

            <SeletorTelas marcadas={fontes.telasUsuario ?? efetivas} />

            <Btn type="submit">Salvar acessos</Btn>
          </form>
        </Card>
      )}
    </div>
  )
}
