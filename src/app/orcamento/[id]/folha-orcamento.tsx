// A FOLHA DO ORÇAMENTO — o que o cliente lê: itens, desenho do perfil, total,
// condições de pagamento, condições e observações.
//
// É o orçamento SIMPLES inteiro e a SEGUNDA página do orçamento COMPLETO
// (Rodrigo, 14/09/2026). Recebe tudo já lido e calculado pela página
// (`page.tsx`) e só desenha — sem banco, sem sessão —, para o mesmo papel sair
// igual nas duas versões e poder ser conferido sem login.
//
// ⚠️ ESTE É O ÚNICO IMPRESSO COM VALORES. A regra de ouro do projeto é que a folha
// de produção e o romaneio do motorista NUNCA mostram preço — aqui é o contrário:
// é o documento que vai para o cliente, e o preço é o assunto.

import type { ProdutoNegocioRow } from '@/app/painel/crm/shared'
import { nomeComModelo, type PerfilTelha } from '@/domain/perfil-telha'
import { BlocoPerfil } from '@/components/desenho-perfil'
import { linhasEletrostatica } from '@/domain/precificacao'
import { precoPraticado, type ResumoDesconto } from '@/domain/desconto-orcamento'
import { textoDosLotes } from '@/domain/medidas-texto'
import type { OpcoesDePagamento } from '@/domain/taxa-cartao'
import { BlocoPagamento, EntradaESaldo } from './bloco-pagamento'
import { EncaixarNaFolha } from './encaixar-na-folha'

const VERDE = '#23803e'
const CINZA = '#5b6166'

/** Mesmo formato de `fmtNum` (lib/data), sem arrastar o módulo server-only para cá. */
const numero = (n: number) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)
const reais = (n: number) => `R$ ${numero(n)}`

export interface DadosDaFolha {
  ehPedido: boolean
  numeroDoc: string | null
  /** Já formatadas (dd/mm/aaaa). */
  emitidaEm: string
  /** `null` num pedido: validade é coisa de proposta. */
  validaAte: string | null
  cliente: { nome: string; detalhe: string }
  atendimento: string | null
  produtos: ProdutoNegocioRow[]
  perfis: { perfil: PerfilTelha; imagemSrc: string | null }[]
  metrosTotal: number
  resumo: ResumoDesconto
  /** `null` quando não há total (orçamento sem itens). */
  opcoes: OpcoesDePagamento | null
  parcelasCombinadas: number | null
  /** Venda já fechada: o bloco mostra só a condição fechada, sem alternativas. */
  condicaoFechada?: boolean
  condicoes: { rotulo: string; texto: string }[]
  validadeDias: number
  observacoes: string[]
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
export function especificacaoDoItem(p: {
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

export function FolhaOrcamento({ d }: { d: DadosDaFolha }) {
  const { produtos, resumo } = d
  return (
    <div className="orc-folha" data-pagina="orcamento">
      <EncaixarNaFolha />
      {/* Tudo dentro de `data-encaixe`: é o bloco que encolhe se passar do A4. */}
      <div data-encaixe>
        {/* Cabeçalho */}
        <header style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8mm' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/toledo-logo.png" alt="Toledo Metais" style={{ height: '13mm', width: 'auto', display: 'block' }} />
          <div style={{ textAlign: 'right' }}>
            {/* ⚠️ PEDIDO NÃO É PROPOSTA. Proposta é oferta — o cliente ainda
                pode recusar. Depois de liberado a fábrica já está produzindo, e
                mandar um papel escrito "proposta" reabre uma negociação que já
                fechou (Rodrigo, 05/08/2026). */}
            <div style={{ fontSize: '20pt', fontWeight: 800, color: VERDE, lineHeight: 1.1 }}>
              {d.ehPedido ? 'PEDIDO' : 'PROPOSTA COMERCIAL'}
            </div>
            {d.numeroDoc && (
              <div style={{ fontSize: '13pt', fontWeight: 800, color: '#111', marginTop: '1mm', letterSpacing: '0.3px' }}>
                {d.numeroDoc}
              </div>
            )}
            <div style={{ fontSize: '10pt', color: CINZA, marginTop: '1mm' }}>Emitida em {d.emitidaEm}</div>
            {/* Validade é coisa de PROPOSTA. Num pedido já fechado, uma data
                de expiração na cara do cliente sugere que a venda pode cair —
                e a fábrica já está produzindo. */}
            {d.validaAte && <div style={{ fontSize: '10pt', color: CINZA }}>Válida até {d.validaAte}</div>}
          </div>
        </header>

        <div style={{ borderTop: `2px solid ${VERDE}`, margin: '3mm 0' }} />

        {/* Cliente — compacto: o atendimento vai na linha do contato (eram 26 mm
            para três linhas curtas, medidos no PDF de 14/09/2026). */}
        <section>
          <div style={{ fontSize: '9.5pt', textTransform: 'uppercase', letterSpacing: '.04em', color: CINZA }}>Cliente</div>
          <div style={{ fontSize: '13pt', fontWeight: 700, marginTop: '0.5mm' }}>{d.cliente.nome}</div>
          <div style={{ fontSize: '10pt', color: CINZA, marginTop: '0.5mm' }}>
            {d.cliente.detalhe}
            {d.atendimento && (
              <>
                {'  ·  '}Atendimento: <strong style={{ color: '#14181a' }}>{d.atendimento}</strong>
              </>
            )}
          </div>
        </section>

        {/* Itens */}
        <section style={{ marginTop: '4mm' }}>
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
                        {p.produtoNome ? nomeComModelo(p.produtoNome, p.maquina) : (p.descricao ?? 'Produto')}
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
                        <div style={{ fontSize: '10pt', color: CINZA, marginTop: '0.5mm' }}>{especificacaoDoItem(p)}</div>
                      )}
                      {p.acabamento && <div style={{ fontSize: '10pt', color: CINZA, marginTop: '0.5mm' }}>{p.acabamento}</div>}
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
                    <td style={{ textAlign: 'right' }}>{numero(p.quantidade_m)}</td>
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
        {d.perfis.length > 0 && (
          <section style={{ marginTop: '3mm', paddingBottom: '2mm', borderBottom: '0.2mm solid #e5e7eb' }}>
            <h2 style={{ fontSize: '10pt', fontWeight: 800, letterSpacing: '0.4px', color: CINZA, margin: '0 0 1.5mm' }}>
              ESPECIFICAÇÃO DO PERFIL
            </h2>
            {/* Um perfil: nome à esquerda, desenho à direita. Dois ou mais: lado a
                lado, empilhados — um embaixo do outro somava 80 mm e jogava o
                rodapé para outra folha. */}
            {d.perfis.length === 1 ? (
              <BlocoPerfil perfil={d.perfis[0].perfil} imagemSrc={d.perfis[0].imagemSrc} />
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: '8mm', rowGap: '3mm' }}>
                {d.perfis.map(({ perfil, imagemSrc }) => (
                  <BlocoPerfil key={perfil.maquina} perfil={perfil} imagemSrc={imagemSrc} empilhado alturaMaxMm={26} />
                ))}
              </div>
            )}
            <p style={{ fontSize: '8pt', color: CINZA, margin: '1.5mm 0 0' }}>
              Medidas em milímetros. Desenho ilustrativo do perfil — as cotas são as da norma.
            </p>
          </section>
        )}

