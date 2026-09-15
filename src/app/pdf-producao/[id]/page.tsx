// PDF de Pedido de Produção — print-view fiel ao original (PLANO §3.3, ADR-001).
// A rota renderiza o documento A4 em HTML pronto para imprimir (botão / Cmd+P);
// o arquivo PDF real (Puppeteer) fica para depois. Spec: docs/specs/spec-pdf-producao.md.
// Goldens de conteúdo: docs/specs/golden-pedidos.md (13315 · 13268 · 13338 · 13348).
//
// REGRA DE OURO (spec §3): este documento NUNCA mostra preço, frete, pagamento,
// CPF/CNPJ, dados fiscais, NCM/SKU nem número do pedido de venda do ERP.
// Nenhuma coluna de dinheiro é sequer selecionada nas queries abaixo.

import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { AcessoNegado, auditar, db, exigirPapel, fmtData, fmtNum } from '@/lib/data'
import { podeVerDocumento } from '@/domain/carteira'
import { agruparFolhasProducao, rotuloFolha } from '@/domain/folha-producao'
import { linhasEletrostatica } from '@/domain/precificacao'
import { rotuloDocumento, numeroComAno } from '@/domain/numeracao'
import { AVISO_DESENHO, exigeDesenho, rotuloRemonte } from '@/domain/remonte'
import { mmDoComprimento, mmDosCm } from '@/domain/milimetros'
import { BotaoImprimir } from './botao-imprimir'

// Cores do original (spec §2.3) — cada destaque existe porque a produção já errou aquilo (PLANO §0.3).
const LARANJA = '#C05A28' // tag PINTURA SUPERIOR/INFERIOR <COR>
const VERMELHO = '#C62828' // linha SEM PINGADEIRA
const VERDE = '#1E8E3E' // linha COM PINGADEIRA
const CINZA = '#8A8A8A' // Área total

interface PedidoRow {
  id: string
  numero: number
  cliente_id: string | null
  endereco_entrega_id: string | null
  cliente_retira: boolean
  vendedor_id: string | null
  criado_em: string
  vendido_em: string | null
  /** Liberação do financeiro — é o que separa ORÇAMENTO de PEDIDO. */
  liberado_em: string | null
  previsao_producao: string | null
  previsao_entrega: string | null
  data_maxima_entrega: string | null
  observacoes: string | null
}

