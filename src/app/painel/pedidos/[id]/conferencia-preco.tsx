'use client'

// CONFERÊNCIA DE PREÇO — o botão amarelo do administrador.
//
// 🔴 Pedido do Kaique na call de 18/08/2026: "um botãozinho, pode ser um botão
// amarelo, somente para administrador — pro Jefferson, pro Kaique e pro Rodrigo.
// Ao apertar vai puxar exatamente o valor do metro quadrado e qual tabela está
// usando, se é acima de cem metros, se é de zero a cinquenta ou de cinquenta a
// cem. E vai mostrar destrinchado o valor de cada insumo que está saindo e
// precificando, e também o multiplicador — então por exemplo oitenta por cento,
// vai estar lá vezes um ponto oito — e daí o valor final para conferência."
//
// ⚠️ ELE NASCEU DE UM ERRO DE CONFERÊNCIA. Na mesma call, sem ver a origem do
// número, o Kaique conferiu 52,57 × 1,80 = R$ 94,63 contra um R$ 94,60 na tela e
// deu por certo — mas aquele 94,60 era o preço SEM papel a 40%, outra conta
// inteira. Três centavos separaram a validação do engano, e a conclusão errada
// custou doze minutos de call.
//
// Por isso esta tela mostra a CADEIA e não o resultado: um número sozinho pode
// ser confirmado por acidente; a cadeia que o produziu, não.

import { useState } from 'react'
import { cls } from '@/components/ui'
import type { ExtratoDoPreco } from '@/domain/margem'
import { compararComOVendido } from '@/domain/custo-historico'

const BRL = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const NUM4 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })

const ROTULO_FAIXA: Record<string, string> = {
  ACIMA_100: 'acima de 100 m',
  ACIMA_50: 'de 50 a 100 m',
  ABAIXO_50: 'até 50 m',
}

export interface LinhaConferencia {
  item: string
  metros: number
  precoPraticado: number | null
  extrato: ExtratoDoPreco | null
  /** Por que não deu para conferir este item, quando não deu. */
  motivo?: string
}

