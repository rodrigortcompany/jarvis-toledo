// Detalhe do negócio (CRM Fase 2) — cabeçalho, dados do lead/cliente, o bloco
// da venda (link p/ pedido OU o DUPLO CHECK "confirmar venda e gerar pedido") e a
// timeline de atividades/tarefas. Server Component: leitura via db(); as ações
// (mover etapa, registrar atividade, alternar tarefa) vivem no painel client.

import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { db, fmtData, fmtNum } from '@/lib/data'
import { Badge, Card, PageHeader } from '@/components/ui'
import {
  guardCRM,
  badgeEtapa,
  escopoVendedor,
  TEMP_ESTILO,
  catalogoProdutosCRM,
  matrizPrecoCRM,
  coresBobinaCRM,
  coresEletrostaticasCRM,
  produtosDoNegocio,
} from '@/app/painel/crm/shared'
import {
  nomeNegocio,
  rotuloEtapa,
  rotuloMotivo,
  temperatura,
  diasParado,
  textoDiasParado,
  TIPOS_FUNIL,
  type EtapaFunil,
} from '@/domain/crm'
import { hojeSP } from '@/domain/kanban'
import { rotuloDocumento } from '@/domain/numeracao'
import { somaPagamentos, saldoAReceber, percentualPago } from '@/domain/pagamento'
import { PainelNegocio, type AtividadeView } from './painel-negocio'
import { carregarCatalogo, maquinasAtivas } from '@/lib/precificacao-insumos'
import { CondicoesOrcamento } from './condicoes-orcamento'
import { CondicaoCartaoOrcamento } from './condicao-cartao-orcamento'
import { EntradaProposta } from './entrada-proposta'
import { entradaDaProposta } from '@/domain/taxa-cartao'
import { somarCustoCongelado, somarPrecoCheio } from '@/domain/margem-do-cartao'
import { tabelaDe } from '@/domain/tabela-preco'
import { BlocoLigacoes, BotaoLigar } from './bloco-ligacoes'
import { ligacoesDoNegocio, ramalDoUsuario } from '@/app/painel/crm/ligacoes-dados'
import { CONDICOES_FALLBACK, type CondicoesDaVenda, type CondicoesPadrao } from '@/domain/condicoes-orcamento'

interface ClienteEmbed {
  nome: string | null
  telefones: string[] | null
  cpf_cnpj: string | null
}
interface NegocioDetalhe {
  /** Fechamento da venda (migrations 051/052) — o acordo que a vendedora registra ao marcar Ganho. */
  fechamento_forma_pagamento: string | null
  entrada_valor: number | string | null
  orc_entrada_pct: number | string | null
  /** Parcelamento gravado na condição do orçamento. `null` = não é no cartão. */
  cartao_parcelas: number | null
  /** Qual das três tabelas precifica (migration 068). Nulo cai no `com_nf`. */
  tabela_preco: string | null
  fechado_em: string | null
  id: string
  cliente_id: string | null
  contato_nome: string | null
  contato_telefone: string | null
  vendedor_id: string | null
  etapa: EtapaFunil
  tipo_funil: 'NOVO' | 'RECORRENCIA'
  origem: string | null
  cidade: string | null
  valor_estimado: number | string | null
  previsao_fechamento: string | null
  /** COM PAPEL (true) × SEM PAPEL (false) — qual tabela da planilha precifica. */
  com_nf: boolean | null
  motivo_perda: string | null
  motivo_perda_obs: string | null
  pedido_id: string | null
  criado_em: string
  atualizado_em: string
  ganho_em: string | null
  perdido_em: string | null
  cliente: ClienteEmbed | null
  vendedor: { nome: string | null } | null
}
interface AtividadeRaw {
  id: string
  tipo: string
  texto: string | null
  data_tarefa: string | null
  concluida: boolean
  concluida_em: string | null
  usuario_id: string | null
  ts: string
  autor: { nome: string | null } | null
}

function Dado({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-gray-400">{rotulo}</dt>
      <dd className="font-medium text-gray-800">{children}</dd>
    </div>
  )
}

