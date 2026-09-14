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
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${opcoes.cartao.length}, 1fr)`,
              gap: '2.5mm',
              marginTop: '1.5mm',
            }}
          >
            {opcoes.cartao.map((c) => {
              const combinada = parcelasCombinadas === c.parcelas
              return (
                <div
                  key={c.parcelas}
                  data-parcelas={c.parcelas}
                  data-combinada={combinada ? 'sim' : undefined}
                  style={{
                    border: combinada ? `2px solid ${VERDE}` : '1px solid #e5e7eb',
                    background: combinada ? VERDE_CLARO : '#fff',
                    borderRadius: '8px',
                    padding: combinada ? '1.8mm 2.3mm' : '2mm 2.5mm',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '1mm' }}>
                    <span style={{ fontSize: '12pt', fontWeight: 800, color: VERDE }}>{c.parcelas}x</span>
                    {combinada && (
                      <span style={{ fontSize: '7pt', fontWeight: 800, color: VERDE, letterSpacing: '.04em' }}>COMBINADA</span>
                    )}
                  </div>
                  <div style={{ fontSize: '11.5pt', fontWeight: 800, color: '#14181a', whiteSpace: 'nowrap' }}>
                    {reais(c.valorParcela)}
                  </div>
                  <div style={{ fontSize: '8pt', color: CINZA }}>juros de {formatarPct(c.taxaPct)}%</div>
                  <div style={{ fontSize: '8pt', color: CINZA }}>total {reais(c.totalCliente)}</div>
                </div>
              )
            })}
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
