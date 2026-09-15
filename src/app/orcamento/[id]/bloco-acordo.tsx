// O ACORDO DO GANHO NO PAPEL — valor total, pagamento combinado e entrega.
//
// 🔴 PEDIDO DO RODRIGO (15/09/2026), com o print de um pedido impresso: "No
// pedido, precisa estar como ficou acordado o pagamento, endereço completo da
// entrega (com referência), e valor total, meios de pagamentos".
//
// Venda fechada não imprime cardápio de parcelas: imprime o que foi combinado. As
// frases vêm prontas de `domain/acordo-do-ganho` — as mesmas que vão para o
// histórico do negócio. Este arquivo só desenha.

const VERDE = '#23803e'
const CINZA = '#5b6166'

const reais = (n: number) => `R$ ${new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}`

export interface AcordoNoPapel {
  total: number
  pagamento: string[]
  /** Linhas do endereço, ou "Cliente retira na fábrica". `null` em venda fechada antes de 15/09. */
  entrega: string[] | null
}

export function BlocoAcordo({ acordo }: { acordo: AcordoNoPapel }) {
  const titulo = { fontSize: '9.5pt', textTransform: 'uppercase' as const, letterSpacing: '.04em', color: CINZA }
  return (
    <section style={{ marginTop: '4mm', breakInside: 'avoid' }} aria-label="Acordo do pedido" data-acordo>
      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: '6mm',
          padding: '2.5mm 3.5mm',
          background: '#e9f3ec',
          borderLeft: `1.2mm solid ${VERDE}`,
          borderRadius: '8px',
        }}
      >
        <span style={{ fontSize: '10.5pt', fontWeight: 800, color: VERDE, letterSpacing: '.02em' }}>VALOR TOTAL DO PEDIDO</span>
        <span style={{ fontSize: '15pt', fontWeight: 800, color: VERDE, whiteSpace: 'nowrap' }} data-total>
          {reais(acordo.total)}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: acordo.entrega ? '1fr 1fr' : '1fr', gap: '6mm', marginTop: '3mm' }}>
        <div data-pagamento>
          <div style={titulo}>Pagamento acordado</div>
          {acordo.pagamento.map((linha) => (
            <div key={linha} style={{ fontSize: '11pt', color: '#14181a', marginTop: '1mm', lineHeight: 1.45 }}>
              {linha}
            </div>
          ))}
        </div>
        {acordo.entrega && (
          <div data-entrega>
            <div style={titulo}>Entrega</div>
            {acordo.entrega.map((linha, i) => (
              <div
                key={linha}
                style={{
                  fontSize: '11pt',
                  color: '#14181a',
                  marginTop: '1mm',
                  lineHeight: 1.45,
                  // A primeira linha é a rua (ou a retirada): é o que se procura primeiro.
                  fontWeight: i === 0 ? 700 : 400,
                }}
              >
                {linha}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
