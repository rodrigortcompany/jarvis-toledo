// AS CONDIÇÕES DE PAGAMENTO DO ORÇAMENTO — entrada, o saldo no cartão em cada
// faixa da tabela e o saldo à vista no PIX.
//
// 🔴 PEDIDO DO RODRIGO (14/09/2026): "mostrar as opções de parcelamento no
// orçamento ... em todos os orçamentos ... a entrada com trinta por cento ... e o
// restante já vim puxando as parcelas do cartão ... e abaixo ... pagar à vista no
// PIX ... o valor total porém sem juros acrescidos da máquina de cartão".
//
// Os números vêm prontos de `opcoesDePagamento` — a mesma conta da prévia na
// tela do negócio e do fechamento da venda. Este arquivo só desenha.
//
// ⚠️ NÃO É "DESCONTO À VISTA". O preço à vista é o mesmo do orçamento; o que o
// PIX evita é o juro do cartão. O papel diz "sem juros" e mostra quanto de juro
// deixa de pagar — chamar isso de desconto seria anunciar um abatimento que não
// existe na tabela de preço.

import type { OpcoesDePagamento } from '@/domain/taxa-cartao'
import { formatarPct } from '@/domain/taxa-cartao'

const VERDE = '#23803e'
const CINZA = '#5b6166'
/** verde-vapor (DESIGN.md). */
const VERDE_CLARO = '#e9f3ec'

/** Mesmo formato de `fmtNum` (lib/data), sem arrastar o módulo server-only para cá. */
const reais = (n: number) => `R$ ${new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}`

/**
 * "Saldo em até 12x" — o teto sai da própria tabela, não de um 12 escrito à mão.
 * Venda fechada tem uma faixa só: "Saldo em 6x". Tabela sem cartão: "Saldo".
 */
export function rotuloDoSaldo(opcoes: OpcoesDePagamento, fechada = false): string {
  if (opcoes.cartao.length === 0) return 'Saldo'
  const vezes = opcoes.cartao.map((c) => c.parcelas)
  if (fechada && vezes.length === 1) return `Saldo em ${vezes[0]}x`
  return `Saldo em até ${Math.max(...vezes)}x`
}

