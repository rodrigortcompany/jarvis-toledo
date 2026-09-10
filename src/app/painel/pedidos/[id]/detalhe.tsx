// DETALHE DO DOCUMENTO (orçamento ou pedido) — itens, valores, gate de pagamento
// (PLANO 2.4) e envio para produção (PLANO 3.4, com override registrado).
// Leitura ampla; ações (pagamento/produção) via server actions que redirecionam
// com ?ok/?erro.
//
// Vive FORA do page.tsx porque é servido por DUAS rotas — /painel/pedidos/[id] e
// /painel/orcamentos/[id]. O Next não deixa um page.tsx exportar nada além do
// default e dos campos que ele conhece, então o componente compartilhado mora
// aqui e cada page.tsx é só o wrapper que diz de qual rota veio.

import { ConferenciaPreco, type LinhaConferencia } from '@/app/painel/pedidos/[id]/conferencia-preco'
import { composicaoDaTelha, chaveDaEspessuraNominal, tipoDoNomeDoProduto } from '@/domain/composicao-telha'
import { extratoDoPreco, margensDoTipo } from '@/domain/margem'
import { tabelaDe } from '@/domain/tabela-preco'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { db, fmtData, fmtNum } from '@/lib/data'
import { carregarCatalogo, maquinasAtivas } from '@/lib/precificacao-insumos'
import { MARGENS_DA_CALCULADORA } from '@/domain/margem'
import { Badge, Card, PageHeader, Tabela, Td, Th, Textarea } from '@/components/ui'
import { hrefDocumento, hrefVoltar, palavraDocumento, rotuloDocumento, tipoDocumento } from '@/domain/numeracao'
import { podeVerDocumento } from '@/domain/carteira'
import { AVISO_DESENHO, rotuloRemonte } from '@/domain/remonte'
import { BtnSubmit } from '@/components/btn-submit'
import {
  decidirDescontoPedido,
  definirPrecoItem,
  enviarParaProducao,
  marcarPagamento,
  registrarPagamento,
} from '@/app/painel/pedidos/actions'
import { bloqueiaLiberacao, podeAprovarDesconto, rotuloAprovacao } from '@/domain/aprovacao-desconto'
import { rotuloForma } from '@/domain/forma-pagamento'
import { corEtapa, rotuloEtapa } from '@/domain/crm'
import {
  catalogoProdutosCRM,
  coresBobinaCRM,
  coresEletrostaticasCRM,
  matrizPrecoCRM,
  produtosDoNegocio,
} from '@/app/painel/crm/shared'
import { PainelNegocio, type AtividadeView } from '@/app/painel/crm/[id]/painel-negocio'
import { hojeSP } from '@/domain/kanban'
import { fmtDataSo, guardLeituraPedidos, OP_BADGE, ORIGEM_BADGE, PAGAMENTO_BADGE } from '@/app/painel/pedidos/shared'
import { conferirEntrada, somaPagamentos, percentualPago, saldoAReceber, statusPagamento } from '@/domain/pagamento'
import PagamentoAcoes from '@/app/painel/pedidos/[id]/pagamento-acoes'
import RegistrarPagamento from '@/app/painel/pedidos/[id]/registrar-pagamento'
import NotaFiscal from '@/app/painel/pedidos/[id]/nota-fiscal'
import type { StatusNF } from '@/domain/nota-fiscal'
import { AvisoDeRota } from '@/components/aviso'
import { CondicoesOrcamento } from '@/app/painel/crm/[id]/condicoes-orcamento'
import { BlocoLigacoes, BotaoLigar } from '@/app/painel/crm/[id]/bloco-ligacoes'
import { ligacoesDoNegocio, ramalDoUsuario } from '@/app/painel/crm/ligacoes-dados'
import { CONDICOES_FALLBACK, type CondicoesDaVenda, type CondicoesPadrao } from '@/domain/condicoes-orcamento'

interface MedidaRow {
  quantidade: number
  comprimento_m: number | string
  largura_especial_cm: number | string | null
  pingadeira: boolean
  ordem: number
  remonte: boolean
  remonte_posicao: 'SUPERIOR' | 'INFERIOR' | null
  remonte_tamanho_cm: number | string | null
  remonte_pingadeira: boolean
}
interface ItemRow {
  id: string
  cor: string | null
  isolante_tipo: string | null
  isolante_espessura_mm: number | string | null
  pintura_face: string | null
  pintura_cor: string | null
  com_filme: boolean
  observacoes: string | null
  preco_m2: number | string | null
  area_m2: number | string
  /** Campos que permitem RECALCULAR a composição na conferência do admin. */
  maquina: string | null
  cor_superior: string | null
  cor_inferior: string | null
  eletrostatica_superior: string | null
  eletrostatica_inferior: string | null
  produto: { nome: string } | null
  medidas: MedidaRow[]
}

function descItem(i: ItemRow): string {
  const p: string[] = []
  if (i.cor) p.push(i.cor)
  if (i.isolante_tipo && i.isolante_espessura_mm != null) p.push(`${i.isolante_tipo} ${i.isolante_espessura_mm} MM`)
  if (i.pintura_face) p.push(i.pintura_face === 'ELETROSTATICA' ? 'PINTURA ELETROSTÁTICA' : `PINTURA ${i.pintura_face}${i.pintura_cor ? ` ${i.pintura_cor}` : ''}`)
  if (i.com_filme) p.push('COM FILME')
  return p.join(' · ')
}


/**
 * O DETALHE, servido nas DUAS rotas: /painel/pedidos/<id> e /painel/orcamentos/<id>.
 *
 * `rota` é onde a pessoa entrou; o que o documento É vem de `liberado_em`. Quando
 * discordam, a página redireciona para o endereço certo em vez de renderizar —
 * assim o menu lateral acende a aba certa (ele decide pelo pathname), o "Voltar"
 * cai na lista onde aquele documento existe, e link antigo de orçamento continua
 * funcionando depois que ele vira pedido.
 */
