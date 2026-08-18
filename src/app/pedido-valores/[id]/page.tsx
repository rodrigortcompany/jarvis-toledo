// FOLHA DO PEDIDO COM VALOR — mapa mental (Rodrigo, 31/07/2026):
// "na folha do pedido (com valor) aparecer somente quando finalizado em PCP
// Kanban, ao lado do Ver folha. Constar como ficou a condição de pagamento (se
// tem saldo a receber na entrega, quanto falta, quanto de entrada, etc),
// incluir uma barrinha de progresso do pagamento."
//
// ⚠️ POR QUE SÓ DEPOIS DE FINALIZADO: enquanto está produzindo, o número que
// importa é medida e quantidade — e a regra de ouro do projeto é que a folha de
// produção e o romaneio do motorista NUNCA mostram preço. Esta folha é a de
// EXPEDIÇÃO: existe para quem entrega saber o que ainda tem a receber na porta
// do cliente. Antes da produção terminar, ela só serviria para vazar preço no
// chão de fábrica.
//
// ⚠️ NÃO substitui `/orcamento/[id]` (proposta ao cliente, antes da venda) nem
// `/pdf-producao/[id]` (chão de fábrica, sem valores). São três documentos com
// três leitores.

import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { AcessoNegado, auditar, db, exigirPapel, fmtData, fmtNum } from '@/lib/data'
import { somaPagamentos, percentualPago, saldoAReceber, statusPagamento } from '@/domain/pagamento'
import { rotuloDocumento } from '@/domain/numeracao'
import { podeVerDocumento } from '@/domain/carteira'
import { BotaoImprimirSimples } from '@/app/orcamento/[id]/botao-imprimir'

const VERDE = '#23803e'
const CINZA = '#5b6166'
const VERMELHO = '#b91c1c'

function reais(n: number): string {
  return `R$ ${fmtNum(n)}`
}

