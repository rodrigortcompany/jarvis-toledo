// INSUMOS & CUSTOS — a origem do preço.
//
// PEDIDO (Rodrigo, 07/08/2026): "Dentro de Cadastros, terá os cadastros de
// INSUMOS (onde será atualizados os valores, assim como no html)".
//
// A tela é a mesma da calculadora do Kaique: à esquerda o que ele digita (preço
// de compra, impostos, frete, peso), à direita o que o sistema calcula sozinho.
// Ver a conta acontecer ao lado do campo é o que faz confiar no número —
// planilha some, fórmula visível fica.
//
// ⚠️ NÃO É <table>. Cada linha é um <form> próprio, e HTML não deixa um <form>
// envolver um <tr>. Com `form="id"` nos inputs o navegador até aceita, mas o
// botão perde o `useFormStatus` (ele só enxerga o form de que é descendente) e
// volta a dar duplo-submit. Grid resolve os dois de uma vez.

import Link from 'next/link'
import { db, fmtNum } from '@/lib/data'
import { Badge, Card, Input, PageHeader, Vazio } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { guardCadastros } from '@/app/painel/cadastros/shared'
import { CadastrosTabs } from '@/app/painel/cadastros/partes'
import { custoDoInsumo, freteIgnoradoNoLiquido, type Insumo } from '@/domain/custo-insumo'
import { salvarInsumo } from './actions'

type Origem = 'COR' | 'MATERIAL'

interface LinhaInsumo extends Insumo {
  origem: Origem
  /** Bobina que vende mas não tem material de estoque para consumir. */
  semMaterial?: boolean
  /** Chave de gravação: nome da cor ou nome do material. */
  chave: string
  /** Como aparece para quem lê. */
  rotulo: string
  /** Nome de estoque, quando difere do rótulo de venda. */
  codigo: string | null
  natural?: boolean
}

const n = (v: unknown): number => {
  const x = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(x) ? x : 0
}

/** As 13 colunas, uma vez só — cabeçalho e linhas têm que andar juntos. */
const GRID = 'grid grid-cols-[minmax(180px,1.3fr)_40px_86px_74px_70px_84px_78px_84px_84px_92px_98px_98px_76px] gap-1 items-center'

