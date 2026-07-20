// Cadastros → Receitas: composição por tipo (visão geral) + mapa cor→bobina
// (toledo_materiais_pintura). Editor detalhado em /receitas/[produtoId].

import Link from 'next/link'
import { db } from '@/lib/data'
import { Badge, Btn, Card, Input, Label, PageHeader, Select, Tabela, Td, Th, Vazio } from '@/components/ui'
import {
  FACES,
  guardCadastros,
  rotuloTipoProduto,
  type MaterialRow,
  type PinturaRow,
  type ProdutoRow,
} from '@/app/painel/cadastros/shared'
import { Banner, BoxAjuda, CadastrosTabs } from '@/app/painel/cadastros/partes'
import { criarPintura, criarReceita, removerPintura } from '@/app/painel/cadastros/actions'

interface PinturaComMaterial extends PinturaRow {
  material: { nome: string } | null
}

export default async function ReceitasPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>
}) {
  await guardCadastros()
  const sp = await searchParams

  const svc = db()
  const [rProdutos, rReceitas, rBase, rVariantes, rPinturas, rBobinas] = await Promise.all([
    svc.from('toledo_produtos').select('*').order('nome'),
    svc.from('toledo_receitas').select('id, produto_id'),
    svc.from('toledo_receita_base_itens').select('id, receita_id'),
    svc.from('toledo_receita_variantes').select('id, receita_id'),
    svc.from('toledo_materiais_pintura').select('*, material:toledo_materiais(nome)').order('cor').order('face'),
    svc.from('toledo_materiais').select('*').eq('categoria', 'BOBINA').eq('ativo', true).order('nome'),
  ])
  if (rProdutos.error) throw new Error(`Erro ao carregar produtos: ${rProdutos.error.message}`)

  const produtos = (rProdutos.data ?? []) as unknown as ProdutoRow[]
  const receitaPorProduto = new Map((rReceitas.data ?? []).map((r) => [String(r.produto_id), String(r.id)]))
  const nBase = new Map<string, number>()
  for (const b of rBase.data ?? []) nBase.set(String(b.receita_id), (nBase.get(String(b.receita_id)) ?? 0) + 1)
  const nVar = new Map<string, number>()
  for (const v of rVariantes.data ?? []) nVar.set(String(v.receita_id), (nVar.get(String(v.receita_id)) ?? 0) + 1)
  const pinturas = (rPinturas.data ?? []) as unknown as PinturaComMaterial[]
  const bobinas = (rBobinas.data ?? []) as unknown as MaterialRow[]

  return (
    <div>
      <PageHeader
        titulo="Receitas (composição por tipo)"
        sub="O que entra em cada m² de telha — base + variantes de isolante + mapa de pintura"
      />
      <CadastrosTabs ativa="receitas" />
      <Banner erro={sp.erro} ok={sp.ok} />

      {/* ── Receitas por produto ── */}
      {produtos.length === 0 ? (
        <Card>
          <Vazio msg="Cadastre os produtos primeiro — a receita pendura no produto." />
        </Card>
      ) : (
        <Tabela className="mb-8">
          <thead>
            <tr>
              <Th>Produto</Th>
              <Th>Tipo</Th>
              <Th className="text-right">Itens na base</Th>
              <Th className="text-right">Variantes</Th>
              <Th>Receita</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {produtos.map((p) => {
              const receitaId = receitaPorProduto.get(p.id)
              const base = receitaId ? (nBase.get(receitaId) ?? 0) : 0
              const variantes = receitaId ? (nVar.get(receitaId) ?? 0) : 0
              return (
                <tr key={p.id} className={p.ativo ? '' : 'opacity-60'}>
                  <Td className="font-medium">
                    {receitaId ? (
                      <Link href={`/painel/cadastros/receitas/${p.id}`} className="hover:text-verde">
                        {p.nome}
                      </Link>
                    ) : (
                      p.nome
                    )}
                  </Td>
                  <Td>
                    <Badge v="azul">{rotuloTipoProduto(p.tipo)}</Badge>
                  </Td>
                  <Td className="text-right">{receitaId ? base : '—'}</Td>
                  <Td className="text-right">{receitaId ? variantes : '—'}</Td>
                  <Td>
                    {!receitaId ? (
                      <Badge v="vermelho">SEM RECEITA</Badge>
                    ) : base === 0 ? (
                      <Badge v="amarelo">BASE VAZIA</Badge>
                    ) : (
                      <Badge v="verde">OK</Badge>
                    )}
                  </Td>
                  <Td>
                    {receitaId ? (
                      <Link
                        href={`/painel/cadastros/receitas/${p.id}`}
                        className="text-sm font-semibold text-verde hover:underline"
                      >
                        Editar receita
                      </Link>
                    ) : (
                      <form action={criarReceita}>
                        <input type="hidden" name="produto_id" value={p.id} />
                        <Btn variante="fantasma" className="px-3 py-1.5 text-xs">
                          Criar receita
                        </Btn>
                      </form>
                    )}
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Tabela>
      )}

      {/* ── Mapa cor → bobina (pintura) ── */}
      <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500 mb-2">Pintura — mapa cor → bobina</h2>
      <div className="mb-4">
        <BoxAjuda>
          <strong>Como funciona a PINTURA:</strong> item com PINTURA SUPERIOR troca a bobina da face superior pela
          bobina da cor; PINTURA INFERIOR troca a face inferior. PINTURA ELETROSTÁTICA não troca bobina (a cor é do
          próprio aço). Cor sem linha aqui = venda barrada com “material de pintura não encontrado”. Grave a cor
          MAIÚSCULA sem acento (CERAMICA, não Cerâmica).
        </BoxAjuda>
      </div>

      {pinturas.length === 0 ? (
        <Card className="mb-4">
          <Vazio msg="Nenhuma cor mapeada ainda — sem o mapa, pintura não vende." />
        </Card>
      ) : (
        <Tabela className="mb-4">
          <thead>
            <tr>
              <Th>Cor</Th>
              <Th>Face</Th>
              <Th>Bobina usada</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {pinturas.map((pt) => (
              <tr key={pt.id}>
                <Td className="font-medium">{pt.cor}</Td>
                <Td>{pt.face === 'FACE_SUPERIOR' ? 'Face superior' : 'Face inferior'}</Td>
                <Td>{pt.material?.nome ?? '—'}</Td>
                <Td>
                  <form action={removerPintura}>
                    <input type="hidden" name="pintura_id" value={pt.id} />
                    <Btn variante="perigo" className="px-3 py-1.5 text-xs">
                      Remover
                    </Btn>
                  </form>
                </Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}

      <Card className="p-5">
        <h3 className="text-sm font-bold uppercase tracking-wide text-gray-500 mb-3">+ Mapear cor</h3>
        <form action={criarPintura} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <label className="block">
            <Label>Cor (MAIÚSCULA sem acento)</Label>
            <Input name="cor" required placeholder="ex.: BRANCO" />
          </label>
          <label className="block">
            <Label>Face</Label>
            <Select name="face" defaultValue="FACE_SUPERIOR">
              {FACES.map((f) => (
                <option key={f.valor} value={f.valor}>
                  {f.rotulo}
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <Label>Bobina da cor</Label>
            <Select name="material_id" required defaultValue="">
              <option value="" disabled>
                Escolha a bobina…
              </option>
              {bobinas.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nome}
                </option>
              ))}
            </Select>
          </label>
          <div>
            <Btn>Mapear</Btn>
          </div>
        </form>
        <p className="text-xs text-gray-500 mt-2">
          Cadastre as DUAS faces de toda cor — sobrar linha não custa nada; faltar linha barra a venda.
        </p>
      </Card>
    </div>
  )
}
