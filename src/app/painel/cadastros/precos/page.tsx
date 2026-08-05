// Cadastros → Tabela de preços. Vem da planilha "Precificação 2026" do Kaique
// (437 combinações de tipo × máquina × EPS × cor interna × cor externa).
//
// Serve para o Kaique CONFERIR o que o sistema está cobrando antes de a venda
// começar a usar. Por isso mostra o preço nas TRÊS faixas de metragem lado a lado
// e o mínimo — que é o que trava a negociação.
//
// ⚠️ VOCABULÁRIO: "Valor" e "Mínimo". A origem do mínimo não aparece em lugar
// nenhum da tela (decisão do Rodrigo). Ver src/domain/precificacao.ts.

import { db, fmtNum } from '@/lib/data'
import { Badge, Card, Input, PageHeader, Select, Tabela, Td, Th, Vazio } from '@/components/ui'
import { guardCadastros } from '@/app/painel/cadastros/shared'
import { Banner, CadastrosTabs } from '@/app/painel/cadastros/partes'
import { FATOR_FAIXA, ROTULO_FAIXA, precoNaFaixa } from '@/domain/precificacao'
import Link from 'next/link'
import { ROTULO_CURTO_TABELA, baseNaTabela, type TabelaPreco } from '@/domain/tabela-preco'

interface LinhaPreco {
  id: string
  tipo: string
  maquina: string
  espessura_mm: number | null
  cor_interna: string | null
  cor_externa: string | null
  produto_label: string
  custo_sem_imposto: number | string | null
  preco_cheio_base: number | string
  preco_piso_base: number | string | null
}

const LIMITE = 300

function reais(n: number): string {
  return `R$ ${fmtNum(n)}`
}

