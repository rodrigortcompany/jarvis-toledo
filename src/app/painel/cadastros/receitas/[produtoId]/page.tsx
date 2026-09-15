// Cadastros → Receitas → Editor por produto — clone funcional dos prints 137–142:
// BASE (material + qtd/m² + face) · VARIANTES de isolante (nome, tipo, espessura,
// itens) · box de ajuda azul do original (FILME/PINTURA). Consumo consolidado por
// m² exibido por variante (aceite spec §9: sanduíche EPS 30 = 7,4 kg galvalume +
// 0,15 kg cola + 1 un EPS Trapézio 30).

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db, fmtNum } from '@/lib/data'
import { Badge, Btn, Card, Input, Label, PageHeader, Select, Vazio } from '@/components/ui'
import {
  FACES,
  guardCadastros,
  rotuloTipoProduto,
  rotuloUnidade,
  type MaterialRow,
  type ProdutoRow,
  type ReceitaBaseItemRow,
  type ReceitaVarianteItemRow,
  type ReceitaVarianteRow,
} from '@/app/painel/cadastros/shared'
import { Alerta, Banner, BoxAjuda, CadastrosTabs } from '@/app/painel/cadastros/partes'
import {
  adicionarItemBase,
  adicionarItemVariante,
  atualizarItemBase,
  atualizarItemVariante,
  atualizarVariante,
  criarReceita,
  criarVariante,
  removerItemBase,
  removerItemVariante,
  removerVariante,
} from '@/app/painel/cadastros/actions'

interface ItemQtd {
  material_id: string
  qtd_por_metro: number
}

/** Consolida base + itens da variante por material (só exibição — a explosão real vive em src/domain/receita.ts). */
function consolidarPorMaterial(itens: ItemQtd[]): ItemQtd[] {
  const mapa = new Map<string, number>()
  for (const i of itens) mapa.set(i.material_id, (mapa.get(i.material_id) ?? 0) + Number(i.qtd_por_metro))
  return [...mapa.entries()].map(([material_id, qtd_por_metro]) => ({ material_id, qtd_por_metro }))
}

function ResumoConsumo({ itens, materiais, por = 'm²' }: { itens: ItemQtd[]; materiais: Map<string, MaterialRow>; por?: string }) {
  if (itens.length === 0) return null
  const consolidado = consolidarPorMaterial(itens)
  let kgPorM2: number | null = 0
  for (const c of consolidado) {
    const peso = materiais.get(c.material_id)?.peso_kg_por_unidade
    if (peso == null || kgPorM2 == null) kgPorM2 = null
    else kgPorM2 += c.qtd_por_metro * Number(peso)
  }
  return (
    <div className="mt-3 rounded-lg bg-gray-50 border border-gray-200 px-3 py-2 text-xs text-gray-600">
      <span className="font-semibold uppercase tracking-wide text-gray-500">Consumo por {por}: </span>
      {consolidado
        .map((c) => {
          const m = materiais.get(c.material_id)
          return `${fmtNum(c.qtd_por_metro)} ${rotuloUnidade(m?.unidade ?? '?')} ${m?.nome ?? '?'}`
        })
        .join(' + ')}
      {' · '}
      <span className="font-semibold">
        peso {kgPorM2 != null ? `≈ ${fmtNum(kgPorM2)} kg/${por}` : 'incompleto (material sem peso/un)'}
      </span>
    </div>
  )
}

interface BaseItemComNome extends ReceitaBaseItemRow {
  material: { nome: string } | null
}
interface VarItemComNome extends ReceitaVarianteItemRow {
  material: { nome: string } | null
}

function SelectMaterial({ nome, atual, materiais, por = 'm²' }: { nome: string; atual?: string; materiais: MaterialRow[]; por?: string }) {
  return (
    <Select name={nome} required defaultValue={atual ?? ''}>
      <option value="" disabled>
        Escolha o material…
      </option>
      {materiais.map((m) => (
        <option key={m.id} value={m.id}>
          {m.nome} ({rotuloUnidade(m.unidade)}/{por})
        </option>
      ))}
    </Select>
  )
}

