// ORÇAMENTO PARA O CLIENTE — mapa mental 2.5.
//
// Kaique, na call: "gerar um pedidinho de orçamento bonitinho, com valor pro cara,
// condição e forma de pagamento."
//
// ⚠️ ESTE É O ÚNICO IMPRESSO COM VALORES. A regra de ouro do projeto é que a folha
// de produção e o romaneio do motorista NUNCA mostram preço — aqui é o contrário:
// é o documento que vai para o cliente, e o preço é o assunto.
//
// Fonte: os produtos anexados ao NEGÓCIO (toledo_negocio_produtos), que é onde o
// orçamento é montado por medidas. Não depende de o pedido existir.

import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { AcessoNegado, auditar, db, exigirPapel, fmtData, fmtNum } from '@/lib/data'
import { escopoVendedor, produtosDoNegocio } from '@/app/painel/crm/shared'
import { imagemDoPerfil, nomeComModelo, perfilDaMaquina } from '@/domain/perfil-telha'
import { rotuloDocumento } from '@/domain/numeracao'
import { BlocoPerfil } from '@/components/desenho-perfil'
import { linhasEletrostatica } from '@/domain/precificacao'
import { precoPraticado, resumoDeDesconto } from '@/domain/desconto-orcamento'
import { textoDosLotes } from '@/domain/medidas-texto'
import { BotaoImprimirSimples } from './botao-imprimir'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  CONDICOES_FALLBACK,
  condicoesDoOrcamento,
  diasValidade,
  observacoesDoOrcamento,
  type CondicoesDaVenda,
  type CondicoesPadrao,
} from '@/domain/condicoes-orcamento'
import { condicaoCartao } from '@/domain/taxa-cartao'

const VERDE = '#23803e'
const CINZA = '#5b6166'


interface NegocioRow {
  id: string
  contato_nome: string | null
  contato_telefone: string | null
  cidade: string | null
  criado_em: string
  vendedor_id: string | null
  cliente: { nome: string; telefones: string[] | null; cpf_cnpj: string | null } | null
  vendedor: { nome: string } | null
}