export default async function PrecosPage({
  searchParams,
}: {
  searchParams: Promise<{ tipo?: string; cor?: string; busca?: string; tabela?: string; erro?: string; ok?: string }>
}) {
  await guardCadastros()
  const sp = await searchParams

  const [rMatriz, rCores] = await Promise.all([
    db()
      .from('toledo_precos_matriz')
      .select(
        'id, tipo, maquina, espessura_mm, cor_interna, cor_externa, produto_label, custo_sem_imposto, preco_cheio_base, preco_piso_base',
      )
      .eq('ativo', true)
      .order('tipo')
      .order('maquina')
      .order('espessura_mm', { nullsFirst: true })
      .limit(1000),
    db()
      .from('toledo_cores')
      .select('nome, tipo, espessura_mm, preco_adicional_m2, codigo_fornecedor, ral, observacao')
      .eq('ativo', true)
      .order('ordem'),
  ])
  if (rMatriz.error) throw new Error(`Erro ao carregar a tabela de preços: ${rMatriz.error.message}`)

  const todas = (rMatriz.data ?? []) as unknown as LinhaPreco[]
  const cores = (rCores.data ?? []) as {
    nome: string
    tipo: string
    espessura_mm: number | null
    preco_adicional_m2: number | string | null
    codigo_fornecedor: string | null
    ral: string | null
    observacao: string | null
  }[]
  const coresChapa = cores.filter((c) => c.tipo !== 'ELETROSTATICA')
  const coresEletro = cores.filter((c) => c.tipo === 'ELETROSTATICA')

  const tipos = [...new Set(todas.map((l) => l.tipo))].sort()
  const nomesCores = [...new Set(todas.flatMap((l) => [l.cor_interna, l.cor_externa]).filter(Boolean))].sort() as string[]

  const fTipo = sp.tipo && tipos.includes(sp.tipo) ? sp.tipo : null
  const fCor = sp.cor && nomesCores.includes(sp.cor) ? sp.cor : null
  const busca = (sp.busca ?? '').trim().toLowerCase()

  const filtradas = todas.filter((l) => {
    if (fTipo && l.tipo !== fTipo) return false
    if (fCor && l.cor_interna !== fCor && l.cor_externa !== fCor) return false
    if (busca && !l.produto_label.toLowerCase().includes(busca) && !l.maquina.toLowerCase().includes(busca)) return false
    return true
  })

  // QUAL TABELA ESTA TELA ESTÁ MOSTRANDO (Rodrigo, 05/08/2026: "quero seletor
  // aqui também").
  //
  // 🔴 A COLUNA "MÍNIMO" ERA A TABELA SEM PAPEL COM OUTRO NOME. Esta tela
  // mostrava as três faixas da planilha "Com NF" e, ao lado, o valor da planilha
  // "sem NF" rotulado como mínimo — duas tabelas na mesma linha, uma delas
  // disfarçada. Quem conferia preço aqui não tinha como saber que o "mínimo"
  // era o preço de outra venda.
  //
  // Agora a tela mostra UMA tabela por vez, e as três faixas são calculadas
  // sobre a base daquela tabela.
  const tabela: TabelaPreco = sp.tabela === 'SEM_NF' ? 'SEM_NF' : 'COM_NF'
  // `numeric` do Postgres chega como STRING pelo PostgREST — normaliza antes de
  // entregar ao domínio, que trabalha só com número.
  const baseDaLinha = (l: LinhaPreco) =>
    baseNaTabela(
      {
        preco_cheio_base: Number(l.preco_cheio_base),
        preco_piso_base: l.preco_piso_base == null ? null : Number(l.preco_piso_base),
      },
      tabela,
    )
  // Sem preço NAQUELA tabela: em C/ Papel isso não acontece (toda linha tem);
  // em S/ Papel são as 84 do TERMOPIR, que a planilha não traz.
  const semPiso = todas.filter((l) => baseDaLinha(l) == null)
  const visiveis = filtradas.slice(0, LIMITE)

  return (
    <div>
      <PageHeader
        titulo="Tabela de preços"
        sub={`${todas.length} combinações de produto · preço por metro linear conforme o tamanho do pedido`}
      />
      <CadastrosTabs ativa="precos" />
      <Banner erro={sp.erro} ok={sp.ok} />

      {/* SELETOR DA TABELA — mesmo controle do orçamento, mesma linguagem.
          A planilha do Kaique tem duas abas ("PRECIFICACAO_METRO Com NF" e
          "sem NF") e esta tela mostra UMA por vez. Antes as duas apareciam
          juntas, com a segunda disfarçada de coluna "Mínimo". */}
      <div className="mb-4 flex items-center gap-2.5">
        <span className="text-[11px] font-semibold text-gray-400">Selecione a Tabela</span>
        <div className="inline-flex overflow-hidden rounded-lg border border-gray-200">
          {(['COM_NF', 'SEM_NF'] as const).map((t) => {
            const q = new URLSearchParams()
            if (sp.tipo) q.set('tipo', sp.tipo)
            if (sp.cor) q.set('cor', sp.cor)
            if (sp.busca) q.set('busca', sp.busca)
            if (t === 'SEM_NF') q.set('tabela', 'SEM_NF')
            return (
              <Link
                key={t}
                href={q.toString() ? `?${q.toString()}` : '?'}
                className={`px-3 py-1 text-[11px] font-semibold transition ${
                  tabela === t ? 'bg-gray-700 text-white' : 'bg-white text-gray-400 hover:text-gray-600'
                }`}
              >
                {ROTULO_CURTO_TABELA[t]}
              </Link>
            )
          })}
        </div>
      </div>

      {/* Como o preço funciona — o Kaique precisa reconhecer a regra dele aqui */}
      <Card className="mb-6 p-4">
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-gray-500">Como o preço varia</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {(['ACIMA_100', 'ACIMA_50', 'ABAIXO_50'] as const).map((f) => (
            <div key={f} className="rounded-lg border border-gray-200 bg-gray-50/60 px-3 py-2">
              <p className="text-sm font-bold text-grafite">{ROTULO_FAIXA[f]}</p>
              <p className="text-xs text-gray-500">
                {FATOR_FAIXA[f] === 1 ? 'preço de tabela' : `tabela + ${Math.round((FATOR_FAIXA[f] - 1) * 100)}%`}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-gray-500">
          Quanto maior o pedido, menor o preço por metro. O <strong>mínimo</strong> é o limite da negociação: a venda não
          fecha abaixo dele.
        </p>
      </Card>

      {/* Cores e a regra da espessura */}
      <Card className="mb-6 p-4">
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-gray-500">Cores disponíveis</h2>
        <div className="flex flex-wrap gap-2">
          {coresChapa.map((c) => (
            <span key={c.nome} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1 text-sm">
              <strong className="text-grafite">{c.nome}</strong>
              <Badge v={c.tipo === 'PP' ? 'azul' : 'cinza'}>{c.tipo === 'PP' ? 'pré-pintada' : 'natural'}</Badge>
              {c.espessura_mm != null && <span className="text-xs text-gray-500">{fmtNum(Number(c.espessura_mm))} mm</span>}
            </span>
          ))}
        </div>
        <p className="mt-3 text-xs text-gray-500">
          Toda bobina pré-pintada é <strong>0,43 mm</strong>. Por isso a chapa de <strong>0,50 mm</strong> só existe em
          galvalume natural — escolher 0,50 elimina as cores pré-pintadas.
        </p>
      </Card>

      {/* Pintura eletrostática — tabela de cores com valor (mapa mental 2.1) */}
      {coresEletro.length > 0 && (
        <Card className="mb-6 p-4">
          <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-gray-500">Pintura eletrostática</h2>
          <p className="mb-3 text-xs text-gray-500">
            Adicional <strong>por metro linear</strong>, somado ao preço da telha — mesmo esquema do metro da telha, sem
            multiplicar pela largura. Vale por face: pintar os dois lados soma os dois adicionais.
          </p>
          <div className="flex flex-wrap gap-2">
            {coresEletro.map((c) => (
              <span
                key={c.nome}
                className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm"
                title={[c.codigo_fornecedor, c.ral].filter(Boolean).join(' · ')}
              >
                <strong className="text-grafite">{c.nome}</strong>
                <span className="font-bold text-verde-escuro">
                  + {c.preco_adicional_m2 != null ? `${reais(Number(c.preco_adicional_m2))}/m` : '—'}
                </span>
                {c.observacao && (
                  <span className="text-amber-600" title={c.observacao}>
                    ⚠️
                  </span>
                )}
              </span>
            ))}
          </div>
          {coresEletro.some((c) => c.observacao) && (
            <ul className="mt-3 space-y-1 text-xs text-amber-700">
              {coresEletro
                .filter((c) => c.observacao)
                .map((c) => (
                  <li key={c.nome}>
                    <strong>{c.nome}:</strong> {c.observacao}
                  </li>
                ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-amber-700">
            ⚠️ A carta do fornecedor tem <strong>Branco semi, Bege Claro, Grafite e o segundo preto</strong> sem preço na
            tabela — essas não entram no orçamento até terem valor.
          </p>
        </Card>
      )}

      {semPiso.length > 0 && (
        <Card className="mb-6 border-amber-300 bg-amber-50 p-4">
          <p className="text-sm text-amber-900">
            ⚠️{' '}
            <strong>
              {semPiso.length} combinações sem preço {tabela === 'SEM_NF' ? 'S/ Papel' : 'mínimo'}
            </strong>{' '}
            ({semPiso[0].tipo} {semPiso[0].maquina}).{' '}
            {tabela === 'SEM_NF'
              ? 'A aba "sem NF" da planilha não traz esses produtos, então eles só podem ser vendidos C/ Papel — o sistema recusa em vez de inventar um valor.'
              : 'A planilha não trouxe o mínimo desses produtos — o sistema não inventa um. Nesses casos vale apenas a alçada de desconto da vendedora.'}
          </p>
        </Card>
      )}

      {/* Filtros */}
      <Card className="mb-6 p-4">
        <form method="get" action="/painel/cadastros/precos" className="flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500">Tipo</span>
            <Select name="tipo" defaultValue={fTipo ?? ''} className="w-52">
              <option value="">Todos os tipos</option>
              {tipos.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500">Cor</span>
            <Select name="cor" defaultValue={fCor ?? ''} className="w-44">
              <option value="">Todas as cores</option>
              {nomesCores.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-gray-500">Buscar</span>
            <Input name="busca" defaultValue={sp.busca ?? ''} placeholder="produto ou máquina" className="w-56" />
          </label>
          <button
            type="submit"
            className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
          >
            Filtrar
          </button>
        </form>
      </Card>

      {filtradas.length === 0 ? (
        <Card>
          <Vazio msg="Nenhuma combinação com esses filtros." />
        </Card>
      ) : (
        <>
          <p className="mb-2 text-xs text-gray-500">
            {filtradas.length} combinação{filtradas.length === 1 ? '' : 'ões'}
            {filtradas.length > LIMITE && ` · mostrando as ${LIMITE} primeiras`}
          </p>
          <Tabela>
            <thead>
              <tr>
                <Th>Produto</Th>
                <Th>Modelo / máquina</Th>
                <Th className="text-right">EPS</Th>
                <Th>Cor interna</Th>
                <Th>Cor externa</Th>
                <Th className="text-right">+100 m</Th>
                <Th className="text-right">50–100 m</Th>
                <Th className="text-right">&lt; 50 m</Th>
                {/* O "mínimo" de C/ Papel É o preço S/ Papel — por isso a coluna
                    some quando já se está olhando a tabela sem papel: ali não há
                    degrau abaixo, qualquer desconto vai para aprovação. */}
                {tabela === 'COM_NF' && <Th className="text-right">Mínimo</Th>}
              </tr>
            </thead>
            <tbody>
              {visiveis.map((l) => {
                // A base sai da TABELA ESCOLHIDA, e as três faixas junto.
                const daTabela = baseDaLinha(l)
                const base = daTabela == null ? null : daTabela.preco_cheio_base
                const piso = l.preco_piso_base == null ? null : Number(l.preco_piso_base)
                return (
                  <tr key={l.id}>
                    <Td className="max-w-[22rem] font-medium text-grafite">
                      <span className="block truncate" title={l.produto_label}>
                        {l.produto_label}
                      </span>
                    </Td>
                    <Td className="whitespace-nowrap text-gray-600">{l.maquina}</Td>
                    <Td className="tnum text-right text-gray-600">{l.espessura_mm != null ? `${l.espessura_mm} mm` : '—'}</Td>
                    <Td className="text-gray-600">{l.cor_interna ?? '—'}</Td>
                    <Td className="text-gray-600">{l.cor_externa ?? '—'}</Td>
                    {base == null ? (
                      <>
                        <Td className="whitespace-nowrap text-right text-amber-600">sem preço</Td>
                        <Td className="text-right text-gray-300">—</Td>
                        <Td className="text-right text-gray-300">—</Td>
                      </>
                    ) : (
                      <>
                        <Td className="tnum whitespace-nowrap text-right font-semibold text-grafite">{reais(base)}</Td>
                        <Td className="tnum whitespace-nowrap text-right text-gray-600">{reais(precoNaFaixa(base, 'ACIMA_50'))}</Td>
                        <Td className="tnum whitespace-nowrap text-right text-gray-600">{reais(precoNaFaixa(base, 'ABAIXO_50'))}</Td>
                      </>
                    )}
                    {tabela === 'COM_NF' && (
                      <Td className="tnum whitespace-nowrap text-right font-semibold text-verde-escuro">
                        {piso == null ? <span className="text-amber-600">sem mínimo</span> : reais(piso)}
                      </Td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </Tabela>
        </>
      )}
    </div>
  )
}