export default async function EditorReceitaPage({
  params,
  searchParams,
}: {
  params: Promise<{ produtoId: string }>
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardCadastros()
  const { produtoId } = await params
  const sp = await searchParams

  const svc = db()
  const [{ data: produto }, { data: receita }, rMateriais] = await Promise.all([
    svc.from('toledo_produtos').select('*').eq('id', produtoId).maybeSingle(),
    svc.from('toledo_receitas').select('id, produto_id').eq('produto_id', produtoId).maybeSingle(),
    svc.from('toledo_materiais').select('*').eq('ativo', true).order('categoria').order('nome'),
  ])
  if (!produto) notFound()
  const p = produto as unknown as ProdutoRow
  const materiais = (rMateriais.data ?? []) as unknown as MaterialRow[]
  const materiaisPorId = new Map(materiais.map((m) => [m.id, m]))

  // ── Sem receita ainda: criar ──
  if (!receita) {
    return (
      <div>
        <PageHeader titulo={`Receita — ${p.nome}`} sub={rotuloTipoProduto(p.tipo)} />
        <CadastrosTabs ativa="receitas" />
        <Banner erro={sp.erro} ok={sp.ok} />
        <Card className="p-8 text-center">
          <p className="text-sm text-gray-600 mb-4">
            Este produto ainda não tem receita. Sem receita não existe consumo teórico nem peso de carga.
          </p>
          <form action={criarReceita} className="inline-block">
            <input type="hidden" name="produto_id" value={p.id} />
            <Btn>Criar receita deste tipo</Btn>
          </form>
        </Card>
      </div>
    )
  }

  const receitaId = String(receita.id)
  const [rBase, rVariantes, rVarItens] = await Promise.all([
    svc
      .from('toledo_receita_base_itens')
      .select('*, material:toledo_materiais(nome)')
      .eq('receita_id', receitaId)
      .order('id'),
    svc.from('toledo_receita_variantes').select('*').eq('receita_id', receitaId).order('nome'),
    svc.from('toledo_receita_variante_itens').select('*, material:toledo_materiais(nome)').order('id'),
  ])
  const base = (rBase.data ?? []) as unknown as BaseItemComNome[]
  const variantes = (rVariantes.data ?? []) as unknown as ReceitaVarianteRow[]
  const idsVariantes = new Set(variantes.map((v) => v.id))
  const itensPorVariante = new Map<string, VarItemComNome[]>()
  for (const it of (rVarItens.data ?? []) as unknown as VarItemComNome[]) {
    if (!idsVariantes.has(it.variante_id)) continue
    const lista = itensPorVariante.get(it.variante_id) ?? []
    lista.push(it)
    itensPorVariante.set(it.variante_id, lista)
  }

  // PEÇA (cumieira, 15/09/2026): a receita é POR PEÇA — a OP multiplica pelas
  // peças do pedido, não por metros.
  const por = p.unidade_venda === 'UN' ? 'peça' : 'm²'
  const temPintura = (p.atributos.cores ?? []).length > 0
  const semFaceSuperior = temPintura && !base.some((b) => b.papel === 'FACE_SUPERIOR')

  return (
    <div>
      <PageHeader
        titulo={`Receita — ${p.nome}`}
        sub={`${rotuloTipoProduto(p.tipo)} · quantidades sempre POR ${por === 'peça' ? 'PEÇA' : 'm² de telha'}`}
        acoes={
          <Link href="/painel/cadastros/receitas" className="text-sm font-semibold text-gray-500 hover:text-gray-800">
            ← Todas as receitas
          </Link>
        }
      />
      <CadastrosTabs ativa="receitas" />
      <Banner erro={sp.erro} ok={sp.ok} />

      <div className="mb-4">
        <BoxAjuda>
          <strong>Como o sistema monta o consumo:</strong> soma a BASE (sempre entra) com UMA variante — casada pelo
          isolante do item (tipo + espessura). <strong>PINTURA SUPERIOR/INFERIOR</strong> troca a bobina da face pela
          bobina da cor (mapa de pintura). <strong>PINTURA ELETROSTÁTICA</strong> não troca bobina — a cor é do próprio
          aço. <strong>FILME:</strong> produto com filme plástico usa uma variante que contenha o item “Filme plástico”.
        </BoxAjuda>
      </div>

      {semFaceSuperior && (
        <Alerta>
          Este produto tem cores de pintura cadastradas, mas a base não tem item marcado como <strong>face superior</strong> —
          a substituição PINTURA SUPERIOR &lt;cor&gt; não vai encontrar o que trocar.
        </Alerta>
      )}

      {/* ── BASE ── */}
      <Card className="p-5 mb-6">
        <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500 mb-1">Base (sempre entra)</h2>
        <p className="text-xs text-gray-500 mb-4">
          Marque a face da bobina (superior/inferior) — é o que a pintura substitui. Cola e afins ficam sem face.
        </p>

        {base.length === 0 ? (
          <Vazio msg="Base vazia — adicione a bobina de aço e os insumos fixos." />
        ) : (
          base.map((item) => (
            <div key={item.id} className="flex flex-wrap items-end gap-3 border-b border-gray-100 py-3 first:pt-0">
              <form action={atualizarItemBase} className="flex flex-wrap items-end gap-3 grow">
                <input type="hidden" name="produto_id" value={p.id} />
                <input type="hidden" name="item_id" value={item.id} />
                <label className="block grow min-w-56">
                  <Label>Material</Label>
                  <SelectMaterial por={por} nome="material_id" atual={item.material_id} materiais={materiais} />
                </label>
                <label className="block w-32">
                  <Label>Qtd / {por}</Label>
                  <Input name="qtd_por_metro" inputMode="decimal" required defaultValue={String(item.qtd_por_metro)} />
                </label>
                <label className="block w-44">
                  <Label>Face (papel)</Label>
                  <Select name="papel" defaultValue={item.papel ?? ''}>
                    <option value="">— sem face —</option>
                    {FACES.map((f) => (
                      <option key={f.valor} value={f.valor}>
                        {f.rotulo}
                      </option>
                    ))}
                  </Select>
                </label>
                <Btn variante="secundario" className="px-3 py-2">
                  Salvar
                </Btn>
              </form>
              <form action={removerItemBase}>
                <input type="hidden" name="produto_id" value={p.id} />
                <input type="hidden" name="item_id" value={item.id} />
                <Btn variante="perigo" className="px-3 py-2">
                  Remover
                </Btn>
              </form>
            </div>
          ))
        )}

        <form action={adicionarItemBase} className="flex flex-wrap items-end gap-3 mt-4 pt-4 border-t border-dashed border-gray-200">
          <input type="hidden" name="produto_id" value={p.id} />
          <input type="hidden" name="receita_id" value={receitaId} />
          <label className="block grow min-w-56">
            <Label>+ Material</Label>
            <SelectMaterial por={por} nome="material_id" materiais={materiais} />
          </label>
          <label className="block w-32">
            <Label>Qtd / {por}</Label>
            <Input name="qtd_por_metro" inputMode="decimal" required placeholder="ex.: 3,7" />
          </label>
          <label className="block w-44">
            <Label>Face (papel)</Label>
            <Select name="papel" defaultValue="">
              <option value="">— sem face —</option>
              {FACES.map((f) => (
                <option key={f.valor} value={f.valor}>
                  {f.rotulo}
                </option>
              ))}
            </Select>
          </label>
          <Btn>Adicionar à base</Btn>
        </form>

        <ResumoConsumo por={por} itens={base} materiais={materiaisPorId} />
      </Card>

      {/* ── VARIANTES ── */}
      <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500 mb-2">
        Variantes de isolante <span className="normal-case font-normal text-gray-400">(uma por tipo + espessura)</span>
      </h2>

      {variantes.length === 0 && (
        <Card className="mb-4">
          <Vazio msg="Sem variantes — telha simples usa só a base. Sanduíche/forro precisa de uma variante por isolante." />
        </Card>
      )}

      {variantes.map((v) => {
        const itens = itensPorVariante.get(v.id) ?? []
        return (
          <Card key={v.id} className="p-5 mb-4">
            <div className="flex flex-wrap items-end gap-3 mb-1">
              <form action={atualizarVariante} className="flex flex-wrap items-end gap-3 grow">
                <input type="hidden" name="produto_id" value={p.id} />
                <input type="hidden" name="variante_id" value={v.id} />
                <label className="block grow min-w-44">
                  <Label>Nome da variante</Label>
                  <Input name="nome" required defaultValue={v.nome} placeholder="ex.: EPS 30 MM" />
                </label>
                <label className="block w-44">
                  <Label>Tipo de isolante</Label>
                  <Input name="tipo_isolante" defaultValue={v.tipo_isolante ?? ''} placeholder="EPS TRAPEZIO / PIR" />
                </label>
                <label className="block w-32">
                  <Label>Espessura (mm)</Label>
                  <Input name="espessura_mm" inputMode="decimal" defaultValue={v.espessura_mm != null ? String(v.espessura_mm) : ''} />
                </label>
                <Btn variante="secundario" className="px-3 py-2">
                  Salvar
                </Btn>
              </form>
              <form action={removerVariante}>
                <input type="hidden" name="produto_id" value={p.id} />
                <input type="hidden" name="variante_id" value={v.id} />
                <Btn variante="perigo" className="px-3 py-2">
                  Remover variante
                </Btn>
              </form>
            </div>
            {v.tipo_isolante && (
              <p className="text-xs text-gray-500 mb-3">
                Casa com item do pedido de isolante <Badge v="azul">{v.tipo_isolante}</Badge>{' '}
                {v.espessura_mm != null && <Badge v="azul">{fmtNum(Number(v.espessura_mm), 0)} MM</Badge>}
              </p>
            )}

            {/* Itens da variante */}
            {itens.length === 0 ? (
              <Vazio msg="Variante sem itens — adicione o isolante (1 un/m²)." />
            ) : (
              itens.map((it) => (
                <div key={it.id} className="flex flex-wrap items-end gap-3 border-b border-gray-100 py-3">
                  <form action={atualizarItemVariante} className="flex flex-wrap items-end gap-3 grow">
                    <input type="hidden" name="produto_id" value={p.id} />
                    <input type="hidden" name="item_id" value={it.id} />
                    <label className="block grow min-w-56">
                      <Label>Material</Label>
                      <SelectMaterial por={por} nome="material_id" atual={it.material_id} materiais={materiais} />
                    </label>
                    <label className="block w-32">
                      <Label>Qtd / {por}</Label>
                      <Input name="qtd_por_metro" inputMode="decimal" required defaultValue={String(it.qtd_por_metro)} />
                    </label>
                    <Btn variante="secundario" className="px-3 py-2">
                      Salvar
                    </Btn>
                  </form>
                  <form action={removerItemVariante}>
                    <input type="hidden" name="produto_id" value={p.id} />
                    <input type="hidden" name="item_id" value={it.id} />
                    <Btn variante="perigo" className="px-3 py-2">
                      Remover
                    </Btn>
                  </form>
                </div>
              ))
            )}

            <form action={adicionarItemVariante} className="flex flex-wrap items-end gap-3 mt-4 pt-4 border-t border-dashed border-gray-200">
              <input type="hidden" name="produto_id" value={p.id} />
              <input type="hidden" name="variante_id" value={v.id} />
              <label className="block grow min-w-56">
                <Label>+ Material</Label>
                <SelectMaterial por={por} nome="material_id" materiais={materiais} />
              </label>
              <label className="block w-32">
                <Label>Qtd / {por}</Label>
                <Input name="qtd_por_metro" inputMode="decimal" required placeholder="ex.: 1" />
              </label>
              <Btn>Adicionar item</Btn>
            </form>

            {/* Base + variante = consumo total por m² */}
            <ResumoConsumo por={por} itens={[...base, ...itens]} materiais={materiaisPorId} />
          </Card>
        )
      })}

      {/* Nova variante */}
      <Card className="p-5">
        <h3 className="text-sm font-bold uppercase tracking-wide text-gray-500 mb-3">+ Nova variante</h3>
        <form action={criarVariante} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="produto_id" value={p.id} />
          <input type="hidden" name="receita_id" value={receitaId} />
          <label className="block grow min-w-44">
            <Label>Nome (como aparece no PDF)</Label>
            <Input name="nome" required placeholder="ex.: EPS 30 MM / EPS 30 MM - LISO" />
          </label>
          <label className="block w-44">
            <Label>Tipo de isolante</Label>
            <Input name="tipo_isolante" placeholder="EPS TRAPEZIO / EPS BANDEJA / PIR" />
          </label>
          <label className="block w-32">
            <Label>Espessura (mm)</Label>
            <Input name="espessura_mm" inputMode="decimal" placeholder="30" />
          </label>
          <Btn>Criar variante</Btn>
        </form>
        <p className="text-xs text-gray-500 mt-2">
          Não pode repetir tipo + espessura na mesma receita. Variante “- LISO” do original = tipo EPS BANDEJA.
        </p>
      </Card>
    </div>
  )
}
