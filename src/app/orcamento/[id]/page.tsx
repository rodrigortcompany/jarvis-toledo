// ORÇAMENTO PARA O CLIENTE — mapa mental 2.5.
//
// Kaique, na call: "gerar um pedidinho de orçamento bonitinho, com valor pro cara,
// condição e forma de pagamento."
//
// DUAS VERSÕES (Rodrigo, 14/09/2026): a SIMPLES, que é o orçamento de sempre, e a
// COMPLETA, com a apresentação da Toledo (prova social, tempo de mercado) numa
// primeira folha e o mesmo orçamento na segunda. `?modelo=completo` escolhe.
// Esta página LÊ e CALCULA; as folhas (`folha-apresentacao`, `folha-orcamento`)
// só desenham.
//
// ⚠️ ESTE É O ÚNICO IMPRESSO COM VALORES. A regra de ouro do projeto é que a folha
// de produção e o romaneio do motorista NUNCA mostram preço — aqui é o contrário:
// é o documento que vai para o cliente, e o preço é o assunto.
//
// Fonte: os produtos anexados ao NEGÓCIO (toledo_negocio_produtos), que é onde o
// orçamento é montado por medidas. Não depende de o pedido existir.

import { notFound, redirect } from 'next/navigation'
import { AcessoNegado, auditar, db, exigirPapel, fmtData } from '@/lib/data'
import { escopoVendedor, opcoesDePagamentoDoNegocio, produtosDoNegocio } from '@/app/painel/crm/shared'
import { imagemDoPerfil, perfilDaMaquina } from '@/domain/perfil-telha'
import { rotuloDocumento } from '@/domain/numeracao'
import { resumoDeDesconto } from '@/domain/desconto-orcamento'
import { linhasDoEndereco, linhasDoPagamentoAcordado } from '@/domain/acordo-do-ganho'
import { hojeSP } from '@/domain/kanban'
import { ehPorUnidade, metragemTotal } from '@/domain/unidade-de-venda'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  CONDICOES_FALLBACK,
  condicoesDoOrcamento,
  diasValidade,
  observacoesDoImpresso,
  type CondicoesDaVenda,
  type CondicoesPadrao,
} from '@/domain/condicoes-orcamento'
import { BarraOrcamento, ImprimirAoAbrir, type ModeloOrcamento } from './barra-orcamento'
import { FolhaApresentacao } from './folha-apresentacao'
import { FolhaOrcamento } from './folha-orcamento'

interface NegocioRow {
  id: string
  contato_nome: string | null
  contato_telefone: string | null
  cidade: string | null
  criado_em: string
  vendedor_id: string | null
  pedido_id: string | null
  /** O acordo do Ganho (15/09/2026). */
  fechado_em: string | null
  fechamento_forma_pagamento: string | null
  fechamento_entrada_forma: string | null
  fechamento_obs_pagamento: string | null
  entrada_valor: number | string | null
  cartao_parcelas: number | null
  cartao_saldo_no_link: number | string | null
  cliente: { nome: string; telefones: string[] | null; cpf_cnpj: string | null } | null
  vendedor: { nome: string } | null
}

function somarDiasISO(iso: string, dias: number): string {
  const d = new Date(iso)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString()
}

/**
 * Caminho da imagem do perfil — SÓ se o arquivo existir de verdade.
 *
 * Rodrigo (05/08/2026) mandou os desenhos técnicos oficiais para entrarem no
 * lugar do SVG aproximado. Enquanto um arquivo não estiver em
 * `public/perfis/`, esta função devolve `null` e o orçamento sai com o desenho
 * antigo — nunca com um espaço vazio.
 *
 * ⚠️ A checagem é no SERVIDOR porque esta página é IMPRESSA: um fallback por
 * `onError` no navegador só corrigiria depois que o JavaScript rodasse, e quem
 * mandasse imprimir antes disso levaria o buraco para o papel.
 */