        {/* Total */}
        <section style={{ marginTop: '4mm', display: 'flex', justifyContent: d.opcoes ? 'space-between' : 'flex-end', gap: '8mm' }}>
          {d.opcoes && <EntradaESaldo opcoes={d.opcoes} />}
          <div style={{ minWidth: '78mm' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11pt', color: CINZA }}>
              <span>Metragem total</span>
              <span>{numero(d.metrosTotal)} m</span>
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
              {/* "À VISTA" quando o papel também oferece cartão: o total é o preço
                  sem juro, e as faixas abaixo dizem quanto custa parcelar.
                  ⚠️ O TOTAL CONTINUA SENDO O DA VENDA. O juro é condição de
                  pagamento; `toledo_pedidos.valor_total` alimenta receita, CMV e a
                  base da nota, e não muda por causa da forma de pagamento. */}
              <span style={{ fontSize: '12pt', fontWeight: 700 }}>
                {d.opcoes && d.opcoes.cartao.length > 0 ? 'TOTAL À VISTA' : 'TOTAL'}
              </span>
              <span style={{ fontSize: '20pt', fontWeight: 800, color: VERDE }}>{reais(resumo.total)}</span>
            </div>
          </div>
        </section>

        {/* 🔴 AS OPÇÕES DE PAGAMENTO, EM TODO ORÇAMENTO (Rodrigo, 14/09/2026):
            entrada (30% por padrão), o saldo em cada faixa do cartão e à vista no
            PIX. Substitui o bloco que só aparecia com uma condição de cartão já
            combinada — a condição combinada agora é destacada entre as faixas. */}
        {d.opcoes && <BlocoPagamento opcoes={d.opcoes} parcelasCombinadas={d.parcelasCombinadas} fechada={d.condicaoFechada} />}

        {/* Condição e forma de pagamento — o pedido literal do Kaique */}
        <section style={{ marginTop: '4mm' }}>
          <div style={{ fontSize: '9.5pt', textTransform: 'uppercase', letterSpacing: '.04em', color: CINZA }}>Condições</div>
          {/* As condições vêm do CADASTRO (padrão da empresa), com o que a
              vendedora tiver ajustado neste orçamento por cima — domain/
              condicoes-orcamento. Antes eram texto fixo no código, então
              mudar "prazo de entrega" exigia deploy. */}
          {/* Duas colunas: em uma, as quatro linhas empurravam o rodapé para uma
              terceira folha no orçamento completo. */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: '6mm', rowGap: '1mm', fontSize: '9.5pt', lineHeight: 1.4, marginTop: '1mm' }}>
            {d.condicoes.map((c) => (
              <div key={c.rotulo}>
                <strong>{c.rotulo}:</strong> {c.texto}
              </div>
            ))}
            {!d.ehPedido && (
              <div>
                <strong>Validade desta proposta:</strong> {d.validadeDias} dias.
              </div>
            )}
          </div>
        </section>

        {/* OBSERVAÇÕES — o recado da vendedora para ESTE cliente (Rodrigo,
            05/08/2026). Bloco próprio, depois das condições: acrescenta, não
            substitui. `white-space: pre-line` preserva a quebra de linha que
            ela digitou — texto de obra vem em lista, não em parágrafo. */}
        {d.observacoes.length > 0 && (
          <section style={{ marginTop: '4mm' }}>
            <div style={{ fontSize: '9.5pt', textTransform: 'uppercase', letterSpacing: '.04em', color: CINZA }}>Observações</div>
            <div style={{ fontSize: '11pt', lineHeight: 1.6, marginTop: '1.5mm', whiteSpace: 'pre-line' }}>{d.observacoes.join('\n')}</div>
          </section>
        )}

        <div style={{ borderTop: '1px solid #e6e9eb', margin: '4mm 0 2mm' }} />
        <p style={{ fontSize: '8.5pt', color: CINZA, lineHeight: 1.4, margin: 0 }}>
          Os valores acima são por metro linear de telha e variam conforme a metragem total do pedido. Medidas e acabamentos
          conforme especificado. Este documento não é documento fiscal.
        </p>
      </div>
    </div>
  )
}
