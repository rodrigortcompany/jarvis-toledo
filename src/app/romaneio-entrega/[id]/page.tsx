// Romaneio de Entrega (Fase 3) — DOCUMENTO A4 PARA O MOTORISTA imprimir e levar
// na cabine. Print-view em HTML (botão / Cmd+P), mesmo padrão do pdf-producao.
//
// REGRA DE OURO: este documento NUNCA mostra preço, frete, pagamento nem qualquer
// valor em R$. O motorista precisa de CLIENTE, TELEFONE, ENDEREÇO e o que levar —
// nada de dinheiro. Nenhuma coluna de valor é sequer selecionada abaixo.
//
// Guard próprio (não usa guardLogistica): o MOTORISTA também precisa abrir isto,
// além de logística/pcp — e admin sempre passa (exigirPapel).

import { numeroComAno } from '@/domain/numeracao'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { AcessoNegado, db, exigirPapel, fmtData, fmtNum } from '@/lib/data'
import { dataPorExtenso } from '@/domain/entrega'
import { BotaoImprimir } from '@/app/pdf-producao/[id]/botao-imprimir'
import { mmDoComprimento } from '@/domain/milimetros'

const AMARELO = '#FFF3C4' // marca-texto do telefone/endereço (o que o motorista usa)

interface RomaneioRow {
  id: string
  status: string
  data_prevista: string | null
  observacoes: string | null
  created_at: string
  veiculo: { identificacao: string; placa: string | null } | null
  motorista: { nome: string } | null
}

interface EnderecoRow {
  logradouro: string | null
  numero: string | null
  bairro: string | null
  cidade: string | null
  uf: string | null
  cep: string | null
  /** Migration 081: o motorista precisa achar a obra. */
  complemento?: string | null
  referencia?: string | null
}

interface PedidoRow {
  id: string
  numero: number
  criado_em: string
  /** Data prometida ao cliente — vai impressa na folha do motorista. */
  previsao_entrega: string | null
  cliente_id: string | null
  endereco_entrega_id: string | null
  cliente: { nome: string; telefones: string[] | null } | null
}

interface ItemRow {
  id: string
  pedido_id: string
  produto_id: string
  area_m2: number
  /** 'UN' = peça (parafuso, cumieira — 15/09/2026): carrega-se por quantidade de peças. */
  unidade: string | null
  quantidade_un: number | null
}

/** 'YYYY-MM-DD' → 'dd/mm/aaaa'. Meio-dia -03:00 pra a data não voltar um dia. */
function dataBR(d: string): string {
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T12:00:00-03:00` : d
  const dt = new Date(iso)
  return Number.isNaN(dt.getTime())
    ? d
    : new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(dt)
}

/** Nº do romaneio para humanos — não há coluna `numero`, então usamos um código
 *  curto e estável derivado do id (últimos 6 hex), suficiente pra bater papel/rádio. */
function numeroRomaneio(id: string): string {
  return id.replace(/-/g, '').slice(-6).toUpperCase()
}

/** Data DATE ('YYYY-MM-DD') ancorada ao meio-dia -03:00 pra não voltar um dia (fuso). */
function fmtDataSo(d: string | null | undefined): string {
  if (!d) return '—'
  return fmtData(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T12:00:00-03:00` : d)
}

/** Endereço completo em texto corrido, grande e legível pra digitar no GPS. */
function fmtEndereco(e: EnderecoRow | null): string {
  if (!e) return '—'
  const rua = [e.logradouro, e.numero ? `Nº ${e.numero}` : null, e.complemento || null].filter(Boolean).join(', ')
  const bairro = e.bairro ? `Bairro: ${e.bairro}` : null
  const cidadeUf = [e.cidade, e.uf].filter(Boolean).join(', ')
  const cepCidade = [e.cep, cidadeUf].filter(Boolean).join(' - ')
  const linha = [rua, bairro, cepCidade].filter(Boolean).join('. ')
  return linha || '—'
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  // Título = nome do arquivo ao salvar como PDF no diálogo de impressão.
  try {
    await exigirPapel('logistica', 'pcp', 'motorista')
    const { id } = await params
    const { data } = await db().from('toledo_romaneios').select('id').eq('id', id).maybeSingle()
    if (data?.id) return { title: `Romaneio Nº ${numeroRomaneio(data.id as string)}` }
  } catch {
    // sem acesso / id inválido — título genérico
  }
  return { title: 'Romaneio de Entrega' }
}