export function ConferenciaPreco({ linhas }: { linhas: LinhaConferencia[] }) {
  const [aberto, setAberto] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        title="Conferir de onde saiu cada preço — só administrador"
        className="rounded-lg border border-amber-400 bg-amber-300 px-3 py-1.5 text-xs font-bold text-amber-950 transition hover:bg-amber-400"
      >
        🔍 Conferir valores
      </button>

      {aberto && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-4" onClick={() => setAberto(false)}>
          <div
            className="mx-auto max-w-3xl rounded-xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-grafite">Conferência de preço</h2>
                <p className="text-xs text-gray-500">
                  De onde saiu cada valor: insumo por insumo, a faixa e o multiplicador.
                </p>
              </div>
              <button type="button" onClick={() => setAberto(false)} className="rounded px-2 py-1 text-gray-400 hover:bg-gray-100">
                ✕
              </button>
            </div>

            {linhas.map((l, idx) => {
              // O vendido (gravado no item, imutável) × o que a régua de HOJE
              // daria. Depois de qualquer mexida na margem, os dois divergem
              // por design — ver `compararComOVendido`. Só existe quando há
              // extrato para comparar.
              const cmp = l.extrato
                ? compararComOVendido({ vendido: l.precoPraticado, peloCadastroDeHoje: l.extrato.preco })
                : null
              return (
              <div key={idx} className="mb-5 rounded-lg border border-gray-200 p-4">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold text-grafite">{l.item}</span>
                  <span className="text-xs text-gray-500">{BRL.format(l.metros)} m no item</span>
                </div>

                {!l.extrato ? (
                  // Dizer que não deu, e por quê. Um bloco vazio faria o
                  // conferente achar que o item não tem custo.
                  <p className="rounded bg-amber-50 p-3 text-xs text-amber-900">
                    Não deu para recalcular este item: {l.motivo ?? 'composição não encontrada no cadastro'}. O preço
                    gravado no documento continua valendo — só a conferência automática não alcança.
                  </p>
                ) : (
                  <>
                    {cmp?.divergem && (
                      // Tarja de atenção (âmbar), não de erro — a régua mudou
                      // de data, o preço do pedido continua o mesmo.
                      <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                        Vendido por <strong>R$ {BRL.format(cmp.vendido ?? 0)}</strong>/m. A conta abaixo usa o cadastro
                        de <strong>hoje</strong> e daria R$ {BRL.format(cmp.hoje ?? 0)}/m — o preço do pedido não muda.
                      </p>
                    )}
                    <div className="mb-3 flex flex-wrap gap-2 text-[11px]">
                      <span className="rounded bg-blue-50 px-2 py-1 font-semibold text-blue-800">
                        {l.extrato.tabela === 'SEM_NF' ? 'SEM papel' : 'COM papel'}
                      </span>
                      <span className="rounded bg-purple-50 px-2 py-1 font-semibold text-purple-800">
                        faixa: {ROTULO_FAIXA[l.extrato.faixa] ?? l.extrato.faixa}
                      </span>
                      <span className="rounded bg-gray-100 px-2 py-1 text-gray-600">
                        base: custo {l.extrato.baseUsada === 'BRUTO' ? 'BRUTO (sem crédito de imposto)' : 'LÍQUIDO (com crédito)'}
                      </span>
                    </div>

                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-[10px] uppercase tracking-wide text-gray-400">
                          <th className="pb-1">Insumo</th>
                          <th className="pb-1">Código</th>
                          <th className="pb-1 text-right">Líquido</th>
                          <th className="pb-1 text-right">Bruto</th>
                          <th className="pb-1 text-right">Entrou na conta</th>
                        </tr>
                      </thead>
                      <tbody>
                        {l.extrato.itens.map((i, k) => (
                          <tr key={k} className="border-t border-gray-100">
                            <td className="py-1.5 pr-2 text-gray-700">{i.descricao}</td>
                            <td className="py-1.5 pr-2 text-gray-400">{i.codigo}</td>
                            {/* As duas colunas ficam à vista, mas só uma vale — e
                                a que vale é a destacada. Sem isso o conferente
                                soma a coluna errada e chega no número errado com
                                convicção. */}
                            <td className={cls('py-1.5 text-right tabular-nums', l.extrato!.baseUsada === 'LIQUIDO' ? 'text-gray-700' : 'text-gray-300')}>
                              {BRL.format(i.liquido)}
                            </td>
                            <td className={cls('py-1.5 text-right tabular-nums', l.extrato!.baseUsada === 'BRUTO' ? 'text-gray-700' : 'text-gray-300')}>
                              {BRL.format(i.bruto)}
                            </td>
                            <td className="py-1.5 text-right font-semibold tabular-nums text-grafite">{BRL.format(i.usado)}</td>
                          </tr>
                        ))}
                        <tr className="border-t-2 border-gray-300 font-bold">
                          <td className="py-2" colSpan={4}>Custo por metro</td>
                          <td className="py-2 text-right tabular-nums">{BRL.format(l.extrato.custoUsado)}</td>
                        </tr>
                      </tbody>
                    </table>

                    <div className="mt-3 rounded-lg bg-gray-50 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className="text-gray-600">
                          {BRL.format(l.extrato.custoUsado)}
                          {' × '}
                          <b className="text-grafite">{NUM4.format(l.extrato.multiplicador)}</b>
                          <span className="ml-1 text-xs text-gray-400">({NUM4.format(l.extrato.markupPct)}% de markup)</span>
                        </span>
                        <span className="text-base font-extrabold text-verde-escuro">
                          R$ {BRL.format(l.extrato.preco)}/m
                        </span>
                      </div>

                      {l.precoPraticado != null && (
                        <div className="mt-2 border-t border-gray-200 pt-2 text-xs">
                          {/* 🔴 O QUE FOI VENDIDO contra o que a tabela mandava.
                              É a pergunta que o Kaique realmente faz: não "a
                              conta está certa", mas "vendemos pelo preço certo". */}
                          <span className="text-gray-500">Preço praticado no item: </span>
                          <b className="text-grafite">R$ {BRL.format(l.precoPraticado)}/m</b>
                          {Math.abs(l.precoPraticado - l.extrato.preco) > 0.01 && (
                            <span className={cls('ml-2 font-semibold', l.precoPraticado < l.extrato.preco ? 'text-red-700' : 'text-verde-escuro')}>
                              {l.precoPraticado < l.extrato.preco ? '▼' : '▲'}{' '}
                              {BRL.format(Math.abs(l.precoPraticado - l.extrato.preco))} ({
                                BRL.format(Math.abs(l.precoPraticado / l.extrato.preco - 1) * 100)
                              }% {l.precoPraticado < l.extrato.preco ? 'abaixo' : 'acima'} da tabela)
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
              )
            })}

            <p className="text-[11px] text-gray-400">
              O cálculo aqui usa o custo e a margem de AGORA. Se o cadastro mudou depois da venda, o preço praticado pode
              divergir por isso — e não por erro.
            </p>
          </div>
        </div>
      )}
    </>
  )
}