/** 'YYYY-MM-DD' → 'dd/mm/aaaa', ancorado ao meio-dia -03:00 (não volta um dia). */
function dataBR(d: string | null | undefined): string {
  if (!d) return '—'
  return fmtData(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T12:00:00-03:00` : d)
}

interface PedidoRow {
  id: string
  numero: number
  valor_produtos: number | string | null
  valor_frete: number | string | null
  valor_total: number | string | null
  status_pagamento: string
  cliente_retira: boolean
  previsao_entrega: string | null
  liberado_em: string | null
  criado_em: string
  vendedor_id: string | null
  cliente: { nome: string; telefones: string[] | null; cpf_cnpj: string | null } | null
}

interface PagamentoRow {
  valor: number | string
  tipo: string
  data: string | null
  observacoes: string | null
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  try {
    // 🔴 O TÍTULO TAMBÉM É DADO (auditoria de 17/08/2026). O corpo já recusava
    // documento de outra carteira, mas o `generateMetadata` roda ANTES dele e
    // consultava sem conferir dono: a página dizia "não encontrado" enquanto a
    // aba do navegador mostrava o número do documento e, pelo rótulo, se ele já
    // tinha sido liberado. Vazamento pequeno, mas é vazamento — e é por onde se
    // varre a numeração da empresa sem abrir uma página sequer.
    const { perfil } = await exigirPapel('pcp', 'financeiro', 'vendedor')
    const { id } = await params
    const { data } = await db().from('toledo_pedidos').select('numero, criado_em, liberado_em, vendedor_id').eq('id', id).maybeSingle()
    if (data?.numero && podeVerDocumento(perfil, data)) return { title: `${rotuloDocumento(data)} — valores` }
  } catch {
    // sem acesso / id inválido — título genérico
  }
  return { title: 'Pedido — valores' }
}

export default async function FolhaValoresPage({ params }: { params: Promise<{ id: string }> }) {
  // Papéis com direito a VER PREÇO. `producao` e `motorista` ficam de fora de
  // propósito — é a mesma fronteira que mantém a folha de produção sem valores.
  let perfil
  try {
    ;({ perfil } = await exigirPapel('pcp', 'financeiro', 'vendedor'))
  } catch (e) {
    if (e instanceof AcessoNegado) redirect('/sem-acesso')
    throw e
  }

  const { id } = await params
  const { data: pedidoData } = await db()
    .from('toledo_pedidos')
    .select(
      'id, numero, criado_em, valor_produtos, valor_frete, valor_total, status_pagamento, cliente_retira, previsao_entrega, liberado_em, vendedor_id, cliente:cliente_id(nome, telefones, cpf_cnpj)',
    )
    .eq('id', id)
    .maybeSingle()
  if (!pedidoData) notFound()
  const pedido = pedidoData as unknown as PedidoRow

  // CARTEIRA: esta folha tem VALOR, desconto e saldo. A vendedora vê a dela.
  if (!podeVerDocumento(perfil, pedido)) notFound()

  const [{ data: pagData }, { data: opsData }] = await Promise.all([
    db().from('toledo_pedido_pagamentos').select('valor, tipo, data, observacoes').eq('pedido_id', id).order('data'),
    db().from('toledo_ordens_producao').select('status').eq('pedido_id', id),
  ])

  const pagamentos = (pagData ?? []) as unknown as PagamentoRow[]
  const total = Number(pedido.valor_total ?? 0)
  const pago = somaPagamentos(pagamentos.map((p) => ({ valor: Number(p.valor) })))
  const saldo = saldoAReceber(pago, total)
  const pct = percentualPago(pago, total)
  const status = statusPagamento(pago, total)
  const entrada = pagamentos.filter((p) => p.tipo === 'ENTRADA').reduce((a, p) => a + Number(p.valor), 0)

  // A folha existe para a EXPEDIÇÃO: só faz sentido com a produção terminada.
  const ativas = (opsData ?? []).filter((o) => (o as { status: string }).status !== 'CANCELADO')
  const produzido = ativas.length > 0 && ativas.every((o) => (o as { status: string }).status === 'FINALIZADO')

  await auditar({
    usuario_id: perfil.user_id,
    acao: 'pedido.folha_valores',
    entidade: 'toledo_pedidos',
    entidade_id: id,
    depois: { numero: pedido.numero, saldo },
  })

  const cor = status === 'PAGO' ? VERDE : status === 'PARCIAL' ? '#b45309' : VERMELHO

  return (
    <div style={{ background: '#f3f4f6', minHeight: '100vh' }}>
      <div className="pdfprod-toolbar sticky top-0 z-40 flex items-center justify-between gap-4 bg-gray-900 px-4 py-3 text-white lg:px-6">
        <div className="flex min-w-0 items-center gap-4 text-sm">
          <Link href="/painel/pcp" className="whitespace-nowrap text-gray-300 transition hover:text-white">
            ← Kanban PCP
          </Link>
          <span className="truncate font-semibold">{rotuloDocumento(pedido)} — valores</span>
        </div>
        <BotaoImprimirSimples />
      </div>

      <div style={{ maxWidth: '210mm', margin: '0 auto', background: '#fff', padding: '12mm', minHeight: '297mm' }}>
        {/* Cabeçalho */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '6mm' }}>
          <img src="/toledo-logo.png" alt="Toledo Metais" style={{ height: '16mm' }} />
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '18pt', fontWeight: 800 }}>{rotuloDocumento(pedido)}</div>
            <div style={{ fontSize: '10pt', color: CINZA }}>
              Entrega prevista: <b>{dataBR(pedido.previsao_entrega)}</b>
            </div>
            <div style={{ fontSize: '10pt', color: CINZA }}>
              {pedido.cliente_retira ? 'CLIENTE RETIRA NA FÁBRICA' : 'ENTREGA POR NOSSA CONTA'}
            </div>
          </div>
        </div>

        {!produzido && (
          <div
            style={{
              marginTop: '5mm',
              border: `1.5pt solid ${VERMELHO}`,
              borderRadius: '2mm',
              padding: '2mm 3mm',
              fontSize: '10pt',
              fontWeight: 700,
              color: VERMELHO,
            }}
          >
            PRODUÇÃO AINDA NÃO FINALIZADA — folha de conferência, não use para entrega.
          </div>
        )}

        {/* Cliente */}
        <div style={{ marginTop: '6mm', borderTop: '2px solid #000', paddingTop: '3mm' }}>
          <div style={{ fontSize: '9pt', fontWeight: 700, color: CINZA }}>CLIENTE</div>
          <div style={{ fontSize: '15pt', fontWeight: 800 }}>{pedido.cliente?.nome ?? '—'}</div>
          <div style={{ fontSize: '10pt', color: CINZA }}>
            {pedido.cliente?.telefones?.[0] ?? '—'}
            {pedido.cliente?.cpf_cnpj ? ` · ${pedido.cliente.cpf_cnpj}` : ''}
          </div>
        </div>

        {/* Valores */}
        <div style={{ marginTop: '6mm' }}>
          <div style={{ fontSize: '9pt', fontWeight: 700, color: CINZA }}>VALORES</div>
          <table style={{ width: '100%', fontSize: '11pt', marginTop: '2mm', borderCollapse: 'collapse' }}>
            <tbody>
              <tr>
                <td style={{ padding: '1.5mm 0' }}>Produtos</td>
                <td style={{ padding: '1.5mm 0', textAlign: 'right' }}>{reais(Number(pedido.valor_produtos ?? 0))}</td>
              </tr>
              <tr>
                <td style={{ padding: '1.5mm 0' }}>Frete</td>
                <td style={{ padding: '1.5mm 0', textAlign: 'right' }}>{reais(Number(pedido.valor_frete ?? 0))}</td>
              </tr>
              <tr style={{ borderTop: '1.5pt solid #000' }}>
                <td style={{ padding: '2mm 0', fontSize: '14pt', fontWeight: 800 }}>TOTAL DO PEDIDO</td>
                <td style={{ padding: '2mm 0', textAlign: 'right', fontSize: '14pt', fontWeight: 800 }}>{reais(total)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Condição de pagamento + barra de progresso */}
        <div style={{ marginTop: '6mm', border: `2pt solid ${cor}`, borderRadius: '2mm', padding: '4mm' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <div style={{ fontSize: '11pt', fontWeight: 800, color: cor }}>
              {status === 'PAGO' ? 'PEDIDO QUITADO' : status === 'PARCIAL' ? 'PAGAMENTO PARCIAL' : 'SEM PAGAMENTO'}
            </div>
            <div style={{ fontSize: '10pt', color: CINZA }}>{fmtNum(pct, 1)}% pago</div>
          </div>

          {/* Barrinha de progresso (pedido do Rodrigo) */}
          <div style={{ marginTop: '2mm', height: '5mm', background: '#e5e7eb', borderRadius: '1mm', overflow: 'hidden' }}>
            <div style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: '100%', background: cor }} />
          </div>

          <table style={{ width: '100%', fontSize: '11pt', marginTop: '3mm', borderCollapse: 'collapse' }}>
            <tbody>
              {entrada > 0 && (
                <tr>
                  <td style={{ padding: '1mm 0' }}>Entrada</td>
                  <td style={{ padding: '1mm 0', textAlign: 'right' }}>{reais(entrada)}</td>
                </tr>
              )}
              <tr>
                <td style={{ padding: '1mm 0' }}>Já recebido</td>
                <td style={{ padding: '1mm 0', textAlign: 'right' }}>{reais(pago)}</td>
              </tr>
              <tr style={{ borderTop: '1pt solid #d1d5db' }}>
                <td style={{ padding: '2mm 0', fontSize: '14pt', fontWeight: 800, color: cor }}>
                  {saldo > 0.005 ? 'A RECEBER NA ENTREGA' : 'NADA A RECEBER'}
                </td>
                <td style={{ padding: '2mm 0', textAlign: 'right', fontSize: '14pt', fontWeight: 800, color: cor }}>
                  {reais(saldo)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Histórico dos recebimentos — quem entrega precisa saber o que já entrou */}
        {pagamentos.length > 0 && (
          <div style={{ marginTop: '6mm' }}>
            <div style={{ fontSize: '9pt', fontWeight: 700, color: CINZA }}>RECEBIMENTOS</div>
            <table style={{ width: '100%', fontSize: '10pt', marginTop: '2mm', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1pt solid #d1d5db', color: CINZA }}>
                  <th style={{ textAlign: 'left', padding: '1mm 0' }}>DATA</th>
                  <th style={{ textAlign: 'left', padding: '1mm 0' }}>TIPO</th>
                  <th style={{ textAlign: 'left', padding: '1mm 0' }}>OBS</th>
                  <th style={{ textAlign: 'right', padding: '1mm 0' }}>VALOR</th>
                </tr>
              </thead>
              <tbody>
                {pagamentos.map((p, i) => (
                  <tr key={i} style={{ borderBottom: '0.5pt solid #eee' }}>
                    <td style={{ padding: '1.5mm 0' }}>{dataBR(p.data)}</td>
                    <td style={{ padding: '1.5mm 0' }}>{p.tipo === 'ENTRADA' ? 'Entrada' : 'Parcela'}</td>
                    <td style={{ padding: '1.5mm 0' }}>{p.observacoes ?? '—'}</td>
                    <td style={{ padding: '1.5mm 0', textAlign: 'right' }}>{reais(Number(p.valor))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {saldo > 0.005 && (
          <div style={{ marginTop: '8mm', border: '1pt dashed #9ca3af', borderRadius: '2mm', padding: '4mm' }}>
            <div style={{ fontSize: '10pt', fontWeight: 700 }}>RECEBIDO NA ENTREGA</div>
            <div style={{ marginTop: '6mm', display: 'flex', gap: '6mm', fontSize: '10pt', color: CINZA }}>
              <div style={{ flex: 1, borderTop: '1pt solid #000', paddingTop: '1.5mm' }}>Valor recebido</div>
              <div style={{ flex: 1, borderTop: '1pt solid #000', paddingTop: '1.5mm' }}>Forma</div>
              <div style={{ flex: 1, borderTop: '1pt solid #000', paddingTop: '1.5mm' }}>Assinatura do cliente</div>
            </div>
          </div>
        )}

        <div style={{ marginTop: '8mm', fontSize: '8pt', color: CINZA }}>
          Toledo Metais · documento interno de expedição · gerado em {fmtData(new Date().toISOString(), true)}
        </div>
      </div>
    </div>
  )
}