export default async function RomaneioEntregaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  // Guard próprio: motorista também abre; admin passa (exigirPapel).
  let ehMotorista = false
  let usuarioId = ''
  try {
    const { perfil } = await exigirPapel('logistica', 'pcp', 'motorista')
    ehMotorista = perfil.papel === 'motorista'
    usuarioId = perfil.user_id
  } catch (e) {
    if (e instanceof AcessoNegado) redirect('/sem-acesso')
    throw e
  }

  // ── Romaneio + veículo + motorista ─────────────────────────────────────
  const { data: romData } = await db()
    .from('toledo_romaneios')
    .select(
      'id, status, data_prevista, observacoes, created_at, motorista_id, veiculo:veiculo_id(identificacao, placa), motorista:motorista_id(nome)',
    )
    .eq('id', id)
    .maybeSingle()
  if (!romData) notFound()

  // MOTORISTA SÓ IMPRIME A PRÓPRIA CARGA. O papel `motorista` existe só pra
  // isto — e sem esta linha ele abria o romaneio de qualquer colega, que traz
  // nome, TELEFONE e ENDEREÇO COMPLETO de cada cliente da rota. Logística e
  // PCP continuam vendo todos (é o trabalho deles montarem as cargas).
  if (ehMotorista && (romData as { motorista_id: string | null }).motorista_id !== usuarioId) notFound()
  const romaneio = romData as unknown as RomaneioRow

  // ── Pedidos da carga, na ORDEM de entrega ──────────────────────────────
  const { data: vinculos } = await db()
    .from('toledo_romaneio_pedidos')
    .select('pedido_id, ordem')
    .eq('romaneio_id', id)
    .order('ordem', { ascending: true })
  const pedidoIds = [...new Set((vinculos ?? []).map((v) => v.pedido_id as string).filter(Boolean))]

  // ── Pedidos + cliente/telefone (SEM valores) ───────────────────────────
  const pedidosMap = new Map<string, PedidoRow>()
  const itensPorPedido = new Map<string, ItemRow[]>()
  const enderecoPorPedido = new Map<string, EnderecoRow | null>()
  const telhasPorItem = new Map<string, number>()
  const medidasPorItem = new Map<string, { quantidade: number; comprimento_m: number; pingadeira: boolean }[]>()
  const produtoPorId = new Map<string, string>()

  if (pedidoIds.length > 0) {
    const [{ data: peds }, { data: itens }] = await Promise.all([
      db()
        .from('toledo_pedidos')
        .select('id, numero, criado_em, previsao_entrega, cliente_id, endereco_entrega_id, cliente:cliente_id(nome, telefones)')
        .in('id', pedidoIds),
      db().from('toledo_itens_pedido').select('id, pedido_id, produto_id, area_m2, unidade, quantidade_un').in('pedido_id', pedidoIds),
    ])
    for (const p of (peds ?? []) as unknown as PedidoRow[]) pedidosMap.set(p.id, p)
    for (const it of (itens ?? []) as unknown as ItemRow[]) {
      const lista = itensPorPedido.get(it.pedido_id) ?? []
      lista.push(it)
      itensPorPedido.set(it.pedido_id, lista)
    }

    // Telhas: soma das quantidades de toledo_medidas por item.
    const itemIds = (itens ?? []).map((i) => i.id as string)
    const produtoIds = [...new Set((itens ?? []).map((i) => i.produto_id as string))]
    const [medidasQ, produtosQ] = await Promise.all([
      itemIds.length
        ? db().from('toledo_medidas').select('item_id, quantidade, comprimento_m, pingadeira').in('item_id', itemIds)
        : Promise.resolve({ data: [] }),
      produtoIds.length
        ? db().from('toledo_produtos').select('id, nome').in('id', produtoIds)
        : Promise.resolve({ data: [] }),
    ])
    for (const m of (medidasQ.data ?? []) as { item_id: string; quantidade: number; comprimento_m: number; pingadeira: boolean }[]) {
      telhasPorItem.set(m.item_id, (telhasPorItem.get(m.item_id) ?? 0) + Number(m.quantidade ?? 0))
      const lista = medidasPorItem.get(m.item_id) ?? []
      lista.push({ quantidade: Number(m.quantidade ?? 0), comprimento_m: Number(m.comprimento_m ?? 0), pingadeira: Boolean(m.pingadeira) })
      medidasPorItem.set(m.item_id, lista)
    }
    for (const pr of (produtosQ.data ?? []) as { id: string; nome: string }[]) produtoPorId.set(pr.id, pr.nome)

    // Endereço de ENTREGA: o do pedido quando houver; senão o 1º endereço do cliente.
    const comEntrega = [...pedidosMap.values()].filter((p) => p.endereco_entrega_id)
    const semEntrega = [...pedidosMap.values()].filter((p) => !p.endereco_entrega_id && p.cliente_id)
    const [entregasQ, clienteEndsQ] = await Promise.all([
      comEntrega.length
        ? db()
            .from('toledo_enderecos')
            .select('id, logradouro, numero, complemento, bairro, cidade, uf, cep, referencia')
            .in('id', comEntrega.map((p) => p.endereco_entrega_id as string))
        : Promise.resolve({ data: [] }),
      semEntrega.length
        ? db()
            .from('toledo_enderecos')
            .select('cliente_id, logradouro, numero, complemento, bairro, cidade, uf, cep, referencia')
            .in('cliente_id', semEntrega.map((p) => p.cliente_id as string))
            .order('created_at', { ascending: true })
        : Promise.resolve({ data: [] }),
    ])
    const endPorId = new Map<string, EnderecoRow>()
    for (const e of (entregasQ.data ?? []) as (EnderecoRow & { id: string })[]) endPorId.set(e.id, e)
    const endPorCliente = new Map<string, EnderecoRow>()
    for (const e of (clienteEndsQ.data ?? []) as (EnderecoRow & { cliente_id: string })[]) {
      if (!endPorCliente.has(e.cliente_id)) endPorCliente.set(e.cliente_id, e) // 1º (ordenado por created_at)
    }
    for (const p of pedidosMap.values()) {
      enderecoPorPedido.set(
        p.id,
        p.endereco_entrega_id
          ? endPorId.get(p.endereco_entrega_id) ?? null
          : p.cliente_id
            ? endPorCliente.get(p.cliente_id) ?? null
            : null,
      )
    }
  }

  const pedidos = pedidoIds.map((pid) => pedidosMap.get(pid)).filter((p): p is PedidoRow => p != null)

  return (
    <>
      <style>{`
        @page { size: A4; margin: 0; }
        .rom-folha {
          width: 210mm;
          min-height: 297mm;
          margin: 24px auto;
          padding: 15mm;
          background: #fff;
          color: #000;
          font-family: Arial, Helvetica, sans-serif;
          box-shadow: 0 2px 16px rgba(0,0,0,.18);
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .rom-pedido { break-inside: avoid; }
        @media print {
          body { background: #fff !important; }
          .rom-toolbar { display: none !important; }
          .rom-folha {
            margin: 0 !important;
            box-shadow: none !important;
            min-height: 0;
          }
        }
      `}</style>

      {/* Barra da tela — some na impressão */}
      <div className="rom-toolbar sticky top-0 z-40 bg-gray-900 text-white px-4 lg:px-6 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0 text-sm">
          <Link
            href={`/painel/logistica/romaneios/${romaneio.id}`}
            className="text-gray-300 hover:text-white whitespace-nowrap transition"
          >
            ← Romaneio
          </Link>
          <span className="font-semibold truncate">Romaneio de Entrega — Nº {numeroRomaneio(romaneio.id)}</span>
        </div>
        <BotaoImprimir />
      </div>

      {/* ── Folha A4 ── */}
      <div className="rom-folha">
        {/* Cabeçalho em caixa */}
        <header style={{ border: '2px solid #000', padding: '5mm 6mm' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '6mm' }}>
            <div>
              <div style={{ fontSize: '26pt', fontWeight: 800, lineHeight: 1.05, letterSpacing: '0.01em' }}>
                ROMANEIO DE ENTREGA
              </div>
              <div style={{ fontSize: '20pt', fontWeight: 700, marginTop: '1mm' }}>Nº {numeroRomaneio(romaneio.id)}</div>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/toledo-logo.png" alt="Toledo Metais" style={{ height: '14mm', width: 'auto', flexShrink: 0 }} />
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '2mm 8mm',
              marginTop: '4mm',
              fontSize: '13pt',
              lineHeight: 1.4,
            }}
          >
            <div>
              <span style={{ fontWeight: 700 }}>VEÍCULO: </span>
              {romaneio.veiculo?.identificacao ?? '—'}
              {romaneio.veiculo?.placa ? ` (${romaneio.veiculo.placa})` : ''}
            </div>
            <div>
              <span style={{ fontWeight: 700 }}>MOTORISTA: </span>
              {romaneio.motorista?.nome ?? '—'}
            </div>
            <div>
              <span style={{ fontWeight: 700 }}>DATA PREVISTA: </span>
              {/* Dia da semana na frente (mapa mental 7.3: "QUINTA-FEIRA 21/07/26") —
                  é o que o motorista lê de relance. */}
              {dataPorExtenso(romaneio.data_prevista)}
            </div>
            <div>
              <span style={{ fontWeight: 700 }}>EMITIDO EM: </span>
              {fmtData(romaneio.created_at)}
            </div>
          </div>
          {romaneio.observacoes?.trim() && (
            <div style={{ fontSize: '12pt', marginTop: '3mm', fontWeight: 700, textTransform: 'uppercase' }}>
              OBS.: {romaneio.observacoes.trim()}
            </div>
          )}
        </header>

        {/* Pedidos da carga — um bloco por entrega */}
        {pedidos.length === 0 ? (
          <div style={{ fontSize: '15pt', fontWeight: 700, marginTop: '8mm' }}>
            NENHUM PEDIDO NESTA CARGA.
          </div>
        ) : (
          pedidos.map((p, idx) => {
            const endereco = enderecoPorPedido.get(p.id) ?? null
            const telefones = (p.cliente?.telefones ?? []).filter(Boolean)
            const itens = itensPorPedido.get(p.id) ?? []
            return (
              <section
                key={p.id}
                className="rom-pedido"
                style={{ borderTop: '2px solid #000', marginTop: '6mm', paddingTop: '4mm' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '4mm' }}>
                  <div style={{ fontSize: '13pt', fontWeight: 700, color: '#555' }}>
                    ENTREGA {idx + 1} de {pedidos.length}
                  </div>
                  <div style={{ fontSize: '13pt', fontWeight: 700 }}>
                    PEDIDO {numeroComAno(p)}
                    {/* A data prometida vai junto: é o que o cliente cobra na porta. */}
                    {p.previsao_entrega && (
                      <span style={{ marginLeft: '4mm', fontWeight: 700 }}>· ENTREGA {dataBR(p.previsao_entrega)}</span>
                    )}
                  </div>
                </div>

                {/* CLIENTE — fonte bem grande */}
                <div style={{ fontSize: '20pt', fontWeight: 800, lineHeight: 1.15, marginTop: '2mm' }}>
                  {p.cliente?.nome ?? '—'}
                </div>

                {/* TELEFONE — grifado amarelo, é o que o motorista liga */}
                <div style={{ marginTop: '2.5mm' }}>
                  <span style={{ fontSize: '11pt', fontWeight: 700 }}>TELEFONE: </span>
                  <span
                    style={{
                      background: AMARELO,
                      fontSize: '17pt',
                      fontWeight: 800,
                      padding: '0.5mm 3mm',
                      display: 'inline-block',
                    }}
                  >
                    {telefones.length ? telefones.join('   ·   ') : '—'}
                  </span>
                </div>

                {/* ENDEREÇO — grifado amarelo, o mais importante da entrega */}
                <div style={{ marginTop: '2.5mm' }}>
                  <div style={{ fontSize: '11pt', fontWeight: 700 }}>ENDEREÇO DE ENTREGA:</div>
                  <div
                    style={{
                      background: AMARELO,
                      fontSize: '15.5pt',
                      fontWeight: 700,
                      lineHeight: 1.35,
                      padding: '1.5mm 3mm',
                      marginTop: '1mm',
                    }}
                  >
                    {fmtEndereco(endereco)}
                  </div>
                  {/* REFERÊNCIA pedida no Ganho (Rodrigo, 15/09/2026: "endereço completo
                      da entrega (com referência)") — é o que acha a obra sem placa. */}
                  {endereco?.referencia && (
                    <div style={{ fontSize: '13pt', fontWeight: 700, marginTop: '1mm' }}>REFERÊNCIA: {endereco.referencia}</div>
                  )}
                </div>

                {/* Itens — o que vai neste pedido (SEM valores) */}
                <div style={{ marginTop: '3mm' }}>
                  <div style={{ fontSize: '11pt', fontWeight: 700 }}>ITENS DA CARGA:</div>
                  <div style={{ marginTop: '1mm' }}>
                    {itens.length === 0 ? (
                      <div style={{ fontSize: '12pt' }}>—</div>
                    ) : (
                      itens.map((it) => {
                        const telhas = telhasPorItem.get(it.id) ?? 0
                        const nome = (produtoPorId.get(it.produto_id) ?? 'PRODUTO').toUpperCase()
                        // PEÇA: "500 PEÇAS", sem m² — parafuso e cumieira não têm área.
                        if (it.unidade === 'UN') {
                          const pecas = Number(it.quantidade_un ?? 0)
                          return (
                            <div key={it.id} style={{ marginBottom: '1.5mm' }}>
                              <div style={{ fontSize: '13.5pt', fontWeight: 700, lineHeight: 1.4 }}>
                                • {nome} — {pecas} PEÇA{pecas === 1 ? '' : 'S'}
                              </div>
                            </div>
                          )
                        }
                        return (
                          <div key={it.id} style={{ marginBottom: '1.5mm' }}>
                            <div style={{ fontSize: '13.5pt', fontWeight: 700, lineHeight: 1.4 }}>
                              • {nome}
                              {telhas > 0 ? ` — ${telhas} TELHA${telhas === 1 ? '' : 'S'}` : ''}
                              <span style={{ fontWeight: 400, color: '#555' }}>
                                {'  '}({fmtNum(Number(it.area_m2), 2)} m²)
                              </span>
                            </div>
                            {(medidasPorItem.get(it.id) ?? []).map((m, k) => (
                              <div key={k} style={{ fontSize: '12pt', fontWeight: 700, color: '#333', marginLeft: '5mm', lineHeight: 1.4 }}>
                                — Qtd: {String(m.quantidade).padStart(2, '0')} x Tam: {mmDoComprimento(m.comprimento_m)}{m.pingadeira ? ' · COM PINGADEIRA' : ''}
                              </div>
                            ))}
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>
              </section>
            )
          })
        )}

        {/* Rodapé — total de pedidos. Sem assinatura fiscal, sem valores. */}
        <div style={{ borderTop: '2px solid #000', marginTop: '7mm', paddingTop: '3mm', fontSize: '13pt', fontWeight: 700 }}>
          TOTAL DA CARGA: {pedidos.length} pedido{pedidos.length === 1 ? '' : 's'} para entrega.
        </div>
      </div>
    </>
  )
}