function imagemExistente(maquina: string | null | undefined): string | null {
  const src = imagemDoPerfil(maquina)
  if (!src) return null
  try {
    return existsSync(join(process.cwd(), 'public', src.replace(/^\//, ''))) ? src : null
  } catch {
    return null
  }
}

/** Só estes dois; qualquer outra coisa na URL é a versão simples de sempre. */
function modeloDe(valor: string | string[] | undefined): ModeloOrcamento {
  return valor === 'completo' ? 'completo' : 'simples'
}

export default async function OrcamentoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ modelo?: string | string[]; imprimir?: string | string[] }>
}) {
  const { id } = await params
  const busca = await searchParams
  const modelo = modeloDe(busca.modelo)

  let perfilId: string
  let escopo: string | null
  try {
    const { perfil } = await exigirPapel('vendedor', 'pcp', 'financeiro')
    perfilId = perfil.user_id
    escopo = escopoVendedor(perfil)
  } catch (e) {
    if (e instanceof AcessoNegado) redirect('/sem-acesso')
    throw e
  }

  const { data } = await db()
    .from('toledo_negocios')
    .select(
      `id, contato_nome, contato_telefone, cidade, criado_em, vendedor_id, pedido_id,
       orc_obs, orc_forma_pagamento, orc_prazo_entrega, orc_frete,
       fechado_em, fechamento_forma_pagamento, fechamento_entrada_forma, fechamento_obs_pagamento,
       entrada_valor, cartao_parcelas, cartao_saldo_no_link,
       cliente:cliente_id(nome, telefones, cpf_cnpj),
       vendedor:vendedor_id(nome)`,
    )
    .eq('id', id)
    .maybeSingle()
  const negocio = data as unknown as NegocioRow | null
  if (!negocio) notFound()

  // ESCOPO POR DONO — a vendedora só imprime o orçamento da PRÓPRIA carteira.
  // Sem isto, quem tem o uuid de um negócio alheio lê a proposta inteira da
  // colega: cliente, CPF/CNPJ, telefone, preço por metro e desconto. A tela
  // irmã (/painel/crm/[id]) já fazia esta checagem; aqui tinha ficado de fora.
  // `notFound()` em vez de "sem acesso" de propósito: não confirma que o
  // negócio existe.
  if (escopo && negocio.vendedor_id !== escopo) notFound()

  // NÚMERO DO DOCUMENTO no cabeçalho da proposta (Rodrigo, 04/08/2026: "abaixo
  // de PROPOSTA COMERCIAL preciso do número do orçamento ou pedido — PEDIDO
  // somente se já virou pedido mesmo").
  //
  // O prefixo sai de `liberado_em` (domain/numeracao): enquanto não foi
  // liberado é ORC, mesmo já tendo virado documento. Chamar de PEDIDO uma
  // proposta que o financeiro ainda não aprovou é prometer o que não foi aceito.
  const { data: docRow } = negocio.pedido_id
    ? await db()
        .from('toledo_pedidos')
        .select('numero, criado_em, liberado_em, observacoes, valor_total, cliente_retira, endereco:endereco_entrega_id(logradouro, numero, complemento, bairro, cidade, uf, cep, referencia)')
        .eq('id', negocio.pedido_id)
        .maybeSingle()
    : { data: null }
  const numeroDoc = docRow ? rotuloDocumento(docRow) : null
  // Liberado pelo financeiro = virou PEDIDO. Mesmo sinal do resto do sistema.
  const ehPedido = Boolean(docRow?.liberado_em)

  // CONDIÇÕES: padrão da empresa (cadastro) + o que a vendedora ajustou aqui.
  // Rodrigo (05/08/2026): "essas condições podem ficar padrão pra todas, porém
  // com possibilidade de alteração pela vendedora."
  const { data: cfg } = await db()
    .from('toledo_config_orcamento')
    .select('forma_pagamento, prazo_entrega, frete, dias_validade, observacao_padrao')
    .eq('id', 1)
    .maybeSingle()
  // Config ausente não deixa o orçamento sem condições: cai no padrão de fábrica.
  const padrao = (cfg as CondicoesPadrao | null) ?? CONDICOES_FALLBACK
  const daVenda = negocio as unknown as CondicoesDaVenda
  // Venda fechada: a forma de pagamento sai do ACORDO do Ganho, impresso no bloco
  // próprio — repetir aqui o texto padrão ("A combinar com o vendedor") desmentiria
  // o combinado logo acima.
  const condicoes = condicoesDoOrcamento(padrao, daVenda).filter((c) => !(negocio.fechado_em && c.rotulo === 'Forma de pagamento'))
  // 🔴 AS OBSERVAÇÕES DO PEDIDO TAMBÉM (Rodrigo, 15/09/2026: "as observações
  // precisam sair no orçamento também se tiver preenchidas"). O campo da tela do
  // orçamento/pedido só ia para o PDF de produção; agora entra junto com a
  // observação padrão e a do negócio — só quando preenchido, sem repetir texto igual.
  const observacoes = observacoesDoImpresso(padrao, daVenda, docRow?.observacoes as string | null | undefined)
  const validade = diasValidade(padrao)

  const produtos = await produtosDoNegocio(negocio.id)

  // Perfis distintos do orçamento, na ordem em que aparecem nos itens. Um
  // desenho por modelo, sem repetir.
  // Só de telha: a cumieira guarda o perfil para o preço, e o desenho de uma
  // telha trapezoidal num orçamento só de cumieira descreveria o que não se vendeu.
  const perfis = [...new Set(produtos.filter((p) => !ehPorUnidade(p)).map((p) => p.maquina).filter(Boolean))]
    .map((m) => perfilDaMaquina(m))
    .filter((p): p is NonNullable<typeof p> => p != null)
    .map((perfil) => ({ perfil, imagemSrc: imagemExistente(perfil.maquina) }))
  // O QUE O CLIENTE VÊ DE ABATIMENTO (Rodrigo, 08/08/2026): "qualquer valor
  // abaixo do valor IDEAL deve ser mostrado como 'desconto: R$ xxxxx' antes do
  // valor total, pro cliente ver valor nisso". Em reais, não em % — R$ 4.160,00
  // é dinheiro que ele deixou de pagar; "4,9%" é propaganda.
  const resumo = resumoDeDesconto(produtos)
  // Peça (parafuso, cumieira) guarda as PEÇAS em `quantidade_m`: somar aqui
  // transformaria 500 parafusos em 500 metros de telha no papel.
  const metrosTotal = metragemTotal(produtos)

  // AS OPÇÕES DE PAGAMENTO (Rodrigo, 14/09/2026) — recalculadas a partir do
  // total ATUAL: o impresso é gerado toda vez, e ler valores congelados seria
  // mostrar parcela de um total que a vendedora já mudou. A entrada é uma só
  // (`entradaDaProposta`), e quem decide se o cartão entra é o helper do CRM —
  // ver o porquê em `opcoesDePagamentoDoNegocio`.
  const { opcoes, parcelasCombinadas, fechada } = await opcoesDePagamentoDoNegocio(negocio.id, resumo.total)

  // O ACORDO DO GANHO (Rodrigo, 15/09/2026): valor total, pagamento combinado e
  // entrega. Só em venda fechada — proposta continua com as opções de pagamento.
  const doc = docRow as unknown as {
    valor_total: number | string | null
    cliente_retira: boolean | null
    endereco: Parameters<typeof linhasDoEndereco>[0] | null
  } | null
  const totalDoPedido = doc?.valor_total != null ? Number(doc.valor_total) : resumo.total
  const acordo = negocio.fechado_em
    ? {
        total: totalDoPedido,
        pagamento: linhasDoPagamentoAcordado({
          total: totalDoPedido,
          entrada: Number(negocio.entrada_valor ?? 0),
          entradaForma: negocio.fechamento_entrada_forma,
          saldoForma: negocio.fechamento_forma_pagamento,
          parcelas: negocio.cartao_parcelas,
          saldoNoLink: negocio.cartao_saldo_no_link != null ? Number(negocio.cartao_saldo_no_link) : null,
          obs: negocio.fechamento_obs_pagamento,
        }),
        entrega: doc?.cliente_retira ? ['Cliente retira na fábrica'] : doc?.endereco ? linhasDoEndereco(doc.endereco) : null,
      }
    : null

  const clienteNome = negocio.cliente?.nome ?? negocio.contato_nome ?? '—'
  const clienteTel = negocio.cliente?.telefones?.[0] ?? negocio.contato_telefone ?? null
  const agoraISO = new Date().toISOString()
  const emitidaEm = fmtData(agoraISO)
  // Validade é coisa de PROPOSTA — num pedido já fechado, uma data de expiração
  // sugere que a venda pode cair.
  const validaAte = ehPedido ? null : fmtData(somarDiasISO(agoraISO, validade))

  await auditar({
    usuario_id: perfilId,
    acao: 'orcamento.imprimir',
    entidade: 'negocio',
    entidade_id: negocio.id,
    depois: { total: resumo.total, itens: produtos.length, modelo },
  })

  return (
    <>
      <style>{`
        @page { size: A4; margin: 0; }
        .orc-folha {
          width: 210mm;
          min-height: 297mm;
          margin: 24px auto;
          padding: 12mm 16mm 9mm;
          background: #fff;
          color: #14181a;
          font-family: Arial, Helvetica, sans-serif;
          box-shadow: 0 2px 16px rgba(0,0,0,.18);
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
          box-sizing: border-box;
        }
        /* A apresentação ocupa a folha inteira, de borda a borda, e o orçamento
           começa sempre no topo da folha seguinte. 296 e não 297 mm: com a folha
           exata, o arredondamento da impressão (sobretudo no Safari) solta uma
           página em branco depois da capa. */
        .orc-apresentacao {
          padding: 0;
          height: 296mm;
          overflow: hidden;
          break-after: page;
          page-break-after: always;
        }
        .orc-tab { width: 100%; border-collapse: collapse; }
        .orc-tab th {
          text-align: left; font-size: 9.5pt; text-transform: uppercase;
          letter-spacing: .04em; color: #5b6166; border-bottom: 1.5px solid #23803e;
          padding: 0 0 2mm;
        }
        .orc-tab td { padding: 2.5mm 0; border-bottom: 1px solid #e6e9eb; vertical-align: top; font-size: 11pt; }
        @media print {
          body { background: #fff !important; }
          .orc-toolbar { display: none !important; }
          .orc-folha { margin: 0 !important; box-shadow: none !important; min-height: 0; }
          .orc-apresentacao { height: 296mm; }
        }
      `}</style>

      <BarraOrcamento voltarHref={`/painel/crm/${negocio.id}`} titulo={`Orçamento — ${clienteNome}`} modelo={modelo} />
      {busca.imprimir === '1' && <ImprimirAoAbrir modelo={modelo} />}

      {modelo === 'completo' && (
        <FolhaApresentacao
          d={{
            clienteNome,
            numeroDoc,
            ehPedido,
            emitidaEm,
            validaAte,
            atendimento: negocio.vendedor?.nome ?? null,
            hojeISO: hojeSP(),
          }}
        />
      )}

      <FolhaOrcamento
        d={{
          ehPedido,
          numeroDoc,
          emitidaEm,
          validaAte,
          cliente: {
            nome: clienteNome,
            detalhe: [clienteTel, negocio.cidade, negocio.cliente?.cpf_cnpj].filter(Boolean).join('  ·  ') || '—',
          },
          atendimento: negocio.vendedor?.nome ?? null,
          produtos,
          perfis,
          metrosTotal,
          opcoes,
          parcelasCombinadas,
          condicaoFechada: fechada,
          condicoes,
          validadeDias: validade,
          observacoes,
          acordo,
        }}
      />
    </>
  )
}
