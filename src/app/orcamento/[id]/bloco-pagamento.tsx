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
/** Sempre uma casa na tabela: "17%" ao lado de "13,6%" desalinhava a coluna. */
const pctTabela = (n: number) => `${new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(n)}%`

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

      {opcoes.cartao.length > 0 && (
        <>
          <div style={{ fontSize: '9.5pt', fontWeight: 700, color: '#14181a', marginTop: '1.5mm' }}>
            Saldo no cartão de crédito{' '}
            <span style={{ fontWeight: 400, color: CINZA }}>· os juros incidem só sobre o saldo; a entrada é paga em PIX</span>
          </div>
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
                    {['Vezes', 'Parcela', 'Juros', 'Total no cartão'].map((t, j) => (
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
                        <td style={{ ...celula, textAlign: 'right', fontSize: '8pt', color: CINZA }}>{pctTabela(c.taxaPct)}</td>
                        <td style={{ ...celula, textAlign: 'right', fontSize: '8.5pt', color: CINZA }}>{reais(c.totalCliente)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            ))}
          </div>
        </>
      )}

      {temSaldo && !fechada && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '4mm',
            marginTop: '2.5mm',
            padding: '2.5mm 3.5mm',
            background: VERDE_CLARO,
            borderLeft: `1.2mm solid ${VERDE}`,
            borderRadius: '8px',
          }}
        >
          <div>
            <div style={{ fontSize: '10.5pt', fontWeight: 800, color: VERDE, letterSpacing: '.02em' }}>À VISTA NO PIX</div>
            <div style={{ fontSize: '9.5pt', color: CINZA, marginTop: '0.5mm' }}>
              {/* Sem cartão entre as opções, falar em "juros de cartão" apresentaria
                  uma forma de pagamento que este orçamento não oferece. */}
              {opcoes.cartao.length > 0 ? 'Saldo sem juros de cartão' : 'Saldo à vista'} · total da compra {reais(opcoes.pix.total)}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '15pt', fontWeight: 800, color: VERDE, whiteSpace: 'nowrap' }}>{reais(opcoes.pix.saldo)}</div>
            {opcoes.economiaNoPix != null && opcoes.economiaNoPix > 0 && (
              <div style={{ fontSize: '8.5pt', color: CINZA, whiteSpace: 'nowrap' }}>
                até {reais(opcoes.economiaNoPix)} a menos que no cartão
              </div>
            )}
          </div>
        </div>
      )}

    </section>
  )
}

/**
 * A entrada e o saldo, ao lado do total. Moram na linha do TOTAL, e não no
 * bloco de pagamento: aquele lado da folha ficava vazio, e uma faixa própria
 * empurrava as condições para uma terceira folha (medido: 328 mm numa A4 de 297).
 */
export function EntradaESaldo({ opcoes }: { opcoes: OpcoesDePagamento }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'auto auto', columnGap: '5mm', rowGap: '1mm', alignItems: 'baseline', alignSelf: 'end' }}>
      {/* Sem entrada, "Entrada de 0% · PIX R$ 0,00" é linha que não diz nada. */}
      {opcoes.entrada > 0 ? (
        <>
          <span style={{ fontSize: '10pt', color: CINZA }}>Entrada de {formatarPct(opcoes.entradaPct)}% · PIX</span>
          <span style={{ fontSize: '12.5pt', fontWeight: 800, color: '#14181a', whiteSpace: 'nowrap' }}>{reais(opcoes.entrada)}</span>
        </>
      ) : (
        <span style={{ fontSize: '10pt', color: CINZA, gridColumn: '1 / -1' }}>Sem entrada</span>
      )}
      <span style={{ fontSize: '10pt', color: CINZA }}>{opcoes.saldo > 0 ? 'Saldo' : 'Saldo · quitado na entrada'}</span>
      <span style={{ fontSize: '12.5pt', fontWeight: 800, color: '#14181a', whiteSpace: 'nowrap' }}>{reais(opcoes.saldo)}</span>
    </div>
  )
}