export async function DetalheDocumento({
  id,
  sp,
  rota,
}: {
  id: string
  sp: { ok?: string; erro?: string; de?: string }
  rota: 'PEDIDO' | 'ORCAMENTO'
}) {
  const { perfil } = await guardLeituraPedidos()

  const { data: pedido } = await db()
    .from('toledo_pedidos')
    .select(
      `id, numero, origem, status_pagamento, cliente_retira, prioridade, criado_em, vendido_em,
       previsao_entrega, previsao_producao, data_maxima_entrega, data_prevista_pcp, liberado_em,
       valor_produtos, valor_frete, valor_total, observacoes, vendedor_id,
       desconto_aprovacao, desconto_solicitado_pct, desconto_teto_pct, desconto_decisao_obs,
       desconto_solicitado_em, desconto_decidido_em, desconto_decidido_por,
       nf_numero, nf_serie, nf_chave, nf_emitida_em, nf_status,
       cliente:cliente_id(nome, telefones, cpf_cnpj),
       endereco:endereco_entrega_id(logradouro, numero, bairro, cidade, uf, cep),
       vendedor:vendedor_id(nome),
       liberado_por`,
    )
    .eq('id', id)
    .maybeSingle()
  if (!pedido) notFound()

  // CARTEIRA: a vendedora não abre a venda da colega nem digitando o id na URL.
  // notFound() e não "sem acesso" de propósito — a mensagem de acesso negado
  // confirmaria que o documento existe (Rodrigo, 04/08/2026).
  if (!podeVerDocumento(perfil, pedido)) notFound()

  // A rota tem que dizer a verdade sobre o documento.
  //
  // ⚠️ O ?ok=/?erro= VIAJA JUNTO. As server actions redirecionam sempre para
  // /painel/pedidos/<id>; se este redirect descartasse o querystring, toda ação
  // feita num orçamento (registrar pagamento, definir preço) terminaria numa
  // tela muda — o trabalho aconteceu e a pessoa não fica sabendo.
  // ⚠️ tipoDocumento devolve 'ORC' | 'PEDIDO'; a rota é 'ORCAMENTO' | 'PEDIDO'.
  // Comparar os dois direto fazia 'ORC' !== 'ORCAMENTO' dar SEMPRE verdadeiro:
  // a página se redirecionava para si mesma em loop e o navegador entregava
  // tela branca. Normaliza antes de comparar.
  const tipo = tipoDocumento(pedido.liberado_em) === 'PEDIDO' ? 'PEDIDO' : 'ORCAMENTO'
  if (tipo !== rota) {
    const q = new URLSearchParams()
    if (sp.ok) q.set('ok', sp.ok)
    if (sp.erro) q.set('erro', sp.erro)
    // ⚠️ A ORIGEM VIAJA JUNTO. Sem isto, abrir pelo funil um documento cuja
    // rota precisa ser corrigida perderia o `de=funil` no caminho — e o
    // "Voltar" cairia na lista de novo, que é exatamente o bug relatado.
    if (sp.de) q.set('de', sp.de)
    const destino = hrefDocumento({ id, liberado_em: pedido.liberado_em, numero: pedido.numero })
    redirect(q.size > 0 ? `${destino}?${q.toString()}` : destino)
  }

  // Nome de quem liberou. Query SEPARADA de propósito: `liberado_por` NÃO tem
  // foreign key para toledo_profiles (só vendedor_id tem), e sem FK o embed do
  // PostgREST não resolve — ele ERRA a query inteira e a página vira 404.
  let liberadorNome: string | null = null
  if (pedido.liberado_por) {
    const { data: quem } = await db().from('toledo_profiles').select('nome').eq('user_id', pedido.liberado_por).maybeSingle()
    liberadorNome = (quem?.nome as string | undefined) ?? null
  }
  // Mesmo motivo do liberador: `desconto_decidido_por` também não tem FK, então
  // o embed do PostgREST erraria a query inteira e a página viraria 404.
  let decisorNome: string | null = null
  if (pedido.desconto_decidido_por) {
    const { data: quem } = await db()
      .from('toledo_profiles')
      .select('nome')
      .eq('user_id', pedido.desconto_decidido_por)
      .maybeSingle()
    decisorNome = (quem?.nome as string | undefined) ?? null
  }

  // O FUNIL, AQUI DENTRO. Espelho do que a tela do negócio faz com o orçamento:
  // quem abre o documento vê em que etapa a venda está e volta ao card num
  // clique (Rodrigo, 04/08/2026: "eram pra ser a MESMA tela"). Query separada
  // porque `toledo_negocios.pedido_id` não tem FK — o embed do PostgREST
  // erraria a query inteira e a página viraria 404.
  // Condições padrão da empresa — a vendedora ajusta por venda (05/08/2026).
  const { data: cfgOrc } = await db()
    .from('toledo_config_orcamento')
    .select('forma_pagamento, prazo_entrega, frete, dias_validade, observacao_padrao')
    .eq('id', 1)
    .maybeSingle()

  const { data: negocioLigado } = await db()
    .from('toledo_negocios')
    .select(
      `id, etapa, origem, cidade, contato_nome, contato_telefone, valor_estimado, previsao_fechamento, com_nf,
       orc_obs, orc_forma_pagamento, orc_prazo_entrega, orc_frete,
       fechamento_forma_pagamento, entrada_valor,
       cartao_parcelas, cartao_taxa_pct, cartao_acrescimo, cartao_saldo_no_link, cartao_retencao, tabela_preco,
       cliente:cliente_id(nome, telefones)`,
    )
    .eq('pedido_id', id)
    .maybeSingle()
  const neg = negocioLigado as unknown as {
    id: string
    etapa: string
    origem: string | null
    cidade: string | null
    contato_nome: string | null
    contato_telefone: string | null
    valor_estimado: number | string | null
    previsao_fechamento: string | null
    com_nf: boolean | null
    /** O acordo do fechamento — o que a VENDEDORA combinou ao marcar Ganho. */
    fechamento_forma_pagamento: string | null
    entrada_valor: number | string | null
    /**
     * A condição do cartão, congelada no fechamento (migrations 064/065). Nula
     * em venda que não é no cartão e em venda anterior à migration — e nulo aqui
     * quer dizer "não se aplica", nunca "sem taxa".
     *
     * ⚠️ `cartao_acrescimo` (juro cobrado do cliente) e `cartao_retencao` (o
     * que a operadora leva) NÃO são o mesmo número — a retenção incide sobre o
     * valor já com juro, então é maior. Ver migration 066.
     */
    cartao_parcelas: number | null
    cartao_taxa_pct: number | string | null
    cartao_acrescimo: number | string | null
    cartao_saldo_no_link: number | string | null
    cartao_retencao: number | string | null
    /** Qual das três tabelas precifica (migration 068). Nulo cai no `com_nf`. */
    tabela_preco: string | null
    cliente: { nome: string | null; telefones: string[] | null } | null
  } | null


  // Ligações do negócio + ramal de quem está olhando (API4COM). Depois de
  // `neg` de propósito: sem o id do negócio não há histórico a buscar.
  const [ligacoes, ramal] = await Promise.all([ligacoesDoNegocio(neg?.id ?? null), ramalDoUsuario(perfil.user_id)])

  // ── O CRM INTEIRO, AQUI DENTRO ────────────────────────────────────────────
  // "Na tela do LEAD deve ser idêntica à tela do Orçamento, porém com histórico
  // de tarefas. Mas deve ser a MESMA TELA!" (Rodrigo, 04/08/2026).
  //
  // Em vez de recriar etapas/produtos/timeline aqui, reusa o MESMO componente
  // client que o funil usa (PainelNegocio). Duas cópias da mesma tela divergem
  // no primeiro ajuste que alguém fizer só de um lado.
  const [ativCrm, produtosCrm, catalogoCrm, matrizCrm, eletroCrm, coresCrm, insumosCrm, maquinasCrm] = neg
    ? await Promise.all([
        db()
          .from('toledo_atividades_crm')
          .select('id, tipo, texto, data_tarefa, concluida, concluida_em, usuario_id, ts, autor:usuario_id(nome)')
          .eq('negocio_id', neg.id)
          .order('ts', { ascending: false }),
        produtosDoNegocio(neg.id),
        catalogoProdutosCRM(),
        matrizPrecoCRM(),
        coresEletrostaticasCRM(),
        coresBobinaCRM(),
        // Mesma origem de preço do funil — as duas telas são a MESMA tela.
        carregarCatalogo(),
        maquinasAtivas(),
      ])
    : [null, [], [], [], [], [], null, []]

  const atividadesCrm: AtividadeView[] = (
    (ativCrm?.data ?? []) as unknown as {
      id: string
      tipo: string
      texto: string | null
      data_tarefa: string | null
      concluida: boolean
      concluida_em: string | null
      ts: string
      autor: { nome: string | null } | null
    }[]
  ).map((a) => ({
    id: a.id,
    tipo: a.tipo,
    texto: a.texto,
    dataTarefa: a.data_tarefa,
    concluida: a.concluida,
    concluidaEm: a.concluida_em,
    autor: a.autor?.nome ?? null,
    ts: a.ts,
  }))

  const [{ data: itensData }, { data: opsData }, { data: pagData }, { data: contasData }] = await Promise.all([
    db()
      .from('toledo_itens_pedido')
      .select(
        `id, cor, isolante_tipo, isolante_espessura_mm, pintura_face, pintura_cor, com_filme, observacoes,
         preco_m2, area_m2, maquina, cor_superior, cor_inferior, eletrostatica_superior, eletrostatica_inferior,
         produto:toledo_produtos(nome),
         medidas:toledo_medidas(quantidade, comprimento_m, largura_especial_cm, pingadeira, ordem,
                               remonte, remonte_posicao, remonte_tamanho_cm, remonte_pingadeira)`,
      )
      .eq('pedido_id', id),
    db().from('toledo_ordens_producao').select('id, status').eq('pedido_id', id),
    db()
      .from('toledo_pedido_pagamentos')
      .select('id, valor, tipo, data, observacoes, forma, created_at')
      .eq('pedido_id', id)
      .order('created_at'),
    // Contas ativas do financeiro — o "banco" do PIX no form de recebimento.
    db().from('toledo_fin_contas_bancarias').select('id, nome').eq('ativo', true).order('nome'),
  ])
  const itens = (itensData ?? []) as unknown as ItemRow[]
  const ops = (opsData ?? []) as { id: string; status: string }[]
  const pagamentos = (pagData ?? []) as {
    id: string
    valor: number | string
    tipo: string
    data: string | null
    observacoes: string | null
    forma: string | null
    created_at: string
  }[]
  const contas = (contasData ?? []) as { id: string; nome: string }[]
  const emProducao = ops.filter((o) => o.status !== 'CANCELADO').length > 0

  const cliente = pedido.cliente as unknown as { nome: string; telefones: string[]; cpf_cnpj: string | null } | null
  const endereco = pedido.endereco as unknown as { logradouro: string | null; numero: string | null; bairro: string | null; cidade: string | null; uf: string | null; cep: string | null } | null
  const vendedor = pedido.vendedor as unknown as { nome: string } | null

  // ── Conferência de preço (só admin) ──────────────────────────────────────
  //
  // 🔴 Pedido do Kaique na call de 18/08/2026, depois de doze minutos tentando
  // conferir um preço no olho e chegar à conclusão errada. Ele precisa ver de
  // ONDE o número saiu: insumo por insumo, a faixa e o multiplicador.
  //
  // Recalcula com o custo e a margem de AGORA — por isso o rodapé do painel
  // avisa que divergência pode ser cadastro que mudou depois da venda, não erro.
  const ehAdminMaster = perfil.papel === 'admin'
  let linhasConferencia: LinhaConferencia[] = []
  if (ehAdminMaster) {
    const cat = await carregarCatalogo()
    // A tabela do documento vem do negócio. 🔴 `tabela_preco` junto com o
    // boolean: só com `com_nf`, toda revenda voltaria como COM_NF e a
    // conferência acusaria divergência que não existe (ver `tabelaDe`).
    const tabela = tabelaDe(neg?.com_nf, neg?.tabela_preco)
    linhasConferencia = itens.map((i) => {
      const metros = i.medidas.reduce((a, m) => a + Number(m.quantidade) * Number(m.comprimento_m), 0)
      const tipo = tipoDoNomeDoProduto(i.produto?.nome)
      const base = {
        item: descItem(i),
        metros,
        precoPraticado: i.preco_m2 != null ? Number(i.preco_m2) : null,
      }
      if (!tipo || !i.maquina) {
        return { ...base, extrato: null, motivo: 'o item não guarda o tipo ou a máquina' }
      }
      const r = composicaoDaTelha(
        {
          tipo: tipo.id,
          maquina: i.maquina,
          espessura: chaveDaEspessuraNominal(i.isolante_espessura_mm != null ? Number(i.isolante_espessura_mm) : null),
          cor_unica: i.cor_inferior ?? i.cor_superior ?? i.cor,
          cor_interna: i.cor_inferior ?? i.cor,
          cor_externa: i.cor_superior ?? i.cor,
          pintura_superior: i.eletrostatica_superior,
          pintura_inferior: i.eletrostatica_inferior,
        },
        { insumos: cat.insumos, pinturas: cat.pinturas, adicionalLimpeza: cat.margens.adicional_limpeza },
      )
      if (!r.ok) return { ...base, extrato: null, motivo: `falta no cadastro: ${r.faltando.join(', ')}` }
      const m = margensDoTipo(cat.margens, cat.margensPorTipo, tipo.id)
      return { ...base, extrato: extratoDoPreco(r.custo, m, metros, tabela) }
    })
  }

  const totalM2 = itens.reduce((a, i) => a + Number(i.area_m2), 0)
  const totalTelhas = itens.reduce((a, i) => a + i.medidas.reduce((s, m) => s + Number(m.quantidade), 0), 0)
  const pag = PAGAMENTO_BADGE[pedido.status_pagamento] ?? { label: pedido.status_pagamento, v: 'cinza' as const }
  const ori = ORIGEM_BADGE[pedido.origem] ?? { label: pedido.origem, v: 'cinza' as const }
  const pago = pedido.status_pagamento === 'PAGO'
  const podeAgirPagamento = perfil.papel === 'admin' || perfil.papel === 'financeiro' || perfil.papel === 'pcp'
  const podeProduzir = perfil.papel === 'admin' || perfil.papel === 'pcp' || perfil.papel === 'financeiro'
  // Liberação é do financeiro (e do admin — Kaique/Jefferson). PCP NÃO libera:
  // seria o mesmo setor conferindo o próprio gate (mapa mental 1.2).
  const podeLiberarPedido = perfil.papel === 'admin' || perfil.papel === 'financeiro'

  const totalPed = Number(pedido.valor_total)
  const totalPago = somaPagamentos(pagamentos.map((p) => ({ valor: Number(p.valor) })))
  const pctPago = percentualPago(totalPago, totalPed)
  const saldo = saldoAReceber(totalPago, totalPed)
  // Status que o EXTRATO sustenta — comparado ao rótulo gravado logo abaixo.
  const statusDoExtrato = statusPagamento(totalPago, totalPed)

  // 🔴 O COMBINADO NA VENDA × O RECEBIDO NO CAIXA.
  //
  // Liberar manda cortar bobina — é irreversível. Até 13/08/2026 o financeiro
  // clicava "Liberar mesmo assim" sem ver o que a vendedora tinha vendido: a
  // entrada acordada (que a vendedora registra ao marcar Ganho) e a recebida
  // (que ele mesmo lança, com comprovante) eram dois números que não se falavam.
  //
  // ⚠️ NÃO TRAVA a liberação: às vezes o cliente é bom e o dinheiro cai amanhã,
  // e a decisão continua dele. Ele só não decide sem saber.
  const entrada = conferirEntrada({
    combinada: neg?.entrada_valor != null ? Number(neg.entrada_valor) : null,
    recebida: totalPago,
  })

  const enderecoTxt = endereco
    ? [endereco.logradouro, endereco.numero && `Nº ${endereco.numero}`, endereco.bairro && `Bairro: ${endereco.bairro}`, [endereco.cep, endereco.cidade].filter(Boolean).join(' - '), endereco.uf].filter(Boolean).join(', ')
    : null

  return (
    <>
      <PageHeader
        // Antes de liberar é ORÇAMENTO; depois vira PEDIDO. Mesmo registro,
        // mesmo número — só o nome muda, e o "Voltar" leva à aba certa.
        titulo={rotuloDocumento(pedido)}
        sub={cliente?.nome ?? undefined}
        acoes={
          <>
            {/* VOLTA PARA ONDE VEIO (Rodrigo, 05/08/2026). Quem abriu um card
                do funil espera cair no board de novo — com o filtro, o período
                e a rolagem que tinha. Sem o `?de=`, o botão só sabia chutar
                pela rota e despejava na lista. */}
            <Link href={hrefVoltar(pedido.liberado_em, sp.de)} className="inline-flex items-center rounded-lg px-3.5 py-2 text-sm font-semibold border border-gray-300 bg-white text-gray-700 hover:bg-gray-50">
              ← Voltar {sp.de === 'funil' ? 'ao funil' : ''}
            </Link>
            {/* LIGAR no topo, junto de Imprimir e PDF (Rodrigo, 07/08/2026:
                "poderia ter um botão de ligar além daí, no topo lá em cima").
                A vendedora abre o orçamento e liga — sem rolar até o rodapé. */}
            {neg && (
              <BotaoLigar
                negocioId={neg.id}
                clienteId={null}
                telefone={cliente?.telefones?.[0] ?? neg.contato_telefone ?? null}
                ramal={ramal}
                contato={cliente?.nome ?? neg?.contato_nome ?? null}
                destaque
              />
            )}
            {/* IMPRIMIR ORÇAMENTO — o documento do CLIENTE (com preço e o
                desenho do perfil). Só existia na tela do funil; quem abre o
                documento também precisa dele. Depende do negócio ligado porque
                o impresso é montado a partir dele. */}
            {neg && (
              <Link
                href={`/orcamento/${neg.id}`}
                target="_blank"
                className="inline-flex items-center rounded-lg px-3.5 py-2 text-sm font-semibold border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              >
                {/* A palavra segue o DOCUMENTO, não a rota (Rodrigo,
                    05/08/2026: "depois que virou PEDIDO, o botão deve mudar
                    para imprimir Pedido"). Chamar de orçamento o que a fábrica
                    já vai produzir confunde quem imprime e quem recebe. */}
                🖨 Imprimir {palavraDocumento(pedido.liberado_em).toLowerCase()}
              </Link>
            )}
            <Link href={`/pdf-producao/${pedido.id}`} className="inline-flex items-center rounded-lg px-3.5 py-2 text-sm font-semibold border border-gray-300 bg-white text-gray-700 hover:bg-gray-50">
              PDF de Produção
            </Link>
          </>
        }
      />

      <AvisoDeRota ok={sp.ok} erro={sp.erro} />

      <div className="flex flex-wrap items-center gap-2 mb-5">
        <Badge v={pag.v}>{pag.label}</Badge>
        <Badge v={ori.v}>{ori.label}</Badge>
        {pedido.cliente_retira && <Badge v="roxo">Cliente retira</Badge>}
        {pedido.prioridade && <Badge v="laranja">Prioridade</Badge>}
        {emProducao && ops.map((o) => {
          const b = OP_BADGE[o.status] ?? { label: o.status, v: 'cinza' as const }
          return <Badge key={o.id} v={b.v}>Produção: {b.label}</Badge>
        })}
      </div>

      {/* RÉGUA DO FUNIL — a mesma informação do card, dentro do documento. */}
      {neg && (
        <Card className="mb-5 flex flex-wrap items-center justify-between gap-3 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-gray-400">Etapa do funil</span>
            <Badge v={corEtapa(String(neg.etapa)) as 'verde'}>{rotuloEtapa(String(neg.etapa))}</Badge>
          </div>
          <Link
            href={`/painel/crm/${neg.id}`}
            className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            Abrir no funil →
          </Link>
        </Card>
      )}

      {/* RÓTULO × EXTRATO — o pedido tem DOIS jeitos de dizer "pago": o campo
          status_pagamento (que o financeiro marca à mão) e o ledger de
          recebimentos, que é a fonte da verdade do dinheiro. Quando os dois
          discordam, a tela mostrava "PAGO" ao lado de um saldo cheio e cada
          pessoa acreditava num. Achado conferindo os cálculos contra o banco:
          4 pedidos marcados PAGO sem um centavo lançado. Denunciar é melhor
          que escolher em silêncio qual dos dois exibir. */}
      {statusDoExtrato !== pedido.status_pagamento && (
        <Card className="p-3 mb-5 border-amber-300 bg-amber-50 text-sm text-amber-900">
          ⚠️ <strong>O rótulo e o extrato discordam.</strong> O pedido está marcado como{' '}
          <strong>{pag.label}</strong>, mas pelos recebimentos lançados ele é <strong>{statusDoExtrato}</strong>
          {saldo > 0 ? ` — ainda faltam R$ ${fmtNum(saldo)}` : ''}. Quem manda no financeiro é o extrato; corrija o
          rótulo ou lance o recebimento que falta.
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <Card className="p-4 lg:col-span-2">
          <h2 className="font-semibold mb-3 text-sm uppercase tracking-wide text-gray-500">Cliente / Entrega</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <div><dt className="text-gray-400">Cliente</dt><dd className="font-medium">{cliente?.nome ?? '—'}</dd></div>
            <div>
              <dt className="text-gray-400">Telefone</dt>
              {/* O botão de ligar mora AQUI, colado no número — é onde a mão
                  vai (Rodrigo, 06/08/2026). O histórico das chamadas fica no
                  bloco lá embaixo. */}
              <dd className="flex items-center">
                {cliente?.telefones?.[0] ?? neg?.contato_telefone ?? '—'}
                <BotaoLigar
                  negocioId={neg?.id ?? null}
                  clienteId={null}
                  telefone={cliente?.telefones?.[0] ?? neg?.contato_telefone ?? null}
                  ramal={ramal}
                contato={cliente?.nome ?? neg?.contato_nome ?? null}
                  compacto
                />
              </dd>
            </div>
            <div><dt className="text-gray-400">Vendedor</dt><dd>{vendedor?.nome ?? '—'}</dd></div>
            <div><dt className="text-gray-400">Previsão de entrega</dt><dd>{fmtDataSo(pedido.previsao_entrega)}</dd></div>
            <div className="col-span-2"><dt className="text-gray-400">Endereço</dt><dd>{pedido.cliente_retira ? 'Cliente retira na fábrica' : enderecoTxt ?? '—'}</dd></div>
            {pedido.observacoes && <div className="col-span-2"><dt className="text-gray-400">Observações</dt><dd>{pedido.observacoes}</dd></div>}
          </dl>
        </Card>
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">Valores</h2>
            {ehAdminMaster && <ConferenciaPreco linhas={linhasConferencia} />}
          </div>
          <dl className="text-sm space-y-1.5">
            <div className="flex justify-between"><dt className="text-gray-400">Produtos</dt><dd>R$ {fmtNum(Number(pedido.valor_produtos))}</dd></div>
            <div className="flex justify-between"><dt className="text-gray-400">Frete</dt><dd>R$ {fmtNum(Number(pedido.valor_frete))}</dd></div>
            <div className="flex justify-between border-t border-gray-100 pt-1.5 font-bold"><dt>Total</dt><dd>R$ {fmtNum(Number(pedido.valor_total))}</dd></div>
            <div className="flex justify-between pt-2"><dt className="text-gray-400">Área total</dt><dd className="font-semibold">{fmtNum(totalM2)} m²</dd></div>
            <div className="flex justify-between"><dt className="text-gray-400">Telhas</dt><dd>{fmtNum(totalTelhas, 0)}</dd></div>
          </dl>
        </Card>
      </div>

      <Card className="mb-6 overflow-hidden">
        <h2 className="font-semibold p-4 pb-0 text-sm uppercase tracking-wide text-gray-500">Itens</h2>
        <Tabela className="border-0 rounded-none mt-2">
          <thead>
            <tr><Th>Produto</Th><Th>Especificação</Th><Th>Medidas</Th><Th className="text-right">m²</Th><Th className="text-right">R$/m²</Th></tr>
          </thead>
          <tbody>
            {itens.map((i) => (
              <tr key={i.id} className="align-top">
                <Td className="font-medium">{i.produto?.nome ?? '—'}</Td>
                <Td className="text-gray-600">{descItem(i) || '—'}</Td>
                <Td>
                  <ul className="space-y-0.5">
                    {[...i.medidas].sort((a, b) => a.ordem - b.ordem).map((m, k) => (
                      <li key={k} className={m.pingadeira ? 'text-green-700' : 'text-red-700'}>
                        {String(m.quantidade).padStart(2, '0')} × {fmtNum(Number(m.comprimento_m))}
                        {m.largura_especial_cm != null ? ` (de ${m.largura_especial_cm} cm)` : ''} {m.pingadeira ? 'COM' : 'SEM'} PINGADEIRA
                        {/* Remonte é peça de desenho — some da linha se não houver. */}
                        {rotuloRemonte(m) && (
                          <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-bold text-amber-700">
                            {rotuloRemonte(m)} · {AVISO_DESENHO}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </Td>
                <Td className="text-right font-semibold">{fmtNum(Number(i.area_m2))}</Td>
                {/* Preço em branco = pedido preso: com valor 0 ele nunca fica
                    PAGO e não fecha no financeiro. Deixa completar aqui em vez
                    de obrigar a refazer o pedido. */}
                <Td className="text-right text-gray-500">
                  {i.preco_m2 != null && Number(i.preco_m2) > 0 ? (
                    fmtNum(Number(i.preco_m2))
                  ) : podeAgirPagamento ? (
                    <form action={definirPrecoItem} className="flex items-center justify-end gap-1">
                      <input type="hidden" name="pedido_id" value={pedido.id} />
                      <input type="hidden" name="item_id" value={i.id} />
                      <input
                        name="preco_metro"
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        placeholder="R$/m"
                        className="w-24 rounded-md border border-amber-400 bg-amber-50 px-2 py-1 text-right text-sm focus:border-verde focus:outline-none"
                      />
                      <BtnSubmit variante="primario" className="px-2 py-1 text-xs">
                        Definir
                      </BtnSubmit>
                    </form>
                  ) : (
                    <span className="font-semibold text-amber-700">sem preço</span>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      </Card>

      {/* AÇÕES: pagamento (gate) + produção */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-4">
          <h2 className="font-semibold mb-2">Pagamento</h2>

          {/* Resumo: total · pago (%) · saldo a receber */}
          <div className="mb-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
              <span className="text-gray-500">Total <b className="text-grafite">R$ {fmtNum(totalPed)}</b></span>
              <span className="text-gray-500">Pago <b className="text-verde-escuro">R$ {fmtNum(totalPago)}</b> · {fmtNum(pctPago, 0)}%</span>
              <span className="text-gray-500">Saldo <b className={saldo > 0 ? 'text-amber-700' : 'text-verde-escuro'}>R$ {fmtNum(saldo)}</b></span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-gray-200">
              <div className="h-full rounded-full bg-verde transition-all" style={{ width: `${pctPago}%` }} />
            </div>
          </div>

          {/* Pagamentos registrados */}
          {pagamentos.length > 0 && (
            <ul className="mb-3 divide-y divide-gray-100 text-sm">
              {pagamentos.map((p) => (
                <li key={p.id} className="flex items-center justify-between py-1.5">
                  <span className="text-gray-600">
                    {p.tipo === 'ENTRADA' ? 'Entrada' : 'Parcela'}
                    {/* Lançamento anterior à feature não tem forma — some da
                        linha em vez de virar "Não informada" repetido. */}
                    {rotuloForma(p.forma) ? ` · ${rotuloForma(p.forma)}` : ''}
                    {p.data ? ` · ${fmtDataSo(p.data)}` : ''}
                    {p.observacoes ? ` · ${p.observacoes}` : ''}
                  </span>
                  <span className="font-semibold text-gray-800">R$ {fmtNum(Number(p.valor))}</span>
                </li>
              ))}
            </ul>
          )}

          {podeAgirPagamento ? (
            <>
              <RegistrarPagamento pedidoId={pedido.id} saldo={saldo} action={registrarPagamento} contas={contas} />
              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-semibold text-gray-500 hover:text-gray-700">
                  Ajustar status manualmente
                </summary>
                <div className="mt-2">
                  <PagamentoAcoes
                    pedidoId={pedido.id}
                    numero={pedido.numero}
                    valorTotal={`R$ ${fmtNum(Number(pedido.valor_total))}`}
                    opcoes={(['PENDENTE', 'PARCIAL', 'PAGO'] as const).map((s) => ({
                      status: s,
                      label: PAGAMENTO_BADGE[s].label,
                      atual: pedido.status_pagamento === s,
                    }))}
                    action={marcarPagamento}
                  />
                </div>
              </details>
            </>
          ) : (
            <p className="text-sm text-gray-400">Somente financeiro/PCP registram pagamento.</p>
          )}
        </Card>

        {/* NOTA FISCAL — logo abaixo do pagamento, que é onde o financeiro já
            está quando a nota sai. Some quando a venda é SEM PAPEL. */}
        <NotaFiscal
          pedidoId={pedido.id}
          nome={rotuloDocumento(pedido)}
          nf={{
            numero: (pedido.nf_numero as string | null) ?? null,
            serie: (pedido.nf_serie as string | null) ?? null,
            chave: (pedido.nf_chave as string | null) ?? null,
            emitida_em: (pedido.nf_emitida_em as string | null) ?? null,
            status: ((pedido.nf_status as string | null) ?? 'SEM_NF') as StatusNF,
          }}
          podeEditar={perfil.papel === 'admin' || perfil.papel === 'financeiro'}
          comNf={neg?.com_nf !== false}
          liberado={Boolean(pedido.liberado_em)}
        />

        {/* APROVAÇÃO DE DESCONTO (Rodrigo, 31/07/2026) — vem ANTES da liberação
            na tela porque é o que a destrava: enquanto pendente, o botão de
            liberar recusa. */}
        {pedido.desconto_aprovacao && pedido.desconto_aprovacao !== 'NAO_REQUER' && (
          <Card
            className={`p-4 ${
              pedido.desconto_aprovacao === 'PENDENTE'
                ? 'border-amber-300 bg-amber-50/60'
                : pedido.desconto_aprovacao === 'APROVADO'
                  ? 'border-green-300 bg-green-50/50'
                  : 'border-red-300 bg-red-50/50'
            }`}
          >
            <h2 className="font-semibold mb-1">{rotuloAprovacao(pedido.desconto_aprovacao)}</h2>
            <p className="text-sm text-gray-700">
              Desconto de <strong>{fmtNum(Number(pedido.desconto_solicitado_pct ?? 0), 2)}%</strong>
              {pedido.desconto_teto_pct != null ? ` (alçada de ${fmtNum(Number(pedido.desconto_teto_pct), 2)}%)` : ''}
              {vendedor?.nome ? ` · pedido por ${vendedor.nome}` : ''}
            </p>
            {pedido.desconto_decisao_obs && (
              <p className="mt-1 text-xs text-gray-500">{String(pedido.desconto_decisao_obs)}</p>
            )}

            {pedido.desconto_aprovacao === 'PENDENTE' ? (
              podeAprovarDesconto(perfil) ? (
                <form action={decidirDescontoPedido} className="mt-3 space-y-2">
                  <input type="hidden" name="pedido_id" value={pedido.id} />
                  <Textarea name="obs" rows={2} placeholder="Observação da decisão (opcional)" />
                  <div className="flex flex-wrap gap-2">
                    <BtnSubmit name="decisao" value="APROVADO" variante="primario">
                      Aprovar desconto
                    </BtnSubmit>
                    <BtnSubmit name="decisao" value="RECUSADO" variante="perigo">
                      Recusar
                    </BtnSubmit>
                  </div>
                </form>
              ) : (
                <p className="mt-2 text-sm text-amber-800">
                  ⏳ Aguardando o Kaique ou o Jefferson. Enquanto isso este orçamento não pode ser liberado para
                  produção.
                </p>
              )
            ) : (
              <p className="mt-2 text-xs text-gray-500">
                {pedido.desconto_decidido_em ? `Decidido em ${fmtData(String(pedido.desconto_decidido_em), true)}` : ''}
                {decisorNome ? ` por ${decisorNome}` : ''}
              </p>
            )}
          </Card>
        )}

        {/* LIBERAÇÃO FINANCEIRA (mapa mental 1.2) — passo humano entre o VENDIDO e o
            PCP. Kaique: "às vezes o cara manda o PDF fake". */}
        <Card className="p-4">
          <h2 className="font-semibold mb-1">Liberação do financeiro</h2>
          {pedido.liberado_em ? (
            // QUEM liberou fica na tela, não só no log. Liberar é assumir que o
            // dinheiro entrou: sem o nome, a responsabilidade some e a pergunta
            // "quem mandou produzir isso?" vira investigação no banco.
            <p className="text-sm font-medium text-green-700">
              ✓ Liberado para produção
              {liberadorNome ? ` por ${liberadorNome}` : ''} · {fmtData(pedido.liberado_em, true)}
            </p>
          ) : (
            <>
              <p className="mb-3 text-sm text-amber-800">
                ⏳ Aguardando liberação. O pedido só entra na fila do PCP depois que o financeiro
                confirmar que o dinheiro entrou.
              </p>

              {/* 🔴 A CONDIÇÃO DO CARTÃO, PARA QUEM VAI CONFERIR O EXTRATO.
                  Sem ela o financeiro procura no extrato um valor que nunca vai
                  aparecer. No cartão entram DOIS lançamentos, e o segundo não é
                  nenhum dos números da venda: é o link (saldo + juro) MENOS a
                  retenção da operadora.

                  🔴 Os três valores são diferentes de propósito. O juro cobrado
                  do cliente e a retenção da operadora se parecem e não batem —
                  ela incide sobre o valor já com juro. Conferir por um deles
                  faria o financeiro achar divergência onde não há.

                  Valores CONGELADOS na venda (migrations 064/066). */}
              {neg?.cartao_parcelas != null && (
                <div className="mb-3 rounded-lg border border-verde/30 bg-verde-claro/60 p-3 text-sm">
                  <p className="font-semibold text-verde-escuro">Venda no cartão — dois lançamentos</p>
                  <ul className="mt-1.5 space-y-0.5 text-grafite tabular-nums">
                    <li>
                      PIX de entrada: <b>R$ {fmtNum(Number(neg.entrada_valor ?? 0))}</b>
                    </li>
                    <li>
                      Link em {neg.cartao_parcelas}x, cobrado do cliente:{' '}
                      <b>R$ {fmtNum(Number(neg.cartao_saldo_no_link ?? 0))}</b>
                      {' '}(inclui R$ {fmtNum(Number(neg.cartao_acrescimo ?? 0))} de juro)
                    </li>
                    <li className="text-amber-900">
                      Retenção da operadora ({fmtNum(Number(neg.cartao_taxa_pct ?? 0), 2)}%):{' '}
                      <b>− R$ {fmtNum(Number(neg.cartao_retencao ?? 0))}</b>
                    </li>
                    <li>
                      No extrato, em D+2:{' '}
                      <b>
                        R${' '}
                        {fmtNum(Number(neg.cartao_saldo_no_link ?? 0) - Number(neg.cartao_retencao ?? 0))}
                      </b>
                    </li>
                  </ul>
                  <p className="mt-1.5 text-xs text-grafite/70">
                    O juro do parcelamento é do comprador. A retenção é maior que ele porque incide sobre o
                    valor já com juro — por isso o depósito não bate com nenhum dos outros números.
                  </p>
                </div>
              )}

              {/* O QUE FOI COMBINADO NA VENDA, na frente de quem vai liberar.
                  Liberar manda cortar bobina; o financeiro decide, mas com o
                  acordo à vista — não de memória. */}
              {entrada.situacao === 'ABAIXO' && (
                <div className="mb-3 rounded-lg border border-amber-300 bg-amber-100/60 p-3 text-sm">
                  <p className="font-semibold text-amber-900">
                    Combinado na venda: {neg?.fechamento_forma_pagamento ?? '—'}, entrada de R$ {fmtNum(Number(neg?.entrada_valor ?? 0))}
                  </p>
                  <p className="mt-0.5 text-amber-800">
                    Recebido até agora: <b>R$ {fmtNum(totalPago)}</b> — faltam R$ {fmtNum(entrada.falta)}.
                  </p>
                  <p className="mt-1 text-xs text-amber-700">
                    Liberar assim manda produzir com entrada menor que a acordada.
                  </p>
                </div>
              )}
              {entrada.situacao === 'OK' && (
                <p className="mb-3 rounded-lg border border-verde/30 bg-verde-claro p-3 text-sm text-verde-escuro">
                  ✓ Entrada acordada recebida — R$ {fmtNum(totalPago)} de R$ {fmtNum(Number(neg?.entrada_valor ?? 0))}
                  {neg?.fechamento_forma_pagamento ? ` (${neg.fechamento_forma_pagamento})` : ''}.
                </p>
              )}
              {bloqueiaLiberacao(pedido.desconto_aprovacao) ? (
                <p className="text-sm font-semibold text-amber-800">
                  🔒 Travado: o desconto acima da alçada precisa ser aprovado primeiro.
                </p>
              ) : podeLiberarPedido ? (
                // A ação de liberar mora no cockpit do financeiro agora — aqui
                // só o link. Dois botões em duas telas foi o padrão de caminho
                // paralelo que custou correções demais na semana de 11 a 13/08.
                <Link
                  href="/painel/financeiro"
                  className="inline-flex items-center rounded-lg border border-amber-400 bg-white px-3.5 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-50"
                >
                  Liberar no cockpit do financeiro →
                </Link>
              ) : (
                <p className="text-sm text-gray-400">Somente o financeiro (ou um administrador) libera.</p>
              )}
            </>
          )}
        </Card>

        <Card className="p-4">
          <h2 className="font-semibold mb-1">Produção</h2>
          {emProducao ? (
            <div className="text-sm">
              <p className="text-green-700 font-medium mb-2">Já enviado para produção.</p>
              <Link href="/painel/pcp" className="text-gray-600 underline hover:text-gray-900">Ver no Kanban do PCP →</Link>
            </div>
          ) : !podeProduzir ? (
            <p className="text-sm text-gray-400">Somente PCP/financeiro enviam para produção.</p>
          ) : pago ? (
            <form action={enviarParaProducao}>
              <input type="hidden" name="pedido_id" value={pedido.id} />
              <p className="text-sm text-gray-500 mb-3">Pagamento confirmado. Pronto para a fila do PCP.</p>
              <BtnSubmit pendingText="Enviando…">Enviar para produção</BtnSubmit>
            </form>
          ) : (
            <form action={enviarParaProducao}>
              <input type="hidden" name="pedido_id" value={pedido.id} />
              <input type="hidden" name="override" value="1" />
              <p className="text-sm text-amber-700 mb-2">Pagamento ainda não é <b>PAGO</b>. Para liberar mesmo assim, registre o motivo:</p>
              {entrada.situacao === 'ABAIXO' && (
                <p className="mb-2 text-sm font-semibold text-amber-900">
                  A venda foi fechada com entrada de R$ {fmtNum(Number(neg?.entrada_valor ?? 0))} e entraram R$ {fmtNum(totalPago)} — faltam R$ {fmtNum(entrada.falta)}.
                </p>
              )}
              <Textarea name="motivo" required placeholder="Ex.: cliente pagou por PIX, comprovante conferido pelo financeiro" className="mb-3" />
              <BtnSubmit variante="perigo" pendingText="Liberando…">Liberar para produção sem pagamento</BtnSubmit>
            </form>
          )}
        </Card>
      </div>

      <p className="text-xs text-gray-400 mt-4">
        Criado {fmtData(pedido.criado_em, true)}{pedido.vendido_em ? ` · Vendido ${fmtData(pedido.vendido_em)}` : ''}
      </p>

      {/* ── FUNIL, PRODUTOS E HISTÓRICO — o MESMO painel do card do CRM ──────
          "Na tela do LEAD deve ser idêntica à tela do Orçamento, porém com
          histórico de tarefas. Mas deve ser a MESMA TELA!" (Rodrigo,
          04/08/2026).

          Componente REUSADO, não recriado: duas cópias da mesma tela divergem
          no primeiro ajuste que alguém fizer só de um lado. */}
      {/* LIGAÇÕES (API4COM) — mesma tela do funil, mesmo bloco. */}
      {neg && (
        <div className="mt-6">
          <BlocoLigacoes
            negocioId={neg.id}
            clienteId={null}
            telefone={cliente?.telefones?.[0] ?? neg.contato_telefone ?? null}
            ramal={ramal}
          />
        </div>
      )}

      {/* CONDIÇÕES E OBSERVAÇÕES deste orçamento. Aqui, e não só na tela do
          negócio: quem tem documento é redirecionado para cá, então é ESTA a
          tela onde a vendedora trabalha o orçamento. */}
      {neg && (
        <div className="mt-6">
          <CondicoesOrcamento
            negocioId={neg.id}
            padrao={(cfgOrc as CondicoesPadrao | null) ?? CONDICOES_FALLBACK}
            venda={neg as unknown as CondicoesDaVenda}
          />
        </div>
      )}

      {neg && (
        <div className="mt-8 border-t border-gray-200 pt-6">
          <PainelNegocio
            negocio={{
              id: neg.id,
              etapa: neg.etapa as Parameters<typeof PainelNegocio>[0]['negocio']['etapa'],
              temPedido: true,
              // O documento existe; o que trava o funil é ter sido LIBERADO.
              pedidoLiberado: Boolean(pedido.liberado_em),
              origem: neg.origem,
              cidade: neg.cidade,
              contatoNome: neg.contato_nome,
              contatoTelefone: neg.contato_telefone,
              clienteNome: neg.cliente?.nome ?? null,
              clienteTelefone: neg.cliente?.telefones?.[0] ?? null,
              valorEstimado: neg.valor_estimado != null ? Number(neg.valor_estimado) : null,
              previsaoFechamento: neg.previsao_fechamento,
              comNf: neg.com_nf !== false,
              tabelaPreco: neg.tabela_preco,
              cartaoParcelas: neg.cartao_parcelas,
              entradaCombinada: neg.entrada_valor != null ? Number(neg.entrada_valor) : null,
            }}
            produtos={produtosCrm}
            catalogo={catalogoCrm}
            matriz={matrizCrm}
            motor={{
              origem: insumosCrm?.origem ?? 'MATRIZ',
              insumos: insumosCrm?.insumos ?? [],
              maquinas: maquinasCrm ?? [],
              pinturas: insumosCrm?.pinturas ?? [],
              margens: insumosCrm?.margens ?? MARGENS_DA_CALCULADORA,
            }}
            eletrostaticas={eletroCrm}
            coresBobina={coresCrm}
            atividades={atividadesCrm}
            ligacoes={ligacoes}
            hoje={hojeSP()}
          />
        </div>
      )}
    </>
  )
}
