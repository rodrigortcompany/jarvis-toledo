// MARGENS — o markup que vira preço, e a chave de onde o preço vem.
//
// PEDIDO (Rodrigo, 07/08/2026): "outra aba para falar sobre as margens".
//
// ⚠️ ESTA TELA EXISTE TANTO PARA CONFIGURAR QUANTO PARA AVISAR.
//
// O motor de custo portado da calculadora do Kaique reproduz a planilha na
// quarta casa decimal — está provado em src/domain/custo-insumo.test.ts contra o
// que já estava gravado na matriz. Então o custo não é o assunto: o que muda o
// preço é a MARGEM, e ela mudou muito. A matriz aplicava ~1,89 sobre o custo
// líquido; a calculadora aplica 1,50. Ligar a chave sem ninguém olhar o número
// seria repreçar o catálogo inteiro por efeito colateral de um deploy.

import Link from 'next/link'
import { fmtNum } from '@/lib/data'
import { Badge, Card, Input, PageHeader, Td, Th, Tabela } from '@/components/ui'
import { BtnSubmit } from '@/components/btn-submit'
import { guardCadastros } from '@/app/painel/cadastros/shared'
import { CadastrosTabs } from '@/app/painel/cadastros/partes'
import { carregarCatalogo, compararComMatrizInteira } from '@/lib/precificacao-insumos'
import { espacoDeNegociacaoPct, piorRazaoDeCusto, precosNaFaixa, tetoDoMarkupSemPapel, ROTULO_ORIGEM } from '@/domain/margem'
import { composicaoDaTelha } from '@/domain/composicao-telha'
import type { FaixaMetragem } from '@/domain/precificacao'
import { ROTULO_FAIXA } from '@/domain/precificacao'
import { salvarMargens, trocarOrigemPreco } from './actions'

const FAIXAS: FaixaMetragem[] = ['ACIMA_100', 'ACIMA_50', 'ABAIXO_50']
const SUFIXO: Record<FaixaMetragem, string> = { ACIMA_100: '100', ACIMA_50: '50', ABAIXO_50: '0' }

function Variacao({ pct }: { pct: number }) {
  const cor = pct < -0.5 ? 'text-red-600' : pct > 0.5 ? 'text-verde' : 'text-gray-400'
  return (
    <span className={`font-semibold tabular-nums ${cor}`}>
      {pct > 0 ? '+' : ''}
      {fmtNum(pct)}%
    </span>
  )
}

/** Os tipos com margem própria — mesma lista da action, mesma ordem da planilha. */
const TIPOS_COM_MARGEM = ['TELHA TERMO', 'TELHA TERMOFORRO', 'TELHA SIMPLES', 'TELHA SEMI TERMO'] as const