export default async function InsumosPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erro?: string }>
}) {
  await guardCadastros()
  const sp = await searchParams
  const svc = db()

  const [coresRes, matsRes] = await Promise.all([
    svc
      .from('toledo_cores')
      .select('nome, tipo, custo_bruto, icms_pct, ipi_pct, pis_cofins_pct, frete, peso_kg_por_metro, codigo_bobina, ordem, ativo, material_id')
      .in('tipo', ['NATURAL', 'PP'])
      .order('ordem'),
    svc
      .from('toledo_materiais')
      .select('nome, unidade, custo_referencia, icms_pct, ipi_pct, pis_cofins_pct, frete, peso_kg_por_metro, grupo_preco, chave_preco, rotulo_preco, ativo')
      .eq('usa_no_preco', true),
  ])

  type C = Record<string, unknown> & { nome: string; tipo: string }
  const bobinas: LinhaInsumo[] = ((coresRes.data ?? []) as unknown as C[]).map((c) => ({
    origem: 'COR',
    chave: c.nome,
    rotulo: c.nome,
    codigo: (c.codigo_bobina as string) ?? null,
    natural: c.tipo === 'NATURAL',
    semMaterial: c.material_id == null,
    custo_bruto: n(c.custo_bruto),
    icms_pct: n(c.icms_pct),
    ipi_pct: n(c.ipi_pct),
    pis_cofins_pct: n(c.pis_cofins_pct),
    frete: n(c.frete),
    unidade: 'kg',
    peso_kg_por_metro: n(c.peso_kg_por_metro),
  }))

  type M = Record<string, unknown> & { nome: string; unidade: string; grupo_preco: string | null }
  const mats = ((matsRes.data ?? []) as unknown as M[]).map<LinhaInsumo & { grupo: string }>((m) => ({
    origem: 'MATERIAL' as Origem,
    grupo: m.grupo_preco ?? 'OUTRO',
    chave: m.nome,
    rotulo: (m.rotulo_preco as string) ?? m.nome,
    codigo: m.nome,
    custo_bruto: n(m.custo_referencia),
    icms_pct: n(m.icms_pct),
    ipi_pct: n(m.ipi_pct),
    pis_cofins_pct: n(m.pis_cofins_pct),
    frete: n(m.frete),
    unidade: (m.unidade === 'kg' ? 'kg' : 'pc') as Insumo['unidade'],
    peso_kg_por_metro: n(m.peso_kg_por_metro),
  }))

  const grupos = [
    { titulo: 'Bobinas', nota: 'O aço da telha. Só bobina Natural aceita pintura eletrostática por cima.', linhas: bobinas },
    { titulo: 'Cola', nota: 'Entra em toda telha com isolante — termoacústica, termoforro e semitermo.', linhas: mats.filter((m) => m.grupo === 'COLA') },
    { titulo: 'EPS', nota: 'Isolante da termoacústica e da semitermo. O TM100/952 usa a bandeja trapezoidal, mais cara.', linhas: mats.filter((m) => m.grupo === 'ISOLANTE') },
    { titulo: 'EPS Forro', nota: 'Isolante da termoforro, que só roda no TM40/980.', linhas: mats.filter((m) => m.grupo === 'ISOLANTE_FORRO') },
  ]

  const todos: LinhaInsumo[] = [...bobinas, ...mats]
  const semCusto = todos.filter((i) => i.custo_bruto <= 0)
  const semPeso = todos.filter((i) => i.unidade === 'kg' && n(i.peso_kg_por_metro) <= 0)
  const freteMudo = todos.filter((i) => freteIgnoradoNoLiquido(i))
  const semMaterial = bobinas.filter((b) => b.semMaterial)

  return (
    <div>
      <PageHeader
        titulo="Insumos & custos"
        sub="Mexeu aqui, todo o catálogo se reprecifica — o preço nasce do custo, não de uma tabela congelada"
        acoes={
          <Link
            href="/painel/cadastros"
            className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            ← Cadastros
          </Link>
        }
      />
      <CadastrosTabs ativa="insumos" />

      {sp.ok && <Card className="mb-4 border-green-300 bg-green-50 p-3 text-sm text-green-800">{sp.ok}</Card>}
      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}

      {/* Insumo sem custo não dá erro: ele some da soma e a telha fica barata. */}
      {semCusto.length > 0 && (
        <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">
          ⚠️ {semCusto.length} insumo(s) sem custo de compra: <strong>{semCusto.map((i) => i.rotulo).join(', ')}</strong>.
          Enquanto estiverem assim, qualquer telha que os use fica mais barata do que deveria — sem nenhum aviso no
          orçamento.
        </Card>
      )}
      {semPeso.length > 0 && (
        <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">
          ⚠️ {semPeso.length} insumo(s) por quilo sem peso por metro:{' '}
          <strong>{semPeso.map((i) => i.rotulo).join(', ')}</strong>. Sem o peso, o insumo entra valendo R$ 0.
        </Card>
      )}
      {/* 🔴 Cor que vende e não consome: o preço sai certo, o estoque não baixa
          e o CMV daquela telha fica em branco — sem erro em lugar nenhum. */}
      {semMaterial.length > 0 && (
        <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">
          ⚠️ <strong>{semMaterial.map((i) => i.rotulo).join(', ')}</strong>{' '}
          {semMaterial.length === 1 ? 'vende mas não tem' : 'vendem mas não têm'} material de estoque ligado. A telha
          sai com preço certo, mas a produção não dá baixa e o CMV dela fica em branco.
          <span className="mt-1 block text-xs">
            Amadeirado tem três materiais no estoque (claro, escuro 3D e rústico) e é preciso dizer qual é o de venda.
            Grafite não tem material nenhum cadastrado. Ligue em Cadastros › Materiais.
          </span>
        </Card>
      )}
      {freteMudo.length > 0 && (
        <Card className="mb-4 border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          ⚠️ <strong>{freteMudo.map((i) => i.rotulo).join(', ')}</strong>: em insumo comprado por peça, a planilha do
          Kaique nunca somou o frete no custo com papel — só no sem papel. O sistema faz igual à planilha, então esse
          frete aparece só na coluna <em>s/ papel</em>. Se era para entrar nas duas, embuta o valor no custo de compra.
        </Card>
      )}

      <Card className="mb-6 p-4 text-xs leading-relaxed text-gray-500">
        <strong className="text-gray-700">Como a conta é feita:</strong> Custo líquido = Compra × (1 − ICMS) ×
        (1 − PIS/COFINS) + Compra × IPI. ICMS e PIS/COFINS voltam como crédito, então saem do custo; o IPI não credita
        e por isso soma. <span className="font-semibold text-gray-700">Com papel</span> parte do custo líquido;{' '}
        <span className="font-semibold text-gray-700">sem papel</span>, do bruto. O preço com papel ainda assim sai
        maior, porque o markup em cima dele é outro — as margens ficam na aba ao lado.
      </Card>

      {grupos.map((g) => (
        <section key={g.titulo} className="mb-8">
          <div className="mb-2">
            <h2 className="text-sm font-bold uppercase tracking-wide text-gray-700">{g.titulo}</h2>
            <p className="text-xs text-gray-500">{g.nota}</p>
          </div>

          {g.linhas.length === 0 ? (
            <Card>
              <Vazio msg="Nenhum insumo neste grupo." />
            </Card>
          ) : (
            <Card className="overflow-x-auto p-0">
              <div className="min-w-[1140px]">
                <div className={`${GRID} border-b border-gray-200 bg-gray-50/80 px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-gray-500`}>
                  <div>Insumo</div>
                  <div className="text-center">Un.</div>
                  <div className="text-right">Compra R$</div>
                  <div className="text-right">ICMS %</div>
                  <div className="text-right">IPI %</div>
                  <div className="text-right">PIS/COF %</div>
                  <div className="text-right">Frete R$</div>
                  <div className="text-right">Peso kg/m</div>
                  <div className="text-right">Líquido</div>
                  <div className="text-right">Líq.+frete</div>
                  <div className="text-right text-verde">R$/m c/ papel</div>
                  <div className="text-right text-verde">R$/m s/ papel</div>
                  <div />
                </div>

                {g.linhas.map((i) => {
                  const c = custoDoInsumo(i)
                  const alerta = i.custo_bruto <= 0 || (i.unidade === 'kg' && n(i.peso_kg_por_metro) <= 0)
                  return (
                    <form
                      key={`${i.origem}-${i.chave}`}
                      action={salvarInsumo}
                      className={`${GRID} border-b border-gray-100 px-3 py-1.5 ${alerta ? 'bg-red-50/60' : 'hover:bg-gray-50'}`}
                    >
                      <input type="hidden" name="origem" value={i.origem} />
                      <input type="hidden" name="chave" value={i.chave} />
                      <input type="hidden" name="rotulo" value={i.rotulo} />

                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-gray-800">{i.rotulo}</div>
                        <div className="flex items-center gap-1 text-[10px] text-gray-400">
                          {i.codigo && i.codigo !== i.rotulo && <span className="truncate">{i.codigo}</span>}
                          {i.natural === true && <Badge v="verde" className="!py-0 !text-[9px]">natural</Badge>}
                          {i.natural === false && <Badge v="cinza" className="!py-0 !text-[9px]">pré-pintada</Badge>}
                        </div>
                      </div>
                      <div className="text-center text-[11px] text-gray-400">{i.unidade}</div>

                      <NumInput name="custo_bruto" v={i.custo_bruto} />
                      <NumInput name="icms_pct" v={i.icms_pct} />
                      <NumInput name="ipi_pct" v={i.ipi_pct} />
                      <NumInput name="pis_cofins_pct" v={i.pis_cofins_pct} />
                      <NumInput name="frete" v={i.frete} />
                      {i.unidade === 'kg' ? (
                        <NumInput name="peso_kg_por_metro" v={n(i.peso_kg_por_metro)} />
                      ) : (
                        <div className="text-right text-[11px] italic text-gray-300">— peça</div>
                      )}

                      <div className="text-right text-xs tabular-nums text-gray-500">{fmtNum(c.custoLiquido)}</div>
                      <div className="text-right text-xs tabular-nums text-gray-500">{fmtNum(c.custoLiquidoFrete)}</div>
                      <div className="text-right text-sm font-semibold tabular-nums text-verde">{fmtNum(c.porMetroLiquido)}</div>
                      <div className="text-right text-sm font-semibold tabular-nums text-verde">{fmtNum(c.porMetroBruto)}</div>

                      <div className="text-right">
                        <BtnSubmit variante="fantasma" className="!px-2 !py-1 !text-xs" pendingText="…">
                          Salvar
                        </BtnSubmit>
                      </div>
                    </form>
                  )
                })}
              </div>
            </Card>
          )}
        </section>
      ))}

      <p className="mt-2 text-xs text-gray-400">
        As bobinas ficam no cadastro de cores; cola e isolantes, no de materiais. Aqui aparecem juntos de propósito —
        dois lugares para o custo da mesma bobina é como os números começam a divergir.
      </p>
    </div>
  )
}

function NumInput({ name, v }: { name: string; v: number }) {
  return (
    <Input
      name={name}
      defaultValue={fmtNum(v)}
      inputMode="decimal"
      className="!w-full !px-1.5 !py-1 text-right !text-xs tabular-nums"
    />
  )
}