export function BlocoPagamento({
  opcoes,
  parcelasCombinadas,
  fechada = false,
}: {
  opcoes: OpcoesDePagamento
  /** A faixa que a vendedora combinou com o cliente (`cartao_parcelas`); `null` quando ainda não há. */
  parcelasCombinadas: number | null
  /** Venda fechada: sem a alternativa do PIX — o papel repete o que foi fechado. */
  fechada?: boolean
}) {
  const temSaldo = opcoes.saldo > 0
  // Cinco linhas por coluna: 3x–7x à esquerda, 8x–12x à direita.
  const POR_COLUNA = 5
  const colunas = Array.from({ length: Math.ceil(opcoes.cartao.length / POR_COLUNA) }, (_, i) =>
    opcoes.cartao.slice(i * POR_COLUNA, (i + 1) * POR_COLUNA),
  )
  return (
    // Compacto de propósito: com um item e o desenho do perfil, o orçamento
    // tem que caber numa folha — a segunda do completo (medido no PDF A4).
    <section style={{ marginTop: '4mm', breakInside: 'avoid' }} aria-label="Condições de pagamento">
      <div style={{ fontSize: '9.5pt', textTransform: 'uppercase', letterSpacing: '.04em', color: CINZA }}>
        {fechada ? 'Condição de pagamento fechada' : 'Condições de pagamento'}
      </div>

      {/* 🔴 ENTRADA E SALDO, UMA LINHA CADA (Rodrigo, 15/09/2026: "Deixar somente a
          Entrada xxx 30% + saldo xxxxxxx em yyy no cartão" e, no mesmo dia, "esse
          saldo deve ficar escrito: Saldo em até 12x: xxxxxxx. E abaixo as parcelas
          todas"): sem o bloco de total, é aqui que o cliente lê quanto dá de entrada
          e quanto sobra para parcelar — e a tabela logo abaixo parcela esse saldo. */}
      <div style={{ fontSize: '11pt', color: '#14181a', marginTop: '1.5mm', lineHeight: 1.5 }} data-resumo="entrada-saldo">
        {!temSaldo ? (
          <div data-linha="entrada">
            Pagamento integral na entrada: <strong style={{ whiteSpace: 'nowrap' }}>{reais(opcoes.entrada)}</strong>
          </div>
        ) : (
          <>
            <div data-linha="entrada">
              {opcoes.entrada > 0 ? (
                <>
                  Entrada de {formatarPct(opcoes.entradaPct)}% no PIX: <strong style={{ whiteSpace: 'nowrap' }}>{reais(opcoes.entrada)}</strong>
                </>
              ) : (
                'Sem entrada'
              )}
            </div>
            {/* Com cartão, SÓ O RÓTULO (Rodrigo, 15/09/2026: "Tirar esse valor TOTAL do
                restante saldo. Deixar somente 'Saldo em até 12x:' e a tabela abaixo"): a
                tabela logo embaixo já diz quanto dá cada parcela. Sem cartão não há
                tabela, e o valor fica — senão o saldo some da folha. */}
            <div data-linha="saldo">
              {opcoes.cartao.length > 0 ? (
                `${rotuloDoSaldo(opcoes, fechada)}:`
              ) : (
                <>
                  {rotuloDoSaldo(opcoes, fechada)}: <strong style={{ whiteSpace: 'nowrap' }}>{reais(opcoes.saldo)}</strong>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {opcoes.cartao.length > 0 && temSaldo && (
        <>
          {/* 🔴 TODAS AS PARCELAS, DE 3x A 12x (Rodrigo, 14/09/2026: "é importante
              ter todas as parcelas pro lead escolher de forma mais fácil ... pode
              ficar menorzinho"). Dez cartões lado a lado não cabiam; em tabela, em
              duas colunas de cinco, o cliente lê de cima para baixo e compara
              parcela com parcela. Uma coluna só quando há até cinco opções (a
              venda fechada mostra só a dela). */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: colunas.length > 1 ? '1fr 1fr' : 'minmax(0, 92mm)',
              columnGap: '6mm',
              marginTop: '1.5mm',
            }}
          >
            {colunas.map((grupo, i) => (
              <table key={i} style={{ width: '100%', borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums' }}>
                <thead>
                  <tr>
                    {/* Só vezes e parcela (Rodrigo, 14 e 15/09/2026: "tira essa barra dos
                        JUROS" e "tira esse total"): o cliente escolhe pela parcela. */}
                    {['Vezes', 'Parcela'].map((t, j) => (
                      <th
                        key={t}
                        style={{
                          textAlign: j === 0 ? 'left' : 'right',
                          fontSize: '7pt',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          letterSpacing: '.04em',
                          color: CINZA,
                          padding: '0 1.5mm 0.8mm',
                          borderBottom: `1px solid ${VERDE}`,
                        }}
                      >
                        {t}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {grupo.map((c) => {
                    const combinada = parcelasCombinadas === c.parcelas
                    const celula = { padding: '0.7mm 1.5mm', borderBottom: '1px solid #eef0f1', whiteSpace: 'nowrap' as const }
                    return (
                      <tr
                        key={c.parcelas}
                        data-parcelas={c.parcelas}
                        data-combinada={combinada ? 'sim' : undefined}
                        style={combinada ? { background: VERDE_CLARO, boxShadow: `inset 0.8mm 0 0 ${VERDE}` } : undefined}
                      >
                        <td style={{ ...celula, fontSize: '9.5pt', fontWeight: 800, color: VERDE }}>
                          {c.parcelas}x
                          {combinada && (
                            <span style={{ fontSize: '6pt', fontWeight: 800, letterSpacing: '.04em', marginLeft: '1.5mm' }}>COMBINADA</span>
                          )}
                        </td>
                        <td style={{ ...celula, textAlign: 'right', fontSize: '9.5pt', fontWeight: 800, color: '#14181a' }}>
                          {reais(c.valorParcela)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            ))}
          </div>
        </>
      )}

      {/* 🔴 CONDIÇÃO ESPECIAL À VISTA (Rodrigo, 15/09/2026: "valor total no pix, e
          tbm o valor pix do saldo"). Duas formas de pagar sem juros de cartão: tudo
          no PIX de uma vez, ou a entrada e depois o saldo no PIX. Não é desconto —
          é o preço sem os juros da maquininha. Venda fechada não oferece
          alternativa: o papel repete o que foi combinado. */}
      {!fechada && (
        <div
          data-condicao-especial
          style={{
            marginTop: '2.5mm',
            padding: '2.5mm 3.5mm',
            background: VERDE_CLARO,
            borderLeft: `1.2mm solid ${VERDE}`,
            borderRadius: '8px',
          }}
        >
          <div style={{ fontSize: '10.5pt', fontWeight: 800, color: VERDE, letterSpacing: '.02em' }}>
            CONDIÇÃO ESPECIAL À VISTA NO PIX
            {opcoes.cartao.length > 0 && <span style={{ fontSize: '9pt', fontWeight: 400, color: CINZA, letterSpacing: 0 }}> · sem juros de cartão</span>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: temSaldo && opcoes.entrada > 0 ? '1fr 1fr' : '1fr', gap: '6mm', marginTop: '1.5mm' }}>
            <div>
              <div style={{ fontSize: '9.5pt', color: CINZA }}>Valor total no PIX</div>
              <div style={{ fontSize: '15pt', fontWeight: 800, color: VERDE, whiteSpace: 'nowrap' }}>{reais(opcoes.pix.total)}</div>
            </div>
            {temSaldo && opcoes.entrada > 0 && (
              <div>
                <div style={{ fontSize: '9.5pt', color: CINZA }}>Saldo no PIX, depois da entrada</div>
                <div style={{ fontSize: '15pt', fontWeight: 800, color: VERDE, whiteSpace: 'nowrap' }}>{reais(opcoes.pix.saldo)}</div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