function reais(n: number): string {
  return `R$ ${fmtNum(n)}`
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

/**
 * A ESPECIFICAÇÃO DA TELHA, montada do que o item guardou.
 *
 * Espessura do isolante e cor de cada face — o que distingue uma telha de outra
 * e não aparecia no papel. Fica em uma linha só, abaixo do nome, no mesmo estilo
 * das linhas de eletrostática.
 *
 * Item livre não tem nada disso e devolve vazio, em vez de imprimir uma linha
 * com travessões.
 */
function especificacaoDoItem(p: {
  espessura_mm?: number | null
  cor_interna?: string | null
  cor_externa?: string | null
}): string {
  const partes: string[] = []
  if (p.espessura_mm != null) partes.push(`EPS ${p.espessura_mm} mm`)
  const int = p.cor_interna?.trim()
  const ext = p.cor_externa?.trim()
  if (int && ext && int !== ext) partes.push(`interna ${int}`, `externa ${ext}`)
  else if (ext || int) partes.push(`cor ${ext || int}`)
  return partes.join(' · ')
}

export default async function OrcamentoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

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
       cartao_parcelas, entrada_valor,
       cliente:cliente_id(nome, telefones, cpf_cnpj),
       vendedor:vendedor_id(nome)`,
    )
    .eq('id', id)
    .maybeSingle()
  const negocio = data as unknown as
    | (NegocioRow & { pedido_id: string | null; cartao_parcelas: number | null; entrada_valor: number | string | null })
    | null
  if (!negocio) notFound()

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
        .select('numero, criado_em, liberado_em')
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
  const condicoes = condicoesDoOrcamento(padrao, daVenda)
  const observacoes = observacoesDoOrcamento(padrao, daVenda)
  const validade = diasValidade(padrao)

  // ESCOPO POR DONO — a vendedora só imprime o orçamento da PRÓPRIA carteira.
  // Sem isto, quem tem o uuid de um negócio alheio lê a proposta inteira da
  // colega: cliente, CPF/CNPJ, telefone, preço por metro e desconto. A tela
  // irmã (/painel/crm/[id]) já fazia esta checagem; aqui tinha ficado de fora.
  // `notFound()` em vez de "sem acesso" de propósito: não confirma que o
  // negócio existe.
  if (escopo && negocio.vendedor_id !== escopo) notFound()

  const produtos = await produtosDoNegocio(negocio.id)

  // Perfis distintos do orçamento, na ordem em que aparecem nos itens. Um
  // desenho por modelo, sem repetir.
  const perfisDoOrcamento = [...new Set(produtos.map((p) => p.maquina).filter(Boolean))]
    .map((m) => perfilDaMaquina(m))
    .filter((p): p is NonNullable<typeof p> => p != null)
  // O QUE O CLIENTE VÊ DE ABATIMENTO (Rodrigo, 08/08/2026): "qualquer valor
  // abaixo do valor IDEAL deve ser mostrado como 'desconto: R$ xxxxx' antes do
  // valor total, pro cliente ver valor nisso". Em reais, não em % — R$ 4.160,00
  // é dinheiro que ele deixou de pagar; "4,9%" é propaganda.
  const resumo = resumoDeDesconto(produtos)
  const total = resumo.total
  const metrosTotal = Math.round(produtos.reduce((a, p) => a + p.quantidade_m, 0) * 100) / 100

  // A condição de cartão definida no orçamento. Recalculada aqui a partir do
  // parcelamento e da entrada gravados — o impresso é gerado toda vez, e ler o
  // valor congelado seria mostrar um número que pode não corresponder ao total
  // atual se a vendedora mexeu nos itens depois de salvar a condição.
  const condCartao =
    negocio.cartao_parcelas != null
      ? condicaoCartao({
          total,
          parcelas: negocio.cartao_parcelas,
          entradaPct: total > 0 ? (Number(negocio.entrada_valor ?? 0) / total) * 100 : 0,
        })
      : null

  const clienteNome = negocio.cliente?.nome ?? negocio.contato_nome ?? '—'
  const clienteTel = negocio.cliente?.telefones?.[0] ?? negocio.contato_telefone ?? null

  await auditar({
    usuario_id: perfilId,
    acao: 'orcamento.imprimir',
    entidade: 'negocio',
    entidade_id: negocio.id,
    depois: { total, itens: produtos.length },
  })

  return (
    <>
      <style>{`
        @page { size: A4; margin: 0; }
        .orc-folha {
          width: 210mm;
          min-height: 297mm;
          margin: 24px auto;
          padding: 16mm;
          background: #fff;
          color: #14181a;
          font-family: Arial, Helvetica, sans-serif;
          box-shadow: 0 2px 16px rgba(0,0,0,.18);
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .orc-tab { width: 100%; border-collapse: collapse; }
        .orc-tab th {
          text-align: left; font-size: 9.5pt; text-transform: uppercase;
          letter-spacing: .04em; color: ${CINZA}; border-bottom: 1.5px solid ${VERDE};
          padding: 0 0 2mm;
        }
        .orc-tab td { padding: 2.5mm 0; border-bottom: 1px solid #e6e9eb; vertical-align: top; font-size: 11pt; }
        @media print {
          body { background: #fff !important; }
          .orc-toolbar { display: none !important; }
          .orc-folha { margin: 0 !important; box-shadow: none !important; min-height: 0; }
        }
      `}</style>

      {/* Barra da tela — some na impressão */}
      <div className="orc-toolbar sticky top-0 z-40 flex items-center justify-between gap-4 bg-gray-900 px-4 py-3 text-white lg:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link href={`/painel/crm/${negocio.id}`} className="shrink-0 rounded-lg border border-white/25 px-3 py-1.5 text-sm font-semibold transition hover:bg-white/10">
            ← Voltar
          </Link>
          <span className="truncate font-semibold">Orçamento — {clienteNome}</span>
        </div>
        <BotaoImprimirSimples />
      </div>

      <div className="orc-folha">
        {/* Cabeçalho */}
        <header style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8mm' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/toledo-logo.png" alt="Toledo Metais" style={{ height: '16mm', width: 'auto', display: 'block' }} />
          <div style={{ textAlign: 'right' }}>
            {/* ⚠️ PEDIDO NÃO É PROPOSTA. Proposta é oferta — o cliente ainda
                pode recusar. Depois de liberado a fábrica já está produzindo, e
                mandar um papel escrito "proposta" reabre uma negociação que já
                fechou (Rodrigo, 05/08/2026). */}
            <div style={{ fontSize: '20pt', fontWeight: 800, color: VERDE, lineHeight: 1.1 }}>
              {ehPedido ? 'PEDIDO' : 'PROPOSTA COMERCIAL'}
            </div>
            {numeroDoc && (
              <div style={{ fontSize: '13pt', fontWeight: 800, color: '#111', marginTop: '1mm', letterSpacing: '0.3px' }}>
                {numeroDoc}
              </div>
            )}
            <div style={{ fontSize: '10pt', color: CINZA, marginTop: '1mm' }}>
              Emitida em {fmtData(new Date().toISOString())}
            </div>
            {/* Validade é coisa de PROPOSTA. Num pedido já fechado, uma data
                de expiração na cara do cliente sugere que a venda pode cair —
                e a fábrica já está produzindo. */}
            {!ehPedido && (
              <div style={{ fontSize: '10pt', color: CINZA }}>
                Válida até {fmtData(somarDiasISO(new Date().toISOString(), validade))}
              </div>
            )}
          </div>
        </header>

        <div style={{ borderTop: `2px solid ${VERDE}`, margin: '5mm 0' }} />

        {/* Cliente */}
        <section>
          <div style={{ fontSize: '9.5pt', textTransform: 'uppercase', letterSpacing: '.04em', color: CINZA }}>Cliente</div>
          <div style={{ fontSize: '14pt', fontWeight: 700, marginTop: '1mm' }}>{clienteNome}</div>
          <div style={{ fontSize: '10.5pt', color: CINZA, marginTop: '0.5mm' }}>
            {[clienteTel, negocio.cidade, negocio.cliente?.cpf_cnpj].filter(Boolean).join('  ·  ') || '—'}
          </div>
          {negocio.vendedor?.nome && (
            <div style={{ fontSize: '10.5pt', color: CINZA, marginTop: '1mm' }}>
              Atendimento: <strong style={{ color: '#14181a' }}>{negocio.vendedor.nome}</strong>
            </div>
          )}
        </section>

        {/* Itens */}
        <section style={{ marginTop: '7mm' }}>
          {produtos.length === 0 ? (
            <p style={{ fontSize: '11pt', color: CINZA }}>Nenhum produto anexado a este orçamento.</p>
          ) : (
            <table className="orc-tab">
              <thead>
                <tr>
                  <th>Produto</th>
                  <th style={{ textAlign: 'right', width: '22mm' }}>Metros</th>
                  <th style={{ textAlign: 'right', width: '28mm' }}>R$/m</th>
                  <th style={{ textAlign: 'right', width: '30mm' }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {produtos.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>
                        {/* MODELO junto do tipo (Rodrigo, 05/08/2026). "Telha
                            Semi Termo" sozinho não fecha pedido: a mesma telha
                            existe em TM 25/1020, TM 40/980 e TM 40/1020, com
                            perfis e preços diferentes. O cliente leva este papel
                            pra obra e compara com o concorrente. */}
                        {p.produtoNome
                          ? nomeComModelo(p.produtoNome, p.maquina)
                          : (p.descricao ?? 'Produto')}
                      </div>
                      {/* 🔴 A ESPECIFICAÇÃO, montada do que foi escolhido.
                          O papel dizia só "Telha Termo — TM 25/1020": cor da
                          bobina e espessura do EPS não apareciam em lugar
                          nenhum. Termo 50 mm Amadeirado (R$ 109,53/m) saía
                          indistinguível de Termo 30 mm Natural (R$ 65,56/m), e
                          o cliente levava esse papel pra obra pra comparar com
                          o concorrente sem saber o que estava comparando.

                          DECISÃO (Rodrigo, 08/08/2026): "o sistema cria o
                          produto + descrição de acordo com os itens
                          selecionados no orçamento". */}
                      {especificacaoDoItem(p) && (
                        <div style={{ fontSize: '10pt', color: CINZA, marginTop: '0.5mm' }}>
                          {especificacaoDoItem(p)}
                        </div>
                      )}
                      {p.acabamento && (
                        <div style={{ fontSize: '10pt', color: CINZA, marginTop: '0.5mm' }}>{p.acabamento}</div>
                      )}
                      {/* PINTURA ELETROSTÁTICA descrita — pedido do Rodrigo
                          (29/07): "precisa estar descrito no orçamento". O
                          cliente está pagando por ela; tem que ler o que é. */}
                      {linhasEletrostatica(p.eletrostatica_superior, p.eletrostatica_inferior).map((linha) => (
                        <div key={linha} style={{ fontSize: '10pt', color: VERDE, marginTop: '0.5mm', fontWeight: 600 }}>
                          {linha}
                        </div>
                      ))}
                      {p.medidas.length > 0 && (
                        <div style={{ fontSize: '10pt', color: CINZA, marginTop: '0.5mm' }}>
                          {/* 🔴 BARRA ENTRE OS LOTES (Rodrigo, 24/08/2026): o `·`
                              separava DOIS LOTES na mesma linha em que ele
                              separa os ATRIBUTOS de uma telha só, logo acima. O
                              mesmo sinal para "e também" e para "outra coisa" —
                              e um lote inteiro passava despercebido. Ver
                              `domain/medidas-texto`. */}
                          {textoDosLotes(p.medidas)}
                        </div>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>{fmtNum(p.quantidade_m)}</td>
                    {/* O valor efetivamente cobrado. Antes saía `preco_metro`
                        cru — que em item com desconto era o preço de TABELA, e
                        não batia com o total da linha ao lado. */}
                    <td style={{ textAlign: 'right' }}>{p.preco_metro != null ? reais(precoPraticado(p)) : '—'}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{reais(p.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* ── DESENHO TÉCNICO POR MODELO ────────────────────────────────
            "Tem como adicionar o desenho do formato da telha e especificações
            no orçamento? (separando por MODELO) todas as telhas do mesmo modelo
            e um desenho técnico mostrando qual é." (Rodrigo, 04/08/2026)

            Um desenho por PERFIL, não por linha: três itens do mesmo TM 25/1020
            repetiriam o mesmo desenho três vezes e empurrariam o preço para a
            página seguinte. Modelo sem desenho oficial não aparece — telha é
            peça de encaixe, e desenho "mais ou menos" vira obra que não fecha. */}
        {perfisDoOrcamento.length > 0 && (
          <section style={{ marginTop: '7mm' }}>
            <h2 style={{ fontSize: '10pt', fontWeight: 800, letterSpacing: '0.4px', color: CINZA, margin: '0 0 3mm' }}>
              ESPECIFICAÇÃO DO PERFIL
            </h2>
            {perfisDoOrcamento.map((perfil) => (
              <BlocoPerfil key={perfil.maquina} perfil={perfil} imagemSrc={imagemExistente(perfil.maquina)} />
            ))}
            <p style={{ fontSize: '8pt', color: CINZA, margin: '2mm 0 0' }}>
              Medidas em milímetros. Desenho ilustrativo do perfil — as cotas são as da norma.
            </p>
          </section>
        )}

        {/* Total */}
        <section style={{ marginTop: '6mm', display: 'flex', justifyContent: 'flex-end' }}>
          <div style={{ minWidth: '78mm' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11pt', color: CINZA }}>
              <span>Metragem total</span>
              <span>{fmtNum(metrosTotal)} m</span>
            </div>
            {resumo.temDesconto && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11pt', color: CINZA, marginTop: '1.5mm' }}>
                  <span>Valor</span>
                  <span>{reais(resumo.valorCheio)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11pt', fontWeight: 700, color: VERDE, marginTop: '1mm' }}>
                  <span>Desconto</span>
                  <span>− {reais(resumo.desconto)}</span>
                </div>
              </>
            )}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                marginTop: '2mm',
                paddingTop: '2.5mm',
                borderTop: `2px solid ${VERDE}`,
              }}
            >
              <span style={{ fontSize: '12pt', fontWeight: 700 }}>
                {condCartao ? 'TOTAL À VISTA' : 'TOTAL'}
              </span>
              <span style={{ fontSize: '20pt', fontWeight: 800, color: VERDE }}>{reais(total)}</span>
            </div>

            {/* 🔴 A CONDIÇÃO DE CARTÃO, PARA O CLIENTE DECIDIR.
                Rodrigo (31/08/2026): a escolha do cartão é feita no orçamento, e
                o juro "acrescenta no preço". Os dois valores ficam lado a lado —
                mostrar só o do cartão esconderia quanto custa parcelar, e mostrar
                só o à vista faria o cliente descobrir o juro no link.

                ⚠️ O TOTAL À VISTA CONTINUA SENDO O DA VENDA. O juro é condição de
                pagamento; `toledo_pedidos.valor_total` alimenta receita, CMV e a
                base da nota, e não muda por causa da forma de pagamento. */}
            {condCartao && (
              <div style={{ marginTop: '3mm', paddingTop: '2.5mm', borderTop: `1px solid ${VERDE}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11pt', color: CINZA }}>
                  <span>No cartão, em {condCartao.parcelas}x</span>
                  <span style={{ fontWeight: 700, color: '#14181a' }}>{reais(condCartao.totalCliente)}</span>
                </div>
                {condCartao.entrada > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10pt', color: CINZA, marginTop: '1mm' }}>
                    <span>Entrada em PIX</span>
                    <span>{reais(condCartao.entrada)}</span>
                  </div>
                )}
                {condCartao.saldoNoLink > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10pt', color: CINZA, marginTop: '1mm' }}>
                    <span>
                      {condCartao.entrada > 0 ? 'Saldo no cartão' : 'No cartão'}
                      {condCartao.parcelas > 1 && ` — ${condCartao.parcelas}× de ${reais(condCartao.valorParcela)}`}
                    </span>
                    <span>{reais(condCartao.saldoNoLink)}</span>
                  </div>
                )}
                <div style={{ fontSize: '8.5pt', color: CINZA, marginTop: '1.5mm' }}>
                  Juro de {condCartao.taxaPct.toFixed(2).replace('.', ',')}% sobre o valor parcelado, já incluso acima.
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Condição e forma de pagamento — o pedido literal do Kaique */}
        <section style={{ marginTop: '8mm' }}>
          <div style={{ fontSize: '9.5pt', textTransform: 'uppercase', letterSpacing: '.04em', color: CINZA }}>
            Condições
          </div>
          {/* As condições vêm do CADASTRO (padrão da empresa), com o que a
              vendedora tiver ajustado neste orçamento por cima — domain/
              condicoes-orcamento. Antes eram texto fixo no código, então
              mudar "prazo de entrega" exigia deploy. */}
          <div style={{ fontSize: '11pt', lineHeight: 1.7, marginTop: '1.5mm' }}>
            {condicoes.map((c) => (
              <div key={c.rotulo}>
                <strong>{c.rotulo}:</strong> {c.texto}
              </div>
            ))}
            {!ehPedido && (
              <div>
                <strong>Validade desta proposta:</strong> {validade} dias.
              </div>
            )}
          </div>
        </section>

        {/* OBSERVAÇÕES — o recado da vendedora para ESTE cliente (Rodrigo,
            05/08/2026). Bloco próprio, depois das condições: acrescenta, não
            substitui. `white-space: pre-line` preserva a quebra de linha que
            ela digitou — texto de obra vem em lista, não em parágrafo. */}
        {observacoes.length > 0 && (
          <section style={{ marginTop: '6mm' }}>
            <div style={{ fontSize: '9.5pt', textTransform: 'uppercase', letterSpacing: '.04em', color: CINZA }}>
              Observações
            </div>
            <div style={{ fontSize: '11pt', lineHeight: 1.6, marginTop: '1.5mm', whiteSpace: 'pre-line' }}>
              {observacoes.join('\n')}
            </div>
          </section>
        )}

        <div style={{ borderTop: '1px solid #e6e9eb', margin: '9mm 0 4mm' }} />
        <p style={{ fontSize: '9.5pt', color: CINZA, lineHeight: 1.5 }}>
          Os valores acima são por metro linear de telha e variam conforme a metragem total do pedido. Medidas e acabamentos
          conforme especificado. Este documento não é documento fiscal.
        </p>
      </div>
    </>
  )
}
