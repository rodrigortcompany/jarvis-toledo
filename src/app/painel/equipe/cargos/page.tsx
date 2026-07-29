// Cargos & Acessos — o admin monta os templates de permissão.
//
// PEDIDO (Rodrigo, 29/07/2026): "escolher CADA tela que os funcionários terão
// acesso, e criar cargos para esses templates."
//
// Um cargo é só uma lista de telas com nome. Quem não tem cargo continua no
// padrão do papel — por isso criar cargo aqui não mexe em ninguém até que
// alguém seja atribuído a ele (isso se faz na tela de Equipe).

import { db } from '@/lib/data'
import { Badge, Btn, Card, Input, Label, PageHeader, Textarea } from '@/components/ui'
import { guardEquipe } from '@/app/painel/crm/shared'
import { ROTULO_DA_TELA, TODAS_AS_TELAS } from '@/app/painel/nav'
import { normalizarTelas } from '@/domain/permissoes'
import { alternarCargoAtivo, criarCargo, salvarCargo } from './actions'
import { SeletorTelas } from './seletor-telas'

interface CargoRow {
  id: string
  nome: string
  descricao: string | null
  telas: unknown
  ativo: boolean
}

export default async function CargosPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string; editar?: string }>
}) {
  await guardEquipe()
  const sp = await searchParams

  const [{ data: cargosData, error }, { data: pessoasData }] = await Promise.all([
    db().from('toledo_cargos').select('id, nome, descricao, telas, ativo').order('nome'),
    db().from('toledo_profiles').select('cargo_id').not('cargo_id', 'is', null),
  ])
  if (error) throw new Error('Erro ao carregar os cargos.')

  const cargos = (cargosData ?? []) as unknown as CargoRow[]
  // Quantas pessoas em cada cargo — o admin precisa ver o impacto antes de mexer.
  const porCargo = new Map<string, number>()
  for (const p of (pessoasData ?? []) as { cargo_id: string }[]) {
    porCargo.set(p.cargo_id, (porCargo.get(p.cargo_id) ?? 0) + 1)
  }

  const emEdicao = sp.editar ? cargos.find((c) => c.id === sp.editar) : undefined

  return (
    <div>
      <PageHeader
        titulo="Cargos & Acessos"
        sub="Modelos de permissão: escolha exatamente quais telas cada cargo enxerga"
      />

      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}
      {sp.ok && <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>}

      <Card className="mb-6 border-gray-200 bg-gray-50/60 p-3 text-sm text-gray-600">
        Quem <strong>não tem cargo</strong> continua com o acesso padrão do papel dele. O cargo só passa a valer quando
        você atribui a pessoa a ele, na tela de <strong>Equipe</strong>. Administrador enxerga tudo sempre — é o que
        garante que dá pra consertar uma configuração errada.
      </Card>

      {/* ── Criar / editar ─────────────────────────────────────────────── */}
      <Card className="mb-6 p-4">
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-verde-escuro">
          {emEdicao ? `Editando: ${emEdicao.nome}` : 'Novo cargo'}
        </h2>
        <form action={emEdicao ? salvarCargo : criarCargo} className="space-y-4">
          {emEdicao && <input type="hidden" name="id" value={emEdicao.id} />}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Nome do cargo</Label>
              <Input name="nome" defaultValue={emEdicao?.nome ?? ''} placeholder="Ex.: Gerente/Coordenador" required />
            </div>
            <div>
              <Label>Descrição (opcional)</Label>
              <Textarea
                name="descricao"
                rows={1}
                defaultValue={emEdicao?.descricao ?? ''}
                placeholder="O que esse cargo faz no dia a dia"
              />
            </div>
          </div>

          <SeletorTelas
            key={emEdicao?.id ?? 'novo'}
            marcadas={emEdicao ? (normalizarTelas(emEdicao.telas, TODAS_AS_TELAS) ?? []) : []}
          />

          <div className="flex gap-2">
            <Btn type="submit">{emEdicao ? 'Salvar cargo' : 'Criar cargo'}</Btn>
            {emEdicao && (
              <a
                href="/painel/equipe/cargos"
                className="rounded-lg border border-gray-300 px-3.5 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50"
              >
                Cancelar
              </a>
            )}
          </div>
        </form>
      </Card>

      {/* ── Lista ──────────────────────────────────────────────────────── */}
      <div className="grid gap-3 lg:grid-cols-2">
        {cargos.map((c) => {
          const telas = normalizarTelas(c.telas, TODAS_AS_TELAS) ?? []
          const pessoas = porCargo.get(c.id) ?? 0
          return (
            <Card key={c.id} className={`p-4 ${c.ativo ? '' : 'opacity-60'}`}>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-grafite">{c.nome}</h3>
                <div className="flex items-center gap-2">
                  <Badge v={c.ativo ? 'verde' : 'cinza'}>{c.ativo ? 'ativo' : 'desativado'}</Badge>
                  <Badge v="azul">{telas.length} telas</Badge>
                  {pessoas > 0 && <Badge v="amarelo">{pessoas} pessoa(s)</Badge>}
                </div>
              </div>
              {c.descricao && <p className="mb-2 text-sm text-gray-600">{c.descricao}</p>}

              <p className="mb-3 text-xs leading-relaxed text-gray-500">
                {telas.length === 0
                  ? 'Nenhuma tela marcada — quem estiver neste cargo não vê nada.'
                  : telas
                      .slice(0, 6)
                      .map((t) => ROTULO_DA_TELA[t] ?? t)
                      .join(' · ') + (telas.length > 6 ? ` · +${telas.length - 6}` : '')}
              </p>

              <div className="flex gap-2">
                <a
                  href={`/painel/equipe/cargos?editar=${c.id}`}
                  className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Editar telas
                </a>
                <form action={alternarCargoAtivo}>
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="ativar" value={String(!c.ativo)} />
                  <button
                    type="submit"
                    className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    {c.ativo ? 'Desativar' : 'Reativar'}
                  </button>
                </form>
              </div>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