export default async function MargensPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erro?: string }>
}) {
  await guardCadastros()
  const sp = await searchParams

  const cat = await carregarCatalogo()
  const comp = await compararComMatrizInteira(cat)

  // Telha termo de referência, para mostrar o efeito das margens em algo concreto
  // em vez de só em percentual.
  const exemplo = composicaoDaTelha(
    { tipo: 'TELHA TERMO', maquina: 'TM40/980', espessura: '28', cor_interna: 'Natural 0,50', cor_externa: 'Natural 0,50' },
    { insumos: cat.insumos, pinturas: cat.pinturas, adicionalLimpeza: cat.margens.adicional_limpeza },
  )

  const piores = [...comp.linhas].sort((a, b) => a.variacaoCheioPct - b.variacaoCheioPct).slice(0, 6)

  // 🔴 O DADO JÁ ERA CALCULADO E A TELA NÃO DESENHAVA (25/08/2026).
  //
  // `compararComMatrizInteira` monta `invertidos` desde sempre, e o comentário do
  // próprio campo diz "quem decide a margem precisa ver quantos são". Ninguém
  // renderizava. Kaique ia ajustar os seis números olhando o exemplo abaixo —
  // que é uma telha Natural 0,50, justamente uma das que NÃO invertem — e sairia
  // da tela achando que estava tudo certo.
  //
  // Mesmo padrão de `tabelasInvertidas`, que existe, é testada, tem no comentário
  // "a tela de Margens usa isto", e também nunca foi ligada.
  const piorRazao = piorRazaoDeCusto(comp.invertidos, cat.margens)

  return (
    <div>
      <PageHeader
        titulo="Margens & preço"
        sub="O markup que transforma custo em preço — seis números que valem para o catálogo inteiro"
        acoes={
          <Link
            href="/painel/cadastros"
            className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            ← Cadastros
          </Link>
        }
      />
      <CadastrosTabs ativa="margens" />

      {sp.ok && <Card className="mb-4 border-green-300 bg-green-50 p-3 text-sm text-green-800">{sp.ok}</Card>}
      {sp.erro && <Card className="mb-4 border-red-300 bg-red-50 p-3 text-sm text-red-800">{sp.erro}</Card>}

      {/* ── Onde o preço está sendo buscado agora ── */}
      <Card className="mb-6 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">Origem do preço</h2>
            <p className="mt-1 text-sm text-gray-700">
              Hoje o orçamento usa: <Badge v={cat.origem === 'INSUMOS' ? 'verde' : 'azul'}>{ROTULO_ORIGEM[cat.origem]}</Badge>
            </p>
          </div>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-gray-500">
          {cat.origem === 'MATRIZ' ? (
            <>
              O preço ainda vem das 455 linhas geradas da planilha. As margens e os custos desta tela já funcionam e
              mostram o preço que <em>sairia</em> — nada muda no orçamento enquanto a chave não virar.
            </>
          ) : (
            <>
              O preço é calculado na hora, a partir do custo do insumo e das margens abaixo. Mexer num custo reprecifica
              o catálogo inteiro no mesmo instante.
            </>
          )}{' '}
          Orçamentos já feitos <strong>não mudam</strong> nos dois casos: o preço do item é congelado quando entra no
          negócio.
        </p>
      </Card>

      {/* ── 🔴 O aviso que a varredura de 08/08/2026 destravou ── */}
      {comp.invertidos.length > 0 && (
        <Card className="mb-6 border-red-300 bg-red-50 p-4">
          <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-red-800">
            {comp.invertidos.length} produto(s) com o preço SEM papel acima do COM papel
          </h2>
          <p className="text-xs leading-relaxed text-red-800">
            Sem papel deveria ser sempre mais barato. O par de margens só mantém essa ordem enquanto a razão entre o
            custo bruto e o líquido fica abaixo de <strong>1,20</strong> — e em insumo com ICMS de 18% (bobina
            Natural 0,40 e todo o EPS) ela é <strong>1,33</strong>. Aí a ordem inverte.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-red-800">
            <strong>Nada está quebrado na venda:</strong> nesses produtos o mínimo fica grampeado no próprio preço de
            tabela, então a vendedora não é impedida de vender — ela só não tem desconto para dar. A correção é de
            margem, não de sistema: aumentar o markup <em>com papel</em> ou reduzir o <em>sem papel</em>.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-[520px] text-xs">
              <thead>
                <tr>
                  <Th>Produto</Th>
                  <Th className="text-right">C/ papel</Th>
                  <Th className="text-right">S/ papel</Th>
                </tr>
              </thead>
              <tbody>
                {comp.invertidos.slice(0, 5).map((i) => (
                  <tr key={i.produto}>
                    <Td className="text-[11px]">{i.produto}</Td>
                    <Td className="text-right tabular-nums">R$ {fmtNum(i.comPapel)}</Td>
                    <Td className="text-right font-semibold tabular-nums text-red-700">R$ {fmtNum(i.semPapel)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
            {comp.invertidos.length > 5 && (
              <p className="mt-1 text-[11px] text-red-700">e mais {comp.invertidos.length - 5}…</p>
            )}
          </div>
        </Card>
      )}

      {/* ── As margens ── */}
      <Card className="mb-6 p-4">
        <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-gray-500">Markup por faixa</h2>
        <p className="mb-4 text-xs text-gray-500">
          Percentual aplicado sobre o custo. <strong>Com papel</strong> parte do custo líquido (imposto vira crédito);{' '}
          <strong>sem papel</strong>, do custo bruto. Quem compra menos paga mais por metro, então o markup cresce
          conforme o pedido diminui.
        </p>

        <form action={salvarMargens}>
          {/* 🔴 UM BLOCO POR TIPO DE TELHA (18/08/2026). Antes era uma tabela só,
              e ela editava a margem GLOBAL enquanto o preço usava a margem por
              tipo — o Kaique zerou os campos, a tela confirmou o salvamento e o
              preço não mudou. Um formulário que confirma e não muda nada é pior
              que um que dá erro: quem mexe acredita que está no controle. */}
          {TIPOS_COM_MARGEM.map((tipo) => {
            const m = cat.margensPorTipo[tipo] ?? { com_papel: cat.margens.com_papel, sem_papel: cat.margens.sem_papel }
            return (
              <div key={tipo} className="mb-5 rounded-xl border border-gray-200 p-4">
                <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-grafite">{tipo}</h3>
                <div className="overflow-x-auto">
                  <table className="min-w-[620px] text-sm">
                    <thead>
                      <tr>
                        <Th>Tabela</Th>
                        {FAIXAS.map((f) => (
                          <Th key={f} className="text-center">{ROTULO_FAIXA[f]}</Th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(
                        [
                          ['cp', 'Com papel', m.com_papel],
                          ['sp', 'Sem papel', m.sem_papel],
                          // 🔴 A TERCEIRA TABELA pode estar DESLIGADA (`null`).
                          // Campo vazio é o estado "não configurada", e deixá-lo
                          // vazio é o que mantém a revenda fora da venda — zero
                          // ali venderia a telha pelo custo.
                          ['rv', 'Revenda', m.revenda],
                        ] as const
                      ).map(([pre, rot, valores]) => (
                        <tr key={pre}>
                          <Td className="font-semibold">{rot}</Td>
                          {FAIXAS.map((f) => (
                            <Td key={f} className="text-center">
                              <div className="flex items-center justify-center gap-1">
                                <Input
                                  name={`${tipo}__${pre}_${SUFIXO[f]}`}
                                  defaultValue={valores ? fmtNum(valores[f]) : ''}
                                  placeholder={valores ? undefined : '—'}
                                  inputMode="decimal"
                                  className="!w-20 text-right"
                                />
                                <span className="text-xs text-gray-400">%</span>
                              </div>
                              {/* O Kaique pensa em MULTIPLICADOR, não em
                                  percentual — "é 1,8", não "é 80%". Mostrar os
                                  dois evita a conversão de cabeça, que é onde
                                  entra erro na conferência. */}
                              <span className="mt-0.5 block text-[10px] text-gray-400">
                                {valores ? `×${fmtNum(1 + valores[f] / 100, 4)}` : 'desligada'}
                              </span>
                            </Td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          })}

          {/* O PADRÃO — vale para tipo que não tem bloco próprio acima. */}
          <div className="mb-5 rounded-xl border border-dashed border-gray-300 p-4">
            <h3 className="mb-1 text-sm font-bold uppercase tracking-wide text-gray-500">Padrão</h3>
            <p className="mb-3 text-xs text-gray-500">
              Usado por tipo de telha que ainda não tem margem própria. Um produto novo nasce por aqui, com preço, em vez
              de nascer sem nenhum.
            </p>
            <div className="overflow-x-auto">
              <table className="min-w-[620px] text-sm">
                <thead>
                  <tr>
                    <Th>Tabela</Th>
                    {FAIXAS.map((f) => (
                      <Th key={f} className="text-center">{ROTULO_FAIXA[f]}</Th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ['cp', 'Com papel', cat.margens.com_papel],
                      ['sp', 'Sem papel', cat.margens.sem_papel],
                      ['rv', 'Revenda', cat.margens.revenda],
                    ] as const
                  ).map(([pre, rot, valores]) => (
                    <tr key={pre}>
                      <Td className="font-semibold">{rot}</Td>
                      {FAIXAS.map((f) => (
                        <Td key={f} className="text-center">
                          <div className="flex items-center justify-center gap-1">
                            <Input
                              name={`${pre}_${SUFIXO[f]}`}
                              defaultValue={valores ? fmtNum(valores[f]) : ''}
                              placeholder={valores ? undefined : '—'}
                              inputMode="decimal"
                              className="!w-20 text-right"
                            />
                            <span className="text-xs text-gray-400">%</span>
                          </div>
                          <span className="mt-0.5 block text-[10px] text-gray-400">
                            {valores ? `×${fmtNum(1 + valores[f] / 100, 4)}` : 'desligada'}
                          </span>
                        </Td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-end gap-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-500">
                Adicional de limpeza — R$/m
              </label>
              <Input name="limpeza" defaultValue={fmtNum(cat.margens.adicional_limpeza)} inputMode="decimal" className="!w-32 text-right" />
              <p className="mt-1 max-w-xs text-[11px] text-gray-400">
                Cobrado só quando uma Telha Simples é pintada nos dois lados — a chapa precisa ser desengraxada e virada
                entre as demãos.
              </p>
            </div>
            <BtnSubmit pendingText="Salvando…">Salvar margens</BtnSubmit>
          </div>
        </form>
      </Card>

      {/* ── O que sai na prática ── */}
      {comp.invertidos.length > 0 && (
        <Card className="mb-6 border-red-200 bg-red-50/40 p-4">
          <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-red-800">
            {comp.invertidos.length} produto{comp.invertidos.length > 1 ? 's' : ''} sai
            {comp.invertidos.length > 1 ? 'em' : ''} mais caro SEM nota do que COM nota
          </h2>
          <p className="mb-3 text-xs leading-relaxed text-red-900">
            Quem compra sem nota compra pelo desconto. Um sem nota mais caro não é número errado, é uma tabela que
            ninguém explica no telefone. Não é defeito de conta: o custo sem nota é o bruto, e a distância entre os dois
            markups não está cobrindo a diferença de imposto.
          </p>

          <ul className="mb-3 divide-y divide-red-100 rounded-lg border border-red-200 bg-white">
            {comp.invertidos.slice(0, 5).map((i) => (
              <li key={i.produto} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-xs">
                <span className="min-w-0 flex-1 truncate font-semibold text-grafite">{i.produto}</span>
                <span className="tabular-nums text-gray-600">com nota R$ {fmtNum(i.comPapel)}</span>
                <span className="font-bold tabular-nums text-red-700">sem nota R$ {fmtNum(i.semPapel)}</span>
              </li>
            ))}
          </ul>
          {comp.invertidos.length > 5 && (
            <p className="mb-3 text-[11px] text-red-800">e mais {comp.invertidos.length - 5} — a lista completa é o catálogo, não só estes.</p>
          )}

          {/* A alavanca, não só o alarme: o número exato que resolve. */}
          {piorRazao > 0 && (
            <div className="rounded-lg border border-red-200 bg-white p-3">
              <p className="mb-2 text-xs font-semibold text-grafite">
                Para nenhum produto inverter, o <strong>sem papel</strong> precisa ficar abaixo de:
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                {FAIXAS.map((f) => {
                  const teto = tetoDoMarkupSemPapel(cat.margens.com_papel[f], piorRazao)
                  const hoje = cat.margens.sem_papel[f]
                  return (
                    <div key={f} className="rounded border border-gray-200 px-2.5 py-2">
                      <div className="text-[10px] uppercase tracking-wide text-gray-400">{ROTULO_FAIXA[f]}</div>
                      <div className="mt-0.5 text-sm font-bold tabular-nums text-grafite">{fmtNum(teto)}%</div>
                      <div className={`text-[11px] tabular-nums ${hoje > teto ? 'font-semibold text-red-700' : 'text-gray-400'}`}>
                        hoje {fmtNum(hoje)}%
                      </div>
                    </div>
                  )
                })}
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-gray-500">
                Descer o sem papel é um caminho; subir o com papel é o outro, e é o que a planilha antiga fazia — lá a
                distância entre os dois multiplicadores era 1,35 a 1,46, aqui é {fmtNum((1 + cat.margens.com_papel.ACIMA_100 / 100) / (1 + cat.margens.sem_papel.ACIMA_100 / 100))}.
              </p>
            </div>
          )}
        </Card>
      )}

      {exemplo.ok && (
        <Card className="mb-6 p-4">
          <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-gray-500">Com estas margens, na prática</h2>
          <p className="mb-3 text-xs text-gray-500">
            Telha termoacústica TM40/980, EPS 28 mm, Natural 0,50 nas duas faces — custo de R${' '}
            {fmtNum(exemplo.custo.totalLiquido)} por metro com crédito e R$ {fmtNum(exemplo.custo.totalBruto)} sem.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {FAIXAS.map((f) => {
              const p = precosNaFaixa(exemplo.custo, cat.margens, f)
              const espaco = espacoDeNegociacaoPct(exemplo.custo, cat.margens, f)
              return (
                <div key={f} className="rounded-lg border border-gray-200 p-3">
                  <div className="text-[11px] uppercase tracking-wide text-gray-400">{ROTULO_FAIXA[f]}</div>
                  <div className="mt-1 text-lg font-bold tabular-nums text-gray-900">R$ {fmtNum(p.comPapel)}</div>
                  <div className="text-xs text-gray-500">c/ papel · mínimo R$ {fmtNum(p.semPapel)}</div>
                  <div className={`mt-2 text-[11px] ${espaco < 8 ? 'font-semibold text-amber-700' : 'text-gray-400'}`}>
                    {fmtNum(espaco)}% de espaço para negociar
                  </div>
                </div>
              )
            })}
          </div>
          {/* A matriz deixava ~22% entre tabela e mínimo. Se o novo espaço for
              muito menor, a vendedora perde a régua e ninguém avisou. */}
          {espacoDeNegociacaoPct(exemplo.custo, cat.margens, 'ACIMA_100') < 8 && (
            <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
              ⚠️ <strong>O espaço de negociação encolheu.</strong> Na tabela da planilha sobravam cerca de 22% entre o
              preço cheio e o mínimo; com estas margens sobra o que está acima. Pode ser proposital — preço de tabela
              real, sem jogo de desconto — mas vale o Kaique confirmar, porque na prática a vendedora deixa de ter
              margem para fechar negociação.
            </p>
          )}
        </Card>
      )}

      {/* ── A comparação: o número que precisa ser visto antes de virar a chave ── */}
      <Card className="mb-6 p-4">
        <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-gray-500">
          Antes × depois — {comp.linhas.length} produtos da tabela atual
        </h2>
        <p className="mb-4 text-xs leading-relaxed text-gray-500">
          Cada produto da tabela da planilha recalculado pelo custo dos insumos, na faixa acima de 100 m. O custo bate
          com a planilha na quarta casa decimal — a diferença abaixo é só da margem.
        </p>

        {comp.resumo.length === 0 ? (
          <p className="text-sm text-gray-400">Nada a comparar: nenhum produto da tabela pôde ser calculado pelos insumos.</p>
        ) : (
          <Tabela>
            <thead>
              <tr>
                <Th>Tipo</Th>
                <Th className="text-right">Produtos</Th>
                <Th className="text-right">Variação média</Th>
                <Th className="text-right">Maior queda</Th>
                <Th className="text-right">Maior alta</Th>
              </tr>
            </thead>
            <tbody>
              {comp.resumo.map((r) => (
                <tr key={r.tipo} className="hover:bg-gray-50">
                  <Td className="font-medium">{r.tipo}</Td>
                  <Td className="text-right tabular-nums text-gray-500">{r.produtos}</Td>
                  <Td className="text-right"><Variacao pct={r.variacaoMediaPct} /></Td>
                  <Td className="text-right"><Variacao pct={r.variacaoMinPct} /></Td>
                  <Td className="text-right"><Variacao pct={r.variacaoMaxPct} /></Td>
                </tr>
              ))}
            </tbody>
          </Tabela>
        )}

        {comp.naoCobertos.length > 0 && (
          <div className="mt-4 rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
            ⚠️ <strong>Fica de fora do cálculo por insumo:</strong>
            <ul className="mt-1 list-inside list-disc">
              {comp.naoCobertos.map((f) => (
                <li key={f.tipo}>
                  <strong>{f.tipo}</strong> — {f.quantos} produto(s). {f.motivo}
                </li>
              ))}
            </ul>
            <p className="mt-2">
              Enquanto faltar cadastro, esses produtos continuam saindo pela tabela da planilha mesmo com a chave
              virada. Nenhum deles fica sem preço.
            </p>
          </div>
        )}

        {piores.length > 0 && (
          <div className="mt-5">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Onde a queda é maior</h3>
            <div className="overflow-x-auto">
              <table className="min-w-[620px] text-sm">
                <thead>
                  <tr>
                    <Th>Produto</Th>
                    <Th className="text-right">Hoje</Th>
                    <Th className="text-right">Passaria a</Th>
                    <Th className="text-right">Variação</Th>
                  </tr>
                </thead>
                <tbody>
                  {piores.map((l) => (
                    <tr key={l.produto} className="hover:bg-gray-50">
                      <Td className="text-xs">{l.produto}</Td>
                      <Td className="text-right tabular-nums text-gray-500">R$ {fmtNum(l.antesCheio)}</Td>
                      <Td className="text-right font-semibold tabular-nums">R$ {fmtNum(l.depoisCheio)}</Td>
                      <Td className="text-right"><Variacao pct={l.variacaoCheioPct} /></Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>

      {/* ── A chave ── */}
      <Card className="mb-6 border-gray-300 p-4">
        <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-gray-500">Virar a chave</h2>
        <p className="mb-3 text-xs leading-relaxed text-gray-500">
          Troca a origem do preço para <strong>{ROTULO_ORIGEM[cat.origem === 'INSUMOS' ? 'MATRIZ' : 'INSUMOS']}</strong>.
          Vale para orçamentos NOVOS; os já feitos guardam o preço com que foram fechados. Dá para voltar a qualquer
          momento — a tabela da planilha continua no banco, intacta.
        </p>
        <form action={trocarOrigemPreco} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="origem" value={cat.origem === 'INSUMOS' ? 'MATRIZ' : 'INSUMOS'} />
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500">Digite TROCAR para confirmar</label>
            <Input name="confirmacao" placeholder="TROCAR" className="!w-40" autoComplete="off" />
          </div>
          <BtnSubmit variante="secundario" pendingText="Trocando…">
            Passar a usar {cat.origem === 'INSUMOS' ? 'a tabela da planilha' : 'os insumos'}
          </BtnSubmit>
        </form>
      </Card>
    </div>
  )
}