interface ClienteRow {
  nome: string
  telefones: string[] | null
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

interface ItemRow {
  id: string
  produto_id: string
  cor_superior: string | null
  cor_inferior: string | null
  acabamento_forro: string | null
  isolante_tipo: string | null
  isolante_espessura_mm: number | null
  pintura_face: 'SUPERIOR' | 'INFERIOR' | 'ELETROSTATICA' | null
  pintura_cor: string | null
  eletrostatica_superior: string | null
  eletrostatica_inferior: string | null
  complementos: unknown
  observacoes: string | null
  area_m2: number
  /** 'UN' = peça (cumieira, parafuso — 15/09/2026): sem medida, com `quantidade_un`. */
  unidade: string | null
  quantidade_un: number | null
}

interface MedidaRow {
  item_id: string
  quantidade: number
  comprimento_m: number
  largura_especial_cm: number | null
  pingadeira: boolean
  pingadeira_tamanho_cm: number | null
  ordem: number
  remonte: boolean
  remonte_posicao: 'SUPERIOR' | 'INFERIOR' | null
  remonte_tamanho_cm: number | null
  remonte_pingadeira: boolean
}

/**
 * Colunas DATE chegam como 'YYYY-MM-DD'; `new Date()` ancora em UTC e o fuso
 * da fábrica (America/Sao_Paulo) voltaria um dia. Ancora ao meio-dia -03:00
 * antes do fmtData (CONVENTIONS #8 — nada de aritmética manual de data).
 */
function fmtDataSo(d: string | null | undefined): string {
  if (!d) return '—'
  return fmtData(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T12:00:00-03:00` : d)
}

/** Número sem casas quando inteiro (EPS 30 MM, DE 5 CM, 186 UN), senão pt-BR. */
function fmtInteiro(n: number, casas = 1): string {
  return Number.isInteger(n) ? String(n) : fmtNum(n, casas)
}

/** Quantidade de telhas com 2 dígitos, como no original: 06, 02 (spec §2.3.6). */
function fmtQtd2(n: number): string {
  return String(n).padStart(2, '0')
}

/**
 * ENDEREÇO em uma linha só (spec §2.2):
 * `<logradouro>, Nº <numero>. Bairro: <bairro>. <cep> - <cidade>, <UF>`
 */
function fmtEndereco(e: EnderecoRow | null): string {
  if (!e) return '—'
  const rua = [e.logradouro, e.numero ? `Nº ${e.numero}` : null, e.complemento || null].filter(Boolean).join(', ')
  const bairro = e.bairro ? `Bairro: ${e.bairro}` : null
  const cidadeUf = [e.cidade, e.uf].filter(Boolean).join(', ')
  const cepCidade = [e.cep, cidadeUf].filter(Boolean).join(' - ')
  const linha = [rua, bairro, cepCidade].filter(Boolean).join('. ')
  return linha || '—'
}

/** Complemento no formato `NOME — QTD UN` (golden 13338; formato final = Q4 da spec). */
function fmtComplemento(c: unknown): string | null {
  if (typeof c === 'string') return c.trim() ? c.trim().toUpperCase() : null
  if (c && typeof c === 'object') {
    const o = c as Record<string, unknown>
    const nomeBruto = typeof o.nome === 'string' ? o.nome : typeof o.descricao === 'string' ? o.descricao : ''
    if (!nomeBruto.trim()) return null
    const nome = nomeBruto.trim().toUpperCase()
    const qtd =
      typeof o.quantidade === 'number'
        ? o.quantidade
        : typeof o.quantidade === 'string' && o.quantidade.trim() !== ''
          ? Number(o.quantidade)
          : null
    if (qtd == null || Number.isNaN(qtd)) return nome
    const unidade = typeof o.unidade === 'string' && o.unidade.trim() ? o.unidade.trim().toUpperCase() : 'UN'
    return `${nome} — ${fmtInteiro(qtd, 2)} ${unidade}`
  }
  return null
}

/** Linha horizontal fina preta, largura total (separador de blocos do original). */
function Linha() {
  return <div style={{ borderTop: '1px solid #000', margin: '3.5mm 0' }} />
}

function TituloSecao({ children }: { children: string }) {
  return <div style={{ fontSize: '15pt', fontWeight: 700 }}>{children}</div>
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  // Título = nome do arquivo ao salvar como PDF no diálogo de impressão.
  try {
    // 🔴 Confere o DONO, não só o papel (auditoria de 17/08/2026): o corpo já
    // recusava documento de outra carteira, mas este bloco roda antes e
    // entregava o número no título da aba de quem não podia abrir a página.
    const { perfil } = await exigirPapel('pcp', 'producao', 'vendedor')
    const { id } = await params
    const { data } = await db().from('toledo_pedidos').select('numero, criado_em, liberado_em, vendedor_id').eq('id', id).maybeSingle()
    // O nome do arquivo salvo também segue a liberação — senão o "Pedido de
    // Produção 10007.pdf" na pasta de alguém vira ordem de fábrica sozinho.
    if (data?.numero && podeVerDocumento(perfil, data)) {
      return { title: data.liberado_em ? `Produção — ${rotuloDocumento(data)}` : rotuloDocumento(data) }
    }
  } catch {
    // sem acesso / id inválido — título genérico
  }
  return { title: 'Pedido de Produção' }
}

export default async function PdfProducaoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ from?: string }>
}) {
  const { id } = await params
  const { from } = await searchParams
  // Voltar contextual: quem veio do PCP volta pro Kanban (não pode ver a lista de
  // Pedidos — tela de Comercial, com valores). Demais voltam para Pedidos.
  const veioDoPcp = from === 'pcp'

  let usuario: Awaited<ReturnType<typeof exigirPapel>>
  try {
    usuario = await exigirPapel('pcp', 'producao', 'vendedor')
  } catch (e) {
    if (e instanceof AcessoNegado) redirect('/sem-acesso')
    throw e
  }

  // ── Pedido ─────────────────────────────────────────────────────────────
  const { data: pedidoData } = await db()
    .from('toledo_pedidos')
    .select(
      'id, numero, cliente_id, endereco_entrega_id, cliente_retira, vendedor_id, criado_em, vendido_em, liberado_em, previsao_producao, previsao_entrega, data_maxima_entrega, observacoes',
    )
    .eq('id', id)
    .maybeSingle()
  if (!pedidoData) notFound()
  const pedido = pedidoData as PedidoRow

  // CARTEIRA: a vendedora não imprime a folha da venda da colega (Rodrigo,
  // 04/08/2026). PCP e produção continuam vendo tudo — a folha é o trabalho
  // deles. notFound() em vez de "sem acesso": a negação confirmaria que existe.
  if (!podeVerDocumento(usuario.perfil, pedido)) notFound()

  // Voltar contextual: quem veio do PCP volta pro Kanban (não pode ver a lista de
  // Comercial, com valores). Os demais voltam para a aba onde o registro está —
  // orçamento e pedido agora são listas diferentes.
  const voltar = veioDoPcp
    ? { href: '/painel/pcp', label: '← Kanban PCP' }
    : pedido.liberado_em
      ? { href: '/painel/pedidos', label: '← Pedidos' }
      : { href: '/painel/orcamentos', label: '← Orçamentos' }

  // ── Cliente, vendedor e itens em paralelo ──────────────────────────────
  const [clienteQ, vendedorQ, itensQ] = await Promise.all([
    pedido.cliente_id
      ? db().from('toledo_clientes').select('nome, telefones').eq('id', pedido.cliente_id).maybeSingle()
      : Promise.resolve({ data: null }),
    pedido.vendedor_id
      ? db().from('toledo_profiles').select('nome').eq('user_id', pedido.vendedor_id).maybeSingle()
      : Promise.resolve({ data: null }),
    db()
      .from('toledo_itens_pedido')
      .select(
        'id, produto_id, cor_superior, cor_inferior, acabamento_forro, isolante_tipo, isolante_espessura_mm, pintura_face, pintura_cor, eletrostatica_superior, eletrostatica_inferior, complementos, observacoes, area_m2, unidade, quantidade_un',
      )
      .eq('pedido_id', pedido.id)
      .order('id'),
  ])
  const cliente = (clienteQ.data ?? null) as ClienteRow | null
  const vendedor = (vendedorQ.data ?? null) as { nome: string } | null
  const itens = (itensQ.data ?? []) as ItemRow[]

  // ── Endereço: SEMPRE o de ENTREGA quando existir (golden 13338) ────────
  let endereco: EnderecoRow | null = null
  if (pedido.endereco_entrega_id) {
    const { data } = await db()
      .from('toledo_enderecos')
      .select('logradouro, numero, complemento, bairro, cidade, uf, cep, referencia')
      .eq('id', pedido.endereco_entrega_id)
      .maybeSingle()
    endereco = (data ?? null) as EnderecoRow | null
  } else if (pedido.cliente_id) {
    const { data } = await db()
      .from('toledo_enderecos')
      .select('logradouro, numero, complemento, bairro, cidade, uf, cep, referencia')
      .eq('cliente_id', pedido.cliente_id)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle()
    endereco = (data ?? null) as EnderecoRow | null
  }

  // ── Medidas e produtos dos itens ───────────────────────────────────────
  const itemIds = itens.map((i) => i.id)
  const produtoIds = [...new Set(itens.map((i) => i.produto_id))]
  const [medidasQ, produtosQ] = await Promise.all([
    itemIds.length
      ? db()
          .from('toledo_medidas')
          .select(
            'item_id, quantidade, comprimento_m, largura_especial_cm, pingadeira, pingadeira_tamanho_cm, ordem, remonte, remonte_posicao, remonte_tamanho_cm, remonte_pingadeira',
          )
          .in('item_id', itemIds)
          .order('ordem', { ascending: true })
      : Promise.resolve({ data: [] }),
    produtoIds.length
      ? db().from('toledo_produtos').select('id, nome, material_revenda_id').in('id', produtoIds)
      : Promise.resolve({ data: [] }),
  ])
  const medidasPorItem = new Map<string, MedidaRow[]>()
  for (const m of (medidasQ.data ?? []) as MedidaRow[]) {
    const lista = medidasPorItem.get(m.item_id) ?? []
    lista.push(m)
    medidasPorItem.set(m.item_id, lista)
  }
  const produtoPorId = new Map<string, string>()
  const deRevenda = new Set<string>()
  for (const p of (produtosQ.data ?? []) as { id: string; nome: string; material_revenda_id: string | null }[]) {
    produtoPorId.set(p.id, p.nome)
    if (p.material_revenda_id) deRevenda.add(p.id)
  }
  // 🔴 PARAFUSO NÃO É PRODUZIDO (15/09/2026): não ganha folha — sai do estoque
  // pronto. Vai para COMPLEMENTOS, que é onde a fábrica sempre leu "parafuso etc."
  // do ERP antigo, para ser separado junto com o pedido.
  const itensDeRevenda = itens.filter((i) => deRevenda.has(i.produto_id))
  // Uma folha por GRUPO DE PRODUÇÃO — modelo + cor + EPS (mapa mental 4.1).
  // Medidas diferentes do mesmo modelo/cor continuam na MESMA folha (exceção do Kaique).
  const folhas = agruparFolhasProducao(itens.filter((i) => !deRevenda.has(i.produto_id)))
  // Uma medida com remonte já carimba a folha inteira: o operador precisa saber
  // que este pedido não sai só com os números ANTES de começar a cortar.
  const pedidoComRemonte = exigeDesenho((medidasQ.data ?? []) as MedidaRow[])

  // ── Blocos finais ──────────────────────────────────────────────────────
  const complementos = [
    ...itens.flatMap((i) => (Array.isArray(i.complementos) ? i.complementos : [])),
    ...itensDeRevenda.map((i) => ({ nome: produtoPorId.get(i.produto_id) ?? 'PEÇA', quantidade: i.quantidade_un, unidade: 'UN' })),
  ]
    .map(fmtComplemento)
    .filter((c): c is string => c != null)

  // Nossa versão omite campos vazios — nada de "CLIENTE RETIRA / /" (spec §2.5).
  const observacoes = [pedido.observacoes, ...itens.map((i) => i.observacoes)]
    .map((s) => (s ?? '').trim())
    .filter(Boolean)

  // ADR-001: o render do print-view É a geração da Fase 1 → registra auditoria (spec §4).
  await auditar({
    usuario_id: usuario.perfil.user_id,
    acao: 'gerar_pdf_producao',
    entidade: 'toledo_pedidos',
    entidade_id: pedido.id,
    depois: { numero: pedido.numero },
  })

  return (
    <>
      <style>{`
        @page { size: A4; margin: 0; }
        .pdfprod-folha {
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
        /* Cada grupo de produção é uma folha própria (mapa mental 4.1). */
        .pdfprod-folha + .pdfprod-folha { break-before: page; page-break-before: always; }
        @media print {
          body { background: #fff !important; }
          .pdfprod-toolbar { display: none !important; }
          .pdfprod-folha {
            margin: 0 !important;
            box-shadow: none !important;
            min-height: 0;
          }
        }
      `}</style>

      {/* Barra da tela — some na impressão */}
      <div className="pdfprod-toolbar sticky top-0 z-40 bg-gray-900 text-white px-4 lg:px-6 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0 text-sm">
          <Link href={voltar.href} className="text-gray-300 hover:text-white whitespace-nowrap transition">
            {voltar.label}
          </Link>
          <span className="font-semibold truncate">
            {pedido.liberado_em ? `PDF de Produção — ${rotuloDocumento(pedido)}` : rotuloDocumento(pedido)}
          </span>
        </div>
        <BotaoImprimir pedidoId={pedido.id} />
      </div>

      {/* ── Folhas A4: UMA POR GRUPO DE PRODUÇÃO (modelo + cor + EPS) ──
          Kaique: "cada um vai pra uma máquina"; e o risco de esquecer um item
          numa folha só é "dois fretes, dois tudo". Ver domain/folha-producao. */}
      {folhas.map((folha) => (
      <div key={folha.chave} className="pdfprod-folha">
        {/* Cabeçalho (spec §2.1) */}
        <header>
          {/* Linha 1: logo GRANDE à esquerda (tamanho natural, sem esmagar — a logo
              é larga 3,66:1) + caixa de previsão à direita. */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6mm' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/toledo-logo.png"
              alt="Toledo Metais"
              style={{ height: '15mm', width: 'auto', maxWidth: 'none', flexShrink: 0, display: 'block' }}
            />
            <div style={{ flexShrink: 0, border: '1px solid #000', minWidth: '52mm', padding: '2mm 4mm', textAlign: 'center' }}>
              {/* O PRAZO DO GANHO (Rodrigo, 15/09/2026: "esse prazo deve sair na folha de
                  Produção como Data Prevista"): a promessa gravada no Ganho; pedido antigo
                  sem ela cai na previsão que já existia. */}
              <div style={{ fontSize: '10pt', fontWeight: 700 }}>DATA PREVISTA:</div>
              <div style={{ fontSize: '16pt', fontWeight: 700 }} data-data-prevista>
                {fmtDataSo(pedido.data_maxima_entrega ?? pedido.previsao_entrega ?? pedido.previsao_producao)}
              </div>
            </div>
          </div>
          {/* Linha 2: título centralizado (linha própria — não disputa espaço com a logo). */}
          <div style={{ textAlign: 'center', marginTop: '4mm' }}>
            {/* Sem liberação do financeiro isto NÃO é ordem de produção. A folha
                dizia "PEDIDO DE PRODUÇÃO" em qualquer caso — bastava alguém
                imprimir um orçamento e levar pra fábrica pra furar o gate que
                o sistema inteiro existe pra segurar. */}
            <div style={{ fontSize: '25pt', fontWeight: 700, lineHeight: 1.1 }}>
              {pedido.liberado_em ? 'PEDIDO DE PRODUÇÃO' : 'ORÇAMENTO'}
            </div>
            {!pedido.liberado_em && (
              <div
                style={{
                  fontSize: '11pt',
                  fontWeight: 700,
                  color: '#b45309',
                  border: '1.5pt solid #b45309',
                  borderRadius: '2mm',
                  display: 'inline-block',
                  padding: '1mm 3mm',
                  marginTop: '1.5mm',
                }}
              >
                NÃO LIBERADO PARA PRODUÇÃO
              </div>
            )}
            <div style={{ fontSize: '20pt', fontWeight: 700 }}>
              {numeroComAno(pedido)}
              {/* "1/4": sem isto o operador não sabe quantas folhas o pedido tem
                  (Kaique: "se colocar só 'pedido' o cara não sabe quantos tem"). */}
              {rotuloFolha(folha.numero, folha.total) && (
                <span style={{ marginLeft: '3mm' }}>— FOLHA {rotuloFolha(folha.numero, folha.total)}</span>
              )}
            </div>
          </div>
        </header>

        {/* Faixa de desenho — nasce do REMONTE (Rodrigo, 31/07/2026: "avisar o
            PCP para ACOMPANHAR PELO DESENHO"). Fica logo abaixo do cabeçalho,
            antes de qualquer medida, porque é a informação que muda COMO a
            folha inteira deve ser lida. */}
        {pedidoComRemonte && (
          <div
            style={{
              marginTop: '2mm',
              background: LARANJA,
              color: '#fff',
              fontWeight: 800,
              fontSize: '14pt',
              textAlign: 'center',
              padding: '2mm 4mm',
              borderRadius: '1mm',
              letterSpacing: '0.5px',
            }}
          >
            ⚠ PEÇA COM REMONTE — {AVISO_DESENHO}
          </div>
        )}

        <Linha />

        {/* CLIENTE / ENTREGA (spec §2.2) — SEM preço, SEM CPF/CNPJ, NUNCA */}
        <section style={{ display: 'flex', alignItems: 'flex-start', gap: '6mm' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <TituloSecao>CLIENTE / ENTREGA</TituloSecao>
            <div style={{ fontSize: '11.5pt', lineHeight: 1.55, marginTop: '1.5mm' }}>
              <div>CLIENTE: {cliente?.nome ?? '—'}</div>
              {/* Spec §4 pede o fone do ENDEREÇO de entrega (golden 13338), mas a 001 não
                  tem coluna de telefone em toledo_enderecos → fallback telefones[0] do
                  cliente. Pendência registrada; resolver em migration futura. */}
              <div>TELEFONE: {cliente?.telefones?.[0] ?? '—'}</div>
              <div>ENDEREÇO: {fmtEndereco(endereco)}</div>
              {endereco?.referencia && <div>REFERÊNCIA: {endereco.referencia}</div>}
              <div>VENDEDOR: {vendedor?.nome ?? '—'}</div>
              <div>DATA: {fmtData(pedido.vendido_em ?? pedido.criado_em)}</div>
            </div>
          </div>
          {pedido.cliente_retira && (
            // Texto grande preto, sem fundo e sem borda (prints 060/064/066)
            <div style={{ fontSize: '16.5pt', fontWeight: 700, whiteSpace: 'nowrap', marginTop: '8mm' }}>
              CLIENTE RETIRA
            </div>
          )}
        </section>

        {/* Bloco de produto — repete por item (spec §2.3) */}
        {folha.itens.map((item) => {
          // ⚠️ A ELETROSTÁTICA ficava de fora e a folha saía SEM avisar que a
          // peça é pintada — a fábrica produzia cru. Agora cada FACE vira uma
          // tag própria: quem está na máquina lê rápido, e uma linha com duas
          // cores é exatamente onde se troca uma pela outra.
          const tagsEletro = linhasEletrostatica(item.eletrostatica_superior, item.eletrostatica_inferior, item.unidade === 'UN').map((l) =>
            l.toUpperCase(),
          )
          const tagPintura =
            tagsEletro.length === 0 && item.pintura_face && item.pintura_face !== 'ELETROSTATICA' && item.pintura_cor
              ? `PINTURA ${item.pintura_face} ${item.pintura_cor}`.toUpperCase()
              : null
          const caixaIsolante = item.isolante_tipo
            ? [
                item.isolante_tipo.toUpperCase(),
                item.isolante_espessura_mm != null ? `${fmtInteiro(Number(item.isolante_espessura_mm))} MM` : null,
              ]
                .filter(Boolean)
                .join(' ')
            : null
          const medidas = medidasPorItem.get(item.id) ?? []

          return (
            <section key={item.id}>
              <Linha />

              {/* Uma tarja POR FACE — bloco separado, como o Rodrigo pediu. */}
              {tagsEletro.map((tag) => (
                <div key={tag} style={{ marginBottom: '2mm' }}>
                  <span
                    style={{
                      background: LARANJA,
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: '13pt',
                      padding: '1mm 3.5mm',
                      display: 'inline-block',
                    }}
                  >
                    {tag}
                  </span>
                </div>
              ))}

              {tagPintura && (
                <div style={{ marginBottom: '2mm' }}>
                  <span
                    style={{
                      background: LARANJA,
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: '13pt',
                      padding: '1mm 3.5mm',
                      display: 'inline-block',
                    }}
                  >
                    {tagPintura}
                  </span>
                </div>
              )}

              <div style={{ fontSize: '27pt', fontWeight: 800, lineHeight: 1.1, letterSpacing: '0.01em' }}>
                {(produtoPorId.get(item.produto_id) ?? 'PRODUTO').toUpperCase()}
              </div>

              {(item.cor_superior || item.cor_inferior || item.acabamento_forro) && (
                <div style={{ marginTop: '2.5mm', display: 'flex', flexWrap: 'wrap', gap: '3mm' }}>
                  {item.cor_superior && (
                    <span style={{ border: '1px solid #000', fontWeight: 700, fontSize: '13pt', padding: '1.5mm 5mm', display: 'inline-block' }}>
                      COR SUP.: {item.cor_superior.toUpperCase()}
                    </span>
                  )}
                  {item.cor_inferior && (
                    <span style={{ border: '1px solid #000', fontWeight: 700, fontSize: '13pt', padding: '1.5mm 5mm', display: 'inline-block' }}>
                      COR INF.: {item.cor_inferior.toUpperCase()}
                    </span>
                  )}
                  {item.acabamento_forro && (
                    <span style={{ border: '1px solid #000', fontWeight: 700, fontSize: '13pt', padding: '1.5mm 5mm', display: 'inline-block' }}>
                      FORRO: {item.acabamento_forro.toUpperCase()}
                    </span>
                  )}
                </div>
              )}

              {caixaIsolante && (
                <div style={{ marginTop: '2.5mm' }}>
                  <span
                    style={{
                      border: '1px solid #000',
                      fontWeight: 700,
                      fontSize: '13pt',
                      padding: '1.5mm 6mm',
                      display: 'inline-block',
                    }}
                  >
                    {caixaIsolante}
                  </span>
                </div>
              )}

              <Linha />

              <TituloSecao>MEDIDAS PARA PRODUÇÃO</TituloSecao>
              <div style={{ marginTop: '2.5mm' }}>
                {/* PEÇA (cumieira): quantidade de peças, sem comprimento nem
                    pingadeira — não existe medida para cortar. */}
                {item.unidade === 'UN' && (
                  <div
                    style={{
                      color: VERMELHO,
                      fontWeight: 800,
                      fontSize: '15.5pt',
                      lineHeight: 1.5,
                      background: '#FFF3C4',
                      padding: '1mm 3mm',
                      marginBottom: '1.5mm',
                      borderLeft: `3mm solid ${VERMELHO}`,
                    }}
                  >
                    • {fmtQtd2(Number(item.quantidade_un ?? 0))} PEÇAS
                  </div>
                )}
                {medidas.map((m, i) => (
                  // A LINHA INTEIRA na cor da pingadeira (spec §2.3.6), GRIFADA (marca-texto)
                  // e em fonte maior — é o que o chão de fábrica lê primeiro.
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      color: m.pingadeira ? VERDE : VERMELHO,
                      fontWeight: 800,
                      fontSize: '15.5pt',
                      lineHeight: 1.5,
                      background: '#FFF3C4',
                      padding: '1mm 3mm',
                      marginBottom: '1.5mm',
                      borderLeft: `3mm solid ${m.pingadeira ? VERDE : VERMELHO}`,
                    }}
                  >
                    <span>
                      {/* EM MILÍMETROS (Rodrigo, 15/09/2026: "TODAS AS MEDIDAS DA PRODUÇÃO
                          DEVEM VIR EM MM" — "Qtd: 10 x Tam: 5.000 mm"). */}
                      • QTD: {fmtQtd2(m.quantidade)} X TAM: {mmDoComprimento(m.comprimento_m).toUpperCase()}
                    </span>
                    {m.largura_especial_cm != null && (
                      <span style={{ marginLeft: '12mm' }}>DE {mmDosCm(m.largura_especial_cm).toUpperCase()}</span>
                    )}
                    <span style={{ marginLeft: 'auto' }}>
                      {m.pingadeira
                        ? `COM PINGADEIRA${m.pingadeira_tamanho_cm != null ? ` ${mmDosCm(m.pingadeira_tamanho_cm).toUpperCase()}` : ''}`
                        : 'SEM PINGADEIRA'}
                    </span>
                  </div>
                ))}
                {/* REMONTE — peça de desenho. Vai em linha PRÓPRIA embaixo da
                    medida, não colada nela: quem opera a máquina lê a medida
                    primeiro e precisa enxergar na hora que aquela peça não sai
                    só com o número (Rodrigo, 31/07/2026). */}
                {medidas.map((m, i) =>
                  rotuloRemonte(m) ? (
                    <div
                      key={`r${i}`}
                      style={{
                        color: LARANJA,
                        fontWeight: 800,
                        fontSize: '13.5pt',
                        lineHeight: 1.4,
                        padding: '1mm 3mm',
                        marginBottom: '1.5mm',
                        borderLeft: `3mm solid ${LARANJA}`,
                        background: '#FFF7ED',
                      }}
                    >
                      ↳ QTD: {fmtQtd2(m.quantidade)} X TAM: {mmDoComprimento(m.comprimento_m).toUpperCase()} — {rotuloRemonte(m)} ·{' '}
                      {AVISO_DESENHO}
                    </div>
                  ) : null,
                )}
              </div>

              {/* Área persistida (src/domain/area.ts) — NÃO recalcular aqui (spec §4).
                  Peça não tem área: "Área total: 0,00" seria um número falso. */}
              {item.unidade !== 'UN' && (
                <div style={{ color: CINZA, fontWeight: 700, fontSize: '12pt', marginTop: '4mm' }}>
                  Área total: {fmtNum(Number(item.area_m2), 2)}
                </div>
              )}
            </section>
          )
        })}

        {/* COMPLEMENTOS (spec §2.4) */}
        <section style={{ marginTop: '7mm' }}>
          <TituloSecao>COMPLEMENTOS</TituloSecao>
          <div style={{ fontSize: '12pt', lineHeight: 1.55, marginTop: '1.5mm' }}>
            {complementos.length === 0 ? 'NENHUM' : complementos.map((c, i) => <div key={i}>{c}</div>)}
          </div>
        </section>

        {/* OBSERVAÇÕES (spec §2.5) — DESTAQUE MÁXIMO: fundo preto, letra branca,
            fonte grande. É o aviso que a produção não pode deixar passar. */}
        <section style={{ marginTop: '7mm' }}>
          <TituloSecao>OBSERVAÇÕES</TituloSecao>
          {observacoes.length === 0 ? (
            <div style={{ fontSize: '11pt', fontWeight: 700, color: CINZA, marginTop: '1.5mm' }}>NENHUMA</div>
          ) : (
            <div
              style={{
                marginTop: '2mm',
                background: '#000',
                color: '#fff',
                fontSize: '15.5pt',
                fontWeight: 800,
                textTransform: 'uppercase',
                lineHeight: 1.4,
                letterSpacing: '0.01em',
                padding: '3.5mm 4mm',
                whiteSpace: 'pre-wrap',
              }}
            >
              {observacoes.join('  ·  ')}
            </div>
          )}
        </section>

        {/* Fim da página — sem rodapé, sem assinatura, sem dados fiscais (spec §2.5/§3) */}
      </div>
      ))}
    </>
  )
}