export default async function NegocioDetalhePage({ params }: { params: Promise<{ id: string }> }) {
  const { perfil } = await guardCRM()
  const { id } = await params

  // Condições padrão da empresa — a vendedora ajusta por venda (05/08/2026).
  const { data: cfgOrc } = await db()
    .from('toledo_config_orcamento')
    .select('forma_pagamento, prazo_entrega, frete, dias_validade, observacao_padrao')
    .eq('id', 1)
    .maybeSingle()

  const { data: negRaw } = await db()
    .from('toledo_negocios')
    .select(
      `id, cliente_id, contato_nome, contato_telefone, vendedor_id, etapa, tipo_funil, origem, cidade, com_nf,
       orc_obs, orc_forma_pagamento, orc_prazo_entrega, orc_frete,
       valor_estimado, previsao_fechamento, motivo_perda, motivo_perda_obs, pedido_id, criado_em, atualizado_em, ganho_em, perdido_em,
       fechamento_forma_pagamento, entrada_valor, orc_entrada_pct, fechado_em, cartao_parcelas, tabela_preco,
       cliente:cliente_id(nome, telefones, cpf_cnpj),
       vendedor:vendedor_id(nome)`,
    )
    .eq('id', id)
    .maybeSingle()
  if (!negRaw) notFound()
  const neg = negRaw as unknown as NegocioDetalhe

  // Escopo: vendedora só abre a própria carteira (gestão vê tudo).
  const escopo = escopoVendedor(perfil)
  if (escopo && neg.vendedor_id !== escopo) notFound()

  // ⚠️ UMA TELA SÓ (Rodrigo, 04/08/2026: "deve ser a MESMA TELA!").
  //
  // Negócio COM documento abre no documento, que agora traz o painel do funil
  // inteiro — etapas, produtos, histórico e tarefas — além de itens, valores,
  // pagamento e liberação. Lead ainda SEM orçamento continua aqui: é onde o
  // primeiro é montado, e mandar para um documento inexistente daria 404.
  if (neg.pedido_id) redirect(`/painel/orcamentos/${neg.pedido_id}`)

  // Produtos anexados + catálogo (com preço vigente) alimentam o Card de produtos
  // do painel client, que compõe o valor estimado do negócio.
  const [{ data: ativData }, pedido, produtos, catalogo, matriz, eletrostaticas, coresBobina, catalogoInsumos, maquinasDoCatalogo] = await Promise.all([
    db()
      .from('toledo_atividades_crm')
      .select('id, tipo, texto, data_tarefa, concluida, concluida_em, usuario_id, ts, autor:usuario_id(nome)')
      .eq('negocio_id', id)
      .order('ts', { ascending: false }),
    neg.pedido_id
      ? db()
          .from('toledo_pedidos')
          .select(
            'id, numero, criado_em, liberado_em, valor_produtos, valor_frete, valor_total, status_pagamento, desconto_aprovacao',
          )
          .eq('id', neg.pedido_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    produtosDoNegocio(id),
    catalogoProdutosCRM(),
    matrizPrecoCRM(),
    coresEletrostaticasCRM(),
    coresBobinaCRM(),
    // Insumos + margens: com a chave em INSUMOS o preço passa a nascer daqui.
    carregarCatalogo(),
    // Perfis ativos — desde 08/08 é o cadastro que define o que dá para vender,
    // não mais as 371 linhas da matriz.
    maquinasAtivas(),
  ])

  const atividades: AtividadeView[] = ((ativData ?? []) as unknown as AtividadeRaw[]).map((a) => ({
    id: a.id,
    tipo: a.tipo,
    texto: a.texto,
    dataTarefa: a.data_tarefa,
    concluida: a.concluida,
    concluidaEm: a.concluida_em,
    autor: a.autor?.nome ?? null,
    ts: a.ts,
  }))
  const pedidoRow = pedido.data as {
    id: string
    numero: number
    criado_em: string
    liberado_em: string | null
    valor_produtos: number | string | null
    valor_frete: number | string | null
    valor_total: number | string | null
    status_pagamento: string
    desconto_aprovacao: string | null
  } | null

  // ORÇAMENTO NA MESMA TELA (Rodrigo, 04/08/2026: "as telas ORÇAMENTOS e do
  // FUNIL CRM eram pra ser a MESMA tela"). O card abaixo traz para cá o que só
  // existia em /painel/orcamentos/<id>: número do documento, valores e situação
  // do dinheiro. Assim quem abre o lead vê a venda inteira sem trocar de tela.
  const { data: pagsDoc } = pedidoRow
    ? await db().from('toledo_pedido_pagamentos').select('valor').eq('pedido_id', pedidoRow.id)
    : { data: null }
  const totalDoc = Number(pedidoRow?.valor_total ?? 0)
  const pagoDoc = somaPagamentos((pagsDoc ?? []).map((x) => ({ valor: Number(x.valor) })))
  const saldoDoc = saldoAReceber(pagoDoc, totalDoc)
  const pctDoc = percentualPago(pagoDoc, totalDoc)
  const pedidoNumero = pedidoRow?.numero ?? null
  // Ganhar no funil gera um ORÇAMENTO; ele só vira pedido na liberação. O card
  // dizia "virou pedido" e o botão "Ver Pedido", mas o destino abria "Orçamento
  // Nº X" — o aviso verde contradizia o título logo abaixo dele.
  const rotuloDoc = pedidoRow?.liberado_em ? 'Pedido' : 'Orçamento'

  // Ligações do lead + o ramal de quem está olhando (API4COM).
  const [ligacoes, ramal] = await Promise.all([ligacoesDoNegocio(neg.id), ramalDoUsuario(perfil.user_id)])

  const hoje = hojeSP()
  const nome = nomeNegocio({ cliente: neg.cliente?.nome ?? null, contatoNome: neg.contato_nome })
  const badge = badgeEtapa(neg.etapa)
  const tipoFunil = TIPOS_FUNIL.find((t) => t.valor === neg.tipo_funil)?.rotulo ?? neg.tipo_funil
  const telefone = neg.cliente?.telefones?.[0] ?? neg.contato_telefone ?? '—'
  const valor = neg.valor_estimado != null ? `R$ ${fmtNum(Number(neg.valor_estimado))}` : '—'
  const temp = temperatura(neg.atualizado_em, hoje, neg.etapa)
  const parado = diasParado(neg.atualizado_em, hoje)
  const temPedido = Boolean(neg.pedido_id)
  // 🔴 ORÇAMENTO NÃO TRAVA O FUNIL — só a liberação do financeiro trava. O
  // `temPedido` fica para o que é sobre EXISTIR documento (mostrar o número,
  // abrir o impresso); quem decide o que pode mover é `pedidoLiberado`.
  // Confundir os dois congelou cinco negócios em "Novo lead" (11/08/2026).
  const pedidoLiberado = Boolean(pedidoRow?.liberado_em)
  // O acordo do fechamento tem que aparecer para quem abre a venda: a vendedora
  // digita forma de pagamento e entrada ao marcar Ganho, e sem isto na tela o
  // dado ficaria só no banco — quem aprova não veria o que está aprovando.
  const fechamento =
    neg.fechado_em != null
      ? {
          forma: String(neg.fechamento_forma_pagamento ?? '—'),
          entrada: neg.entrada_valor != null ? Number(neg.entrada_valor) : 0,
        }
      : null
  const perdido = neg.etapa === 'PERDIDO'
  const vendido = neg.etapa === 'VENDIDO'

  return (
    <>
      <PageHeader
        titulo={nome}
        sub={neg.cliente ? 'Cliente da carteira' : 'Lead avulso'}
        acoes={
          // Os dois impressos ficam à mão no topo (Rodrigo, 04/08/2026: "poderia
          // ter um botão fácil de IMPRIMIR ORÇAMENTO / IMPRIMIR PDF PRODUÇÃO").
          // O de produção só aparece quando existe pedido — antes disso não há o
          // que produzir, e um botão que abre 404 é pior que botão nenhum.
          <>
            {/* LIGAR primeiro: no lead, telefonar é a ação mais frequente —
                imprimir vem depois de ter o que imprimir (Rodrigo, 07/08/2026). */}
            <BotaoLigar
              negocioId={neg.id}
              clienteId={neg.cliente_id}
              telefone={neg.cliente?.telefones?.[0] ?? neg.contato_telefone ?? null}
              ramal={ramal}
                contato={nome}
              destaque
            />
            <Link
              href={`/orcamento/${neg.id}`}
              target="_blank"
              className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              🖨 Imprimir orçamento
            </Link>
            {temPedido && (
              <Link
                href={`/pdf-producao/${neg.pedido_id}`}
                target="_blank"
                className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                🖨 PDF de produção
              </Link>
            )}
            <Link
              href="/painel/crm"
              className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              ← Voltar ao funil
            </Link>
          </>
        }
      />

      {/* Faixa de estado */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Badge v={badge.v}>{rotuloEtapa(neg.etapa)}</Badge>
        <Badge v={neg.tipo_funil === 'RECORRENCIA' ? 'roxo' : 'cinza'}>{tipoFunil}</Badge>
        {temp && temp !== 'NOVO' && (
          <span className={`text-xs font-bold ${TEMP_ESTILO[temp].classe}`}>
            {TEMP_ESTILO[temp].rotulo} · parado {textoDiasParado(parado)}
          </span>
        )}
      </div>

      {/* Dados do negócio */}
      <Card className="mb-6 p-4">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">Dados</h2>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm md:grid-cols-3">
          <Dado rotulo="Contato">{neg.cliente?.nome ?? neg.contato_nome ?? '—'}</Dado>
          <Dado rotulo="Telefone">
            {/* Botão colado no número — o histórico das chamadas fica no bloco
                de Ligações (Rodrigo, 06/08/2026). */}
            <span className="flex items-center">
              {telefone}
              <BotaoLigar
                negocioId={neg.id}
                clienteId={neg.cliente_id}
                telefone={neg.cliente?.telefones?.[0] ?? neg.contato_telefone ?? null}
                ramal={ramal}
                contato={nome}
                compacto
              />
            </span>
          </Dado>
          <Dado rotulo="CPF / CNPJ">{neg.cliente?.cpf_cnpj ?? '—'}</Dado>
          <Dado rotulo="Vendedor">{neg.vendedor?.nome ?? '—'}</Dado>
          <Dado rotulo="Origem">{neg.origem ?? '—'}</Dado>
          <Dado rotulo="Cidade">{neg.cidade ?? '—'}</Dado>
          <Dado rotulo="Valor estimado">{valor}</Dado>
          <Dado rotulo="Criado em">{fmtData(neg.criado_em, true)}</Dado>
          <Dado rotulo="Última atividade">{fmtData(neg.atualizado_em, true)}</Dado>
        </dl>
      </Card>

      {/* Motivo da perda */}
      {perdido && (
        <Card className="mb-6 border-red-200 bg-red-50/60 p-4">
          <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-red-700">Negócio perdido</h2>
          <p className="text-sm text-red-800">
            Motivo: <b>{rotuloMotivo(neg.motivo_perda)}</b>
            {neg.motivo_perda_obs ? ` — ${neg.motivo_perda_obs}` : ''}
          </p>
          {neg.perdido_em && <p className="mt-1 text-xs text-red-600">Registrado em {fmtData(neg.perdido_em, true)}</p>}
        </Card>
      )}

      {/* Bloco da venda: DUPLO CHECK (gerar pedido) ou link p/ o pedido gerado */}
      {vendido && (
        <Card className="mb-6 border-verde/40 bg-verde-claro/40 p-5">
          {temPedido ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold uppercase tracking-wide text-verde-escuro">Venda confirmada</h2>
                <p className="mt-1 text-sm text-gray-600">
                  {neg.ganho_em ? `Ganho em ${fmtData(neg.ganho_em, true)}. ` : ''}
                  {rotuloDoc === 'Pedido'
                    ? 'Este negócio virou pedido.'
                    : 'Este negócio virou orçamento — vira pedido quando o financeiro liberar para o PCP.'}
                </p>
                {/* O acordo do fechamento na tela: quem aprova precisa ver o que
                    está aprovando, e a entrada que a vendedora digitou não pode
                    ficar só no banco. */}
                {fechamento && (
                  <p className="mt-1.5 text-sm font-medium text-verde-escuro">
                    {fechamento.forma}
                    {fechamento.entrada > 0
                      ? ` · entrada de R$ ${fmtNum(fechamento.entrada)}`
                      : ' · sem entrada'}
                  </p>
                )}
              </div>
              <Link
                href={`/painel/pedidos/${neg.pedido_id}`}
                className="inline-flex items-center rounded-lg bg-verde px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-verde-escuro"
              >
                Ver {pedidoRow ? rotuloDocumento(pedidoRow) : rotuloDoc} →
              </Link>
            </div>
          ) : (
            <div className="text-center">
              <h2 className="text-base font-bold text-verde-escuro">Venda marcada — falta gerar o pedido</h2>
              <p className="mx-auto mt-1 max-w-xl text-sm text-gray-600">
                Confirme a venda para gerar o pedido com a calculadora de área e mandar para a fila do PCP. É o duplo
                check: nada entra em produção sem passar por aqui.
              </p>
              <Link
                href={`/painel/orcamentos/novo?negocio=${neg.id}`}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-verde px-6 py-3.5 text-base font-bold text-white shadow-sm transition hover:bg-verde-escuro"
              >
                Confirmar venda e gerar pedido →
              </Link>
            </div>
          )}
        </Card>
      )}

      {/* ── O ORÇAMENTO, AQUI DENTRO ──────────────────────────────────────
          "As telas ORÇAMENTOS e do FUNIL CRM eram pra ser a MESMA tela"
          (Rodrigo, 04/08/2026). Em vez de mandar a pessoa para outra rota, o
          documento aparece no lead: número, valores e situação do dinheiro. */}
      {pedidoRow && (
        <Card className="mb-6 p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
                {pedidoRow.liberado_em ? 'Pedido' : 'Orçamento'}
              </h2>
              <p className="text-lg font-bold text-grafite">{rotuloDocumento(pedidoRow)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {pedidoRow.desconto_aprovacao === 'PENDENTE' && (
                <Badge v="amarelo">Desconto aguardando aprovação</Badge>
              )}
              <Badge v={pedidoRow.liberado_em ? 'verde' : 'amarelo'}>
                {pedidoRow.liberado_em ? 'Liberado para produção' : 'Aguardando liberação'}
              </Badge>
              <Link
                href={`/painel/orcamentos/${pedidoRow.id}`}
                className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                Abrir documento →
              </Link>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm md:grid-cols-4">
            <Dado rotulo="Produtos">R$ {fmtNum(Number(pedidoRow.valor_produtos ?? 0))}</Dado>
            <Dado rotulo="Frete">R$ {fmtNum(Number(pedidoRow.valor_frete ?? 0))}</Dado>
            <Dado rotulo="Total">
              <strong className="text-verde-escuro">R$ {fmtNum(totalDoc)}</strong>
            </Dado>
            <Dado rotulo="Saldo a receber">
              <strong className={saldoDoc > 0 ? 'text-red-700' : 'text-verde-escuro'}>R$ {fmtNum(saldoDoc)}</strong>
            </Dado>
          </dl>

          {/* Barra de pagamento — o mesmo número que o financeiro vê, na tela
              de quem vendeu. Antes, para saber se o cliente pagou, a vendedora
              tinha que sair do funil. */}
          <div className="mt-4">
            <div className="mb-1 flex items-baseline justify-between text-xs text-gray-500">
              <span>
                Pago R$ {fmtNum(pagoDoc)} · {fmtNum(pctDoc, 1)}%
              </span>
              <span>{pedidoRow.status_pagamento}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
              <div
                className={saldoDoc > 0 ? 'h-full bg-amber-400' : 'h-full bg-verde'}
                style={{ width: `${Math.min(100, Math.max(0, pctDoc))}%` }}
              />
            </div>
          </div>
        </Card>
      )}

      {/* Ações interativas: mover etapa, produtos, editar dados, atividade, timeline */}
      {/* LIGAÇÕES (API4COM) — o telefone é a ferramenta da vendedora; o bloco
          fica junto do orçamento, não escondido numa aba. */}
      <div className="mb-6">
        <BlocoLigacoes
          negocioId={neg.id}
          clienteId={neg.cliente_id}
          telefone={neg.cliente?.telefones?.[0] ?? neg.contato_telefone ?? null}
          ramal={ramal}
        />
      </div>

      {/* Condições e observações DESTE orçamento — fica antes do painel porque
          é parte do documento, não do histórico de atividades. */}
      <div className="mb-6 space-y-4">
        <CondicoesOrcamento
          negocioId={neg.id}
          padrao={(cfgOrc as CondicoesPadrao | null) ?? CONDICOES_FALLBACK}
          venda={neg as unknown as CondicoesDaVenda}
        />

        {/* A ENTRADA E AS OPÇÕES QUE SAEM EM TODO ORÇAMENTO (Rodrigo, 14/09/2026). */}
        <EntradaProposta
          negocioId={neg.id}
          total={neg.valor_estimado != null ? Number(neg.valor_estimado) : 0}
          tabela={tabelaDe(neg.com_nf, neg.tabela_preco)}
          entradaPctGravada={neg.orc_entrada_pct != null && Number.isFinite(Number(neg.orc_entrada_pct)) ? Number(neg.orc_entrada_pct) : null}
          temItens={produtos.length > 0}
          entradaDaCondicaoPct={
            neg.cartao_parcelas != null
              ? entradaDaProposta({
                  total: neg.valor_estimado != null ? Number(neg.valor_estimado) : 0,
                  entradaPctDaProposta: null,
                  cartaoParcelas: neg.cartao_parcelas,
                  entradaValor: neg.entrada_valor,
                })
              : null
          }
        />

        {/* 🔴 O CARTÃO É DECIDIDO AQUI, na negociação (Rodrigo, 31/08/2026) —
            e não só na hora de marcar Ganho. É durante a proposta que o cliente
            pergunta quanto fica em 5x. */}
        <CondicaoCartaoOrcamento
          negocioId={neg.id}
          total={neg.valor_estimado != null ? Number(neg.valor_estimado) : 0}
          tabela={tabelaDe(neg.com_nf, neg.tabela_preco)}
          inicial={{
            parcelas: neg.cartao_parcelas,
            entrada: neg.entrada_valor != null ? Number(neg.entrada_valor) : null,
          }}
          custoTotal={somarCustoCongelado(produtos)}
          totalCheio={somarPrecoCheio(produtos)}
          // Ligar o cartão sugere a entrada da proposta, não um número fixo.
          entradaPctPadrao={entradaDaProposta({
            total: 0,
            entradaPctDaProposta: neg.orc_entrada_pct,
            cartaoParcelas: null,
            entradaValor: null,
          })}
        />
      </div>

      <PainelNegocio
        negocio={{
          id: neg.id,
          etapa: neg.etapa,
          temPedido,
          pedidoLiberado,
          origem: neg.origem,
          cidade: neg.cidade,
          contatoNome: neg.contato_nome,
          contatoTelefone: neg.contato_telefone,
          clienteNome: neg.cliente?.nome ?? null,
          clienteTelefone: neg.cliente?.telefones?.[0] ?? null,
          valorEstimado: neg.valor_estimado != null ? Number(neg.valor_estimado) : null,
          previsaoFechamento: neg.previsao_fechamento,
          comNf: neg.com_nf !== false,
          // A condição já combinada no orçamento — o Ganho abre nela.
          tabelaPreco: neg.tabela_preco,
          cartaoParcelas: neg.cartao_parcelas,
          entradaCombinada: neg.entrada_valor != null ? Number(neg.entrada_valor) : null,
          entradaPctProposta: entradaDaProposta({ total: 0, entradaPctDaProposta: neg.orc_entrada_pct, cartaoParcelas: null, entradaValor: null }),
        }}
        produtos={produtos}
        catalogo={catalogo}
        motor={{
          origem: catalogoInsumos.origem,
          insumos: catalogoInsumos.insumos,
          maquinas: maquinasDoCatalogo,
          pinturas: catalogoInsumos.pinturas,
          margens: catalogoInsumos.margens,
        }}
        matriz={matriz}
        eletrostaticas={eletrostaticas}
        coresBobina={coresBobina}
        atividades={atividades}
        ligacoes={ligacoes}
        hoje={hoje}
      />
    </>
  )
}
