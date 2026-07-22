// Financeiro → Plano de contas gerencial (árvore) + centros de custo.
// Backbone de classificação do DRE. Template marcado ⚠️ até o contador validar.

import { db } from '@/lib/data'
import { Badge, Btn, Card, Input, Label, PageHeader, Select } from '@/components/ui'
import { guardFinanceiro } from '@/app/painel/financeiro/shared'
import { arvorePlanoContas, GRUPOS, type ContaPlano, type NoConta } from '@/domain/plano-contas'
import { adicionarConta, toggleConta, marcarPlanoValidado, adicionarCentro } from './actions'

const TIPOS_CENTRO = [
  { valor: 'PRODUCAO', rotulo: 'Produção' },
  { valor: 'COMERCIAL', rotulo: 'Comercial' },
  { valor: 'ADMINISTRATIVO', rotulo: 'Administrativo' },
  { valor: 'LOGISTICA', rotulo: 'Logística' },
]
function rotuloCentroTipo(t: string): string {
  return TIPOS_CENTRO.find((x) => x.valor === t)?.rotulo ?? t
}

function ContaNo({ no, nivel }: { no: NoConta; nivel: number }) {
  return (
    <>
      <li className="flex items-center justify-between gap-2 py-0.5" style={{ paddingLeft: `${nivel * 18}px` }}>
        <span className={no.ativo ? 'text-grafite' : 'text-gray-400 line-through'}>
          {no.codigo && <span className="mr-1.5 text-xs text-gray-400">{no.codigo}</span>}
          {no.nome}
          {no.tipo === 'SINTETICA' && <span className="ml-1.5 text-xs text-gray-400">(grupo)</span>}
        </span>
        {no.tipo === 'ANALITICA' && (
          <form action={toggleConta}>
            <input type="hidden" name="id" value={no.id} />
            <input type="hidden" name="ativar" value={no.ativo ? '0' : '1'} />
            <button className="text-xs text-gray-400 underline hover:text-gray-700">{no.ativo ? 'desativar' : 'reativar'}</button>
          </form>
        )}
      </li>
      {no.filhos.map((f) => (
        <ContaNo key={f.id} no={f} nivel={nivel + 1} />
      ))}
    </>
  )
}

export default async function PlanoContasPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardFinanceiro()
  const sp = await searchParams

  const [contasRes, cfgRes, centrosRes] = await Promise.all([
    db().from('toledo_fin_plano_contas').select('id, codigo, nome, grupo, parent_id, tipo, ordem, ativo'),
    db().from('toledo_fin_config').select('valor').eq('chave', 'plano_contas_status').maybeSingle(),
    db().from('toledo_fin_centro_custo').select('id, nome, tipo, ativo').order('nome'),
  ])
  const contas = (contasRes.data ?? []) as unknown as ContaPlano[]
  const arvore = arvorePlanoContas(contas)
  const validado = Boolean((cfgRes.data?.valor as { validado?: boolean } | undefined)?.validado)
  const centros = (centrosRes.data ?? []) as unknown as { id: string; nome: string; tipo: string; ativo: boolean }[]

  return (
    <div>
      <PageHeader titulo="Plano de contas" sub="Como o dinheiro é classificado — a espinha do DRE e dos relatórios" />

      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}
      {sp.ok && <Card className="mb-4 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">{sp.ok}</Card>}

      {!validado ? (
        <Card className="mb-6 border-amber-300 bg-amber-50 p-4">
          <p className="text-sm text-amber-900">
            <strong>⚠️ Template não validado.</strong> Este plano de contas é um rascunho industrial sugerido —{' '}
            <strong>valide com o seu contador</strong> antes de fechar o mês. Ajuste as contas ao lado e marque como validado quando estiver certo.
          </p>
          <form action={marcarPlanoValidado} className="mt-3">
            <input type="hidden" name="validado" value="1" />
            <Btn type="submit" variante="secundario">Marcar como validado com o contador</Btn>
          </form>
        </Card>
      ) : (
        <Card className="mb-6 flex items-center justify-between gap-3 border-verde/40 bg-verde-claro p-3 text-sm text-verde-escuro">
          <span>✓ Plano de contas validado com o contador.</span>
          <form action={marcarPlanoValidado}>
            <input type="hidden" name="validado" value="0" />
            <button className="text-xs underline">voltar a rascunho</button>
          </form>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {GRUPOS.map((g) => {
            const raizes = arvore.filter((n) => n.grupo === g.valor)
            if (raizes.length === 0) return null
            return (
              <Card key={g.valor} className="mb-4 p-4">
                <div className="mb-2 flex items-center gap-2">
                  <Badge v={g.sinal === 1 ? 'verde' : 'cinza'}>{g.sinal === 1 ? '+ entra' : '− reduz'}</Badge>
                  <h2 className="font-bold text-grafite">{g.rotulo}</h2>
                </div>
                <ul className="text-sm">
                  {raizes.map((raiz) => (
                    <ContaNo key={raiz.id} no={raiz} nivel={0} />
                  ))}
                </ul>
              </Card>
            )
          })}
        </div>

        <div>
          <Card className="mb-4 p-4">
            <h3 className="mb-3 font-bold text-grafite">Nova conta</h3>
            <form action={adicionarConta} className="space-y-2">
              <div>
                <Label>Grupo</Label>
                <Select name="grupo" defaultValue="" required>
                  <option value="">— escolha —</option>
                  {GRUPOS.map((g) => (
                    <option key={g.valor} value={g.valor}>
                      {g.rotulo}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Nome da conta</Label>
                <Input name="nome" placeholder="Ex.: Manutenção predial" required />
              </div>
              <div>
                <Label>Código (opcional)</Label>
                <Input name="codigo" placeholder="6.10" />
              </div>
              <div className="flex justify-end">
                <Btn type="submit">Adicionar</Btn>
              </div>
            </form>
          </Card>

          <Card className="p-4">
            <h3 className="mb-3 font-bold text-grafite">Centros de custo</h3>
            <ul className="mb-3 space-y-1 text-sm">
              {centros.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2">
                  <span className={c.ativo ? 'text-grafite' : 'text-gray-400 line-through'}>{c.nome}</span>
                  <Badge v="cinza">{rotuloCentroTipo(c.tipo)}</Badge>
                </li>
              ))}
            </ul>
            <form action={adicionarCentro} className="space-y-2 border-t border-gray-100 pt-3">
              <div>
                <Label>Novo centro</Label>
                <Input name="nome" placeholder="Ex.: Manutenção" required />
              </div>
              <div>
                <Label>Tipo</Label>
                <Select name="tipo" defaultValue="" required>
                  <option value="">— escolha —</option>
                  {TIPOS_CENTRO.map((t) => (
                    <option key={t.valor} value={t.valor}>
                      {t.rotulo}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex justify-end">
                <Btn type="submit" variante="fantasma">Adicionar centro</Btn>
              </div>
            </form>
          </Card>
        </div>
      </div>
    </div>
  )
}
