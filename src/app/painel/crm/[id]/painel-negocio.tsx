'use client'

// Ações do detalhe do negócio (Client Component — precisa de interação e refresh).
// Barra de etapa (mover no funil + marcar perdido com motivo), formulário de
// atividade/tarefa e a timeline com checkbox de conclusão. Toda mutação passa
// pelas server actions de ../actions.ts (exigirPapel/auditar no topo delas).
// Só importa domínio PURO (crm/kanban) — nada de @/lib/data ou ../shared (server).

import { useEffect, useId, useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Btn, Card, Input, Label, Select, Textarea, Vazio, cls } from '@/components/ui'
import { Aviso } from '@/components/aviso'
import { ItemLigacao, type LigacaoTimeline } from './item-ligacao'
import {
  COLUNAS_FUNIL,
  MOTIVOS_PERDA,
  podeMoverEtapa,
  rotuloEtapa,
  statusTarefa,
  dataCurta,
  subtotalProdutoCRM,
  somaSubtotais,
  type EtapaFunil,
  type MotivoPerda,
} from '@/domain/crm'
import { fmtDataHoraSP } from '@/domain/kanban'
import { textoDosLotes } from '@/domain/medidas-texto'
import { COMPRIMENTO_MAX_M, comprimentoTotal, fmtComprimento, motivoDoComprimento, validarComprimento } from '@/domain/area'
import { textoQuantidade, validarQuantidadePecas, type UnidadeVenda } from '@/domain/unidade-de-venda'
import { facesPintaveis, motivoBloqueio, type CorBobina } from '@/domain/eletrostatica'
import {
  TIPOS_TELHA,
  chaveDaEspessuraNominal,
  composicaoDaTelha,
  corNaturalPadrao,
  facesPintaveisDoTipo,
  nomeDoProduto,
  opcoesDaVenda,
  tipoPorId,
  type CoresPintura,
  type InsumoCadastrado,
} from '@/domain/composicao-telha'
import { precoCalculado, type Margens, type OrigemPreco } from '@/domain/margem'
import { precoPraticado } from '@/domain/desconto-orcamento'
import { validarFechamento } from '@/domain/fechamento-venda'
import { FORMAS, type FormaPagamento } from '@/domain/forma-pagamento'
import { AVISO_CARTAO_SEM_PAPEL, ENTRADA_PADRAO_PCT, cartaoAceitaTabela } from '@/domain/taxa-cartao'
import { CamposCartao } from '@/app/painel/crm/campos-cartao'
import { somarCustoCongelado, somarPrecoCheio } from '@/domain/margem-do-cartao'

/**
 * O MOTOR DE PREÇO POR INSUMO, do jeito que chega no client.
 *
 * Tudo objeto puro para atravessar a fronteira server→client. Enquanto `origem`
 * for MATRIZ nada disto é usado para precificar — vem junto porque a chave pode
 * virar entre um render e outro, e recarregar a página inteira só para trocar a
 * fonte do preço seria pior.
 */
export interface MotorInsumos {
  origem: OrigemPreco
  insumos: InsumoCadastrado[]
  /** Perfis ativos — o que existe de máquina define o que dá para vender. */
  maquinas: string[]
  pinturas: CoresPintura[]
  margens: Margens
}
import {
  ROTULO_FAIXA,
  adicionalEletrostaticoPorMetro,
  precoComPintura,
  precoNaFaixa,
  rotuloTipoTelha,
  linhasEletrostatica,
  precoDoItem,
  validarPrecoPraticado,
  type LinhaMatriz,
} from '@/domain/precificacao'
import {
  moverEtapa,
  adicionarAtividade,
  alternarTarefa,
  editarTarefa,
  excluirTarefa,
  adicionarProdutoNegocio,
  editarProdutoNegocio,
  removerProdutoNegocio,
  definirTabelaPrecoNegocio,
  editarNegocio,
} from '@/app/painel/crm/actions'
import {
  ROTULO_CURTO_TABELA,
  ROTULO_TABELA,
  avisoSemPreco,
  baseNaTabela,
  tabelaDe,
  type TabelaPreco,
} from '@/domain/tabela-preco'
import type { NovaAtividadePayload, MedidaNegocio } from '@/app/painel/crm/tipos'

// Formatação de R$ no client (helper local — sem importar server-only utils).
const NUM_BR = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
function reais(n: number): string {
  return `R$ ${NUM_BR.format(Number.isFinite(n) ? n : 0)}`
}
// Marcador do Select para "item fora do catálogo" (descrição livre).
const ITEM_LIVRE = '__livre__'

/**
 * Resumo das medidas no card do produto.
 *
 * 🔴 A MESMA FRASE DO ORÇAMENTO (24/08/2026). Antes eram duas implementações do
 * mesmo texto com formatos diferentes — o PDF escrevia `6 × 7,00 m`, aqui saía
 * `6×7,00m` — e a pingadeira era "c/ pingadeira" lá e "c/ ping." aqui. Frase
 * duplicada deriva sozinha: a barra teria sido trocada num e esquecida no
 * outro. Agora só existe em `domain/medidas-texto`.
 */
function resumoMedidas(medidas: MedidaNegocio[]): string {
  return textoDosLotes(medidas)
}

export interface AtividadeView {
  id: string
  tipo: string
  texto: string | null
  dataTarefa: string | null
  concluida: boolean
  concluidaEm: string | null
  autor: string | null
  ts: string
}

interface NegocioResumo {
  id: string
  etapa: EtapaFunil
  temPedido: boolean
  /** Liberado pelo financeiro — é ISTO que trava o funil, não a existência do documento. */
  pedidoLiberado: boolean
  origem: string | null
  cidade: string | null
  contatoNome: string | null
  contatoTelefone: string | null
  clienteNome: string | null
  clienteTelefone: string | null
  valorEstimado: number | null
  previsaoFechamento: string | null
  /** COM PAPEL (true) × SEM PAPEL (false) — qual tabela da planilha precifica. */
  comNf: boolean
  /**
   * A condição de cartão JÁ DEFINIDA no orçamento (Rodrigo, 31/08/2026).
   *
   * 🔴 O Ganho CONFIRMA o que foi combinado, não pergunta de novo. Dois
   * controles para a mesma condição divergem no dia em que alguém mexe num só —
   * e aí o link enviado ao cliente não bate com o que o financeiro espera.
   */
  /** `tabela_preco` do banco (migration 068). Nulo cai no `comNf`. */
  tabelaPreco: string | null
  cartaoParcelas: number | null
  entradaCombinada: number | null
  /** A entrada da proposta em % — o Ganho no cartão sem condição combinada nasce com ela. */
  entradaPctProposta?: number
}

/** Produto anexado ao negócio (view client — espelha ProdutoNegocioRow do shared). */
export interface ProdutoNegocioView {
  id: string
  produto_id: string | null
  produtoNome: string | null
  descricao: string | null
  acabamento: string | null
  medidas: MedidaNegocio[]
  /** Metros lineares; em peça (`unidade = 'UN'`), a quantidade de PEÇAS. */
  quantidade_m: number
  /** 'UN' = parafuso, cumieira (15/09/2026). Ausente em registro antigo = metro. */
  unidade?: UnidadeVenda
  preco_metro: number | null
  desconto_pct: number
  subtotal: number
  /** Preço de TABELA congelado — a régua do desconto. `null` em item livre. */
  preco_cheio: number | null
  /** Custo congelado por metro (migration 063). `null` = item anterior a ela. */
  custo_liquido_m: number | null
  /**
   * 🔴 A CASCATA INTEIRA, para a EDIÇÃO conseguir se resemear.
   *
   * Sem estes campos, reabrir "Editar produto" trazia o formulário EM BRANCO:
   * nenhum perfil marcado, sem EPS, sem cor, sem pintura. E como os 4 produtos
   * ativos têm `matriz_maquina` nulo, o payload saía sem máquina e a action
   * recusava com "não consegui identificar o modelo". Na prática, item lançado
   * não podia mais ser corrigido — só apagado e refeito.
   */
  tipo_telha: string | null
  maquina: string | null
  espessura_mm: number | null
  cor_interna: string | null
  cor_externa: string | null
  eletrostatica_superior: string | null
  eletrostatica_inferior: string | null
}

/** Item do catálogo com o preço vigente hoje (view client — espelha CatalogoProdutoCRM). */
export interface CatalogoProdutoView {
  id: string
  nome: string
  tipo: string
  precoM2: number | null
  larguraUtilM: number
  /** Linha da matriz de preço que este produto É — define modelo e perfil. */
  matrizTipo: string | null
  matrizMaquina: string | null
  /** 'UN' = peça por unidade (parafuso, cumieira). Ausente = telha em metro. */
  unidadeVenda?: UnidadeVenda
  /** Preço final por peça (parafuso). `null` na cumieira, que sai do metro da Telha Simples. */
  precoUnitario?: number | null
}

interface Props {
  negocio: NegocioResumo
  produtos: ProdutoNegocioView[]
  catalogo: CatalogoProdutoView[]
  matriz: LinhaMatriz[]
  /** Insumos + margens + a chave de onde o preço vem (migration 047). */
  motor: MotorInsumos
  eletrostaticas: { nome: string; preco_m2: number }[]
  /** Cores de bobina com o tipo — libera eletrostática só em chapa NATURAL. */
  coresBobina: CorBobina[]
  atividades: AtividadeView[]
  /** Ligações do negócio — entram na MESMA timeline das atividades. */
  ligacoes: LigacaoTimeline[]
  hoje: string
}

type TipoAtividade = NovaAtividadePayload['tipo']

// ── Ícones (inline SVG, sem lib — mesmo padrão do board do PCP) ──────────────

function Icone({ d, className }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={cls('h-4 w-4 shrink-0', className)}>
      <path d={d} />
    </svg>
  )
}

const ICONE = {
  nota: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z',
  telefone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3-8.6A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8.1 9.6a16 16 0 0 0 6 6l1.1-1.1a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
  tarefa: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  documento: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 13h6M9 17h6',
  chat: 'M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-4-.9L3 21l1.9-5a8.4 8.4 0 0 1-.9-4 8.5 8.5 0 0 1 8.5-8.5A8.4 8.4 0 0 1 21 11.5z',
  mapa: 'M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  ponto: 'M12 12h.01',
  relogio: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  alerta: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  fechar: 'M18 6 6 18M6 6l12 12',
  cadeado: 'M19 11H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2zM7 11V7a5 5 0 0 1 10 0v4',
} as const

const TIPO_ATIV: Record<string, { rotulo: string; icone: string; cor: string }> = {
  NOTA: { rotulo: 'Nota', icone: ICONE.nota, cor: 'text-slate-500 bg-slate-100' },
  LIGACAO: { rotulo: 'Ligação', icone: ICONE.telefone, cor: 'text-blue-600 bg-blue-100' },
  TAREFA: { rotulo: 'Tarefa', icone: ICONE.tarefa, cor: 'text-verde-escuro bg-verde-claro' },
  ORCAMENTO_ENVIADO: { rotulo: 'Orçamento enviado', icone: ICONE.documento, cor: 'text-amber-700 bg-amber-100' },
  WHATSAPP: { rotulo: 'WhatsApp', icone: ICONE.chat, cor: 'text-green-700 bg-green-100' },
  VISITA: { rotulo: 'Visita', icone: ICONE.mapa, cor: 'text-purple-600 bg-purple-100' },
  OUTRO: { rotulo: 'Outro', icone: ICONE.ponto, cor: 'text-slate-400 bg-slate-100' },
}

const TIPOS_ATIVIDADE: TipoAtividade[] = ['NOTA', 'LIGACAO', 'WHATSAPP', 'VISITA', 'ORCAMENTO_ENVIADO', 'TAREFA', 'OUTRO']

const STATUS_TAREFA = {
  HOJE: { rotulo: 'Para hoje', classe: 'text-amber-700 bg-amber-100' },
  ATRASADA: { rotulo: 'Atrasada', classe: 'text-red-700 bg-red-100' },
  FUTURA: { rotulo: 'Agendada', classe: 'text-blue-700 bg-blue-100' },
} as const

// ── Componente ───────────────────────────────────────────────────────────────

export function PainelNegocio({ negocio, produtos, catalogo, matriz, motor, eletrostaticas, coresBobina, atividades, ligacoes, hoje }: Props) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)
  const [perdendo, setPerdendo] = useState(false)
  const [ganhando, setGanhando] = useState(false)
  const [editando, setEditando] = useState<AtividadeView | null>(null)
  const [editandoNegocio, setEditandoNegocio] = useState(false)
  const [editandoProduto, setEditandoProduto] = useState<ProdutoNegocioView | null>(null)

  // Liberado para produção = venda fechada: itens e preços param de ser
  // editáveis. Ver `domain/venda-travada`. O servidor recusa de qualquer jeito;
  // isto aqui é a tela deixando de oferecer o que seria recusado.
  const vendaTrancada = negocio.pedidoLiberado
  const temProdutos = produtos.length > 0
  const totalProdutos = somaSubtotais(produtos.map((p) => p.subtotal))
  const nomeDoContato = negocio.clienteNome ?? negocio.contatoNome ?? null

  // Tabela de preço deste orçamento (planilha do Kaique tem as duas colunas).
  // Vem antes da pré-checagem do Ganho, que a exige: cartão é sempre com papel.
  const tabela = tabelaDe(negocio.comNf, negocio.tabelaPreco)

  // Pré-checagem do botão Ganho: mesma regra do servidor (validarFechamento),
  // só a parte do orçamento — forma/entrada neutras aqui só pra isolar essa
  // checagem; quem decide com os dados reais é o modal.
  const validacaoOrcamento = validarFechamento({
    forma_pagamento: 'x',
    entrada_valor: 0,
    valor_total: negocio.temPedido ? negocio.valorEstimado : null,
    tabela,
  })
  const bloqueioGanho = validacaoOrcamento.ok ? null : validacaoOrcamento.motivo
  // A terceira tabela só existe se o Kaique tiver preenchido os três markups.
  const temRevenda = motor.margens.revenda != null

  function aplicar(fn: () => Promise<{ ok: boolean; texto: string }>) {
    iniciar(async () => {
      const r = await fn()
      setMsg(r)
      if (r.ok) router.refresh()
    })
  }

  function mover(para: EtapaFunil, motivo?: MotivoPerda, obs?: string) {
    aplicar(async () => {
      const r = await moverEtapa({ negocio_id: negocio.id, para, motivo_perda: motivo ?? null, motivo_perda_obs: obs ?? null })
      return { ok: r.ok, texto: r.msg }
    })
  }

  /**
   * Confirma o Ganho com forma de pagamento + entrada (o servidor exige os dois
   * — validarFechamento), e o parcelamento quando a forma é cartão.
   *
   * ⚠️ Sobe só a ESCOLHA do parcelamento. A taxa e o valor do link o servidor
   * recalcula da tabela da operadora, em `moverEtapa`.
   */
  function ganhar(forma: FormaPagamento, entrada: number, parcelas: number | null) {
    aplicar(async () => {
      const r = await moverEtapa({
        negocio_id: negocio.id,
        para: 'VENDIDO',
        forma_pagamento: forma,
        entrada_valor: entrada,
        cartao_parcelas: parcelas,
      })
      return { ok: r.ok, texto: r.msg }
    })
  }

  function alternar(atividadeId: string) {
    aplicar(async () => {
      const r = await alternarTarefa(atividadeId)
      return { ok: r.ok, texto: r.msg }
    })
  }

  function excluir(atividadeId: string) {
    aplicar(async () => {
      const r = await excluirTarefa(atividadeId)
      return { ok: r.ok, texto: r.msg }
    })
  }

  function salvarEdicao(texto: string, data: string) {
    if (!editando) return
    const id = editando.id
    setEditando(null)
    aplicar(async () => {
      const r = await editarTarefa({ atividade_id: id, texto, data_tarefa: data })
      return { ok: r.ok, texto: r.msg }
    })
  }

  function adicionarProduto(
    entrada: {
      produto_id: string | null
      descricao: string | null
      acabamento: string | null
      medidas: MedidaNegocio[]
      preco_metro: number | null
      desconto_pct: number
      tipo_telha: string | null
      maquina: string | null
      espessura_mm: number | null
      cor_interna: string | null
      cor_externa: string | null
      eletrostatica_superior: string | null
      eletrostatica_inferior: string | null
      quantidade_pecas: number | null
    },
    aoSucesso: () => void,
  ) {
    aplicar(async () => {
      const r = await adicionarProdutoNegocio({ negocio_id: negocio.id, ...entrada })
      if (r.ok) {
        aoSucesso()
        return { ok: true, texto: 'Produto adicionado.' }
      }
      return { ok: false, texto: r.erro }
    })
  }

  function removerProduto(produtoNegocioId: string) {
    aplicar(async () => {
      const r = await removerProdutoNegocio(negocio.id, produtoNegocioId)
      return { ok: r.ok, texto: r.msg }
    })
  }

  /**
   * COM PAPEL ↔ SEM PAPEL. A action reprecifica os produtos já anexados e conta
   * o que não deu — o texto vem pronto de lá, porque só o servidor sabe quantos
   * itens existiam e quais tinham preço na tabela nova.
   */
  function trocarTabela(nova: TabelaPreco) {
    if (nova === tabela) return
    aplicar(async () => {
      const r = await definirTabelaPrecoNegocio(negocio.id, nova)
      return r.ok
        ? { ok: true, texto: r.aviso ?? `Tabela: ${ROTULO_TABELA[nova]}.` }
        : { ok: false, texto: r.erro }
    })
  }

  function salvarEdicaoProduto(
    id: string,
    entrada: {
      produto_id: string | null
      descricao: string | null
      acabamento: string | null
      medidas: MedidaNegocio[]
      preco_metro: number | null
      desconto_pct: number
      tipo_telha: string | null
      maquina: string | null
      espessura_mm: number | null
      cor_interna: string | null
      cor_externa: string | null
      eletrostatica_superior: string | null
      eletrostatica_inferior: string | null
      quantidade_pecas: number | null
    },
    aoSucesso: () => void,
  ) {
    aplicar(async () => {
      const r = await editarProdutoNegocio(id, { negocio_id: negocio.id, ...entrada })
      if (r.ok) {
        setEditandoProduto(null)
        aoSucesso()
        return { ok: true, texto: 'Produto atualizado.' }
      }
      return { ok: false, texto: r.erro }
    })
  }

  function salvarNegocio(dados: {
    origem: string | null
    cidade: string | null
    contato_nome: string | null
    contato_telefone: string | null
    valor_estimado: number | null
    previsao_fechamento: string | null
  }) {
    setEditandoNegocio(false)
    aplicar(async () => {
      const r = await editarNegocio({ negocio_id: negocio.id, ...dados })
      return { ok: r.ok, texto: r.msg }
    })
  }

  return (
    <div className="space-y-6">
      {/* Pop-up flutuante, não faixa: a faixa empurrava o formulário para baixo
          e o botão recém-clicado saía do lugar (Rodrigo, 04/08). */}
      <Aviso msg={msg} aoFechar={() => setMsg(null)} />

      {/* Editar os dados comerciais do negócio (abre o Modal local) */}
      <div className="flex justify-end">
        <Btn type="button" variante="secundario" disabled={pendente} onClick={() => setEditandoNegocio(true)}>
          Editar dados
        </Btn>
      </div>

      {/* Barra de etapa */}
      <Card className="p-4">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">Etapa do funil</h2>
        {negocio.pedidoLiberado && (
          <p className="mb-3 flex items-center gap-1.5 text-sm font-medium text-verde-escuro">
            <Icone d={ICONE.cadeado} className="h-4 w-4" />
            Venda fechada e virou pedido — o funil fica travado.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {COLUNAS_FUNIL.map((alvo) => {
            const atual = negocio.etapa === alvo
            const regra = podeMoverEtapa(negocio.etapa, alvo, negocio.pedidoLiberado)
            // 🔴 GANHO ABRE O MODAL DE FECHAMENTO (Rodrigo, 11/08/2026) — o
            // servidor exige forma de pagamento + entrada (validarFechamento).
            // Sem orçamento com valor nem adianta abrir o modal: o botão já
            // nasce desabilitado, com o aviso logo abaixo explicando o porquê.
            const desabilitado =
              pendente || atual || !regra.ok || (alvo === 'VENDIDO' && bloqueioGanho != null)
            const onEtapa = alvo === 'VENDIDO' ? () => setGanhando(true) : () => mover(alvo)
            return (
              <button
                key={alvo}
                type="button"
                disabled={desabilitado}
                onClick={onEtapa}
                className={cls(
                  'rounded-lg px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40',
                  atual
                    ? 'bg-grafite text-white'
                    : alvo === 'VENDIDO'
                      ? 'bg-verde text-white hover:bg-verde-escuro disabled:opacity-40'
                      : 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50',
                )}
              >
                {atual ? '● ' : ''}
                {rotuloEtapa(alvo)}
              </button>
            )
          })}
          <button
            type="button"
            disabled={pendente || negocio.etapa === 'PERDIDO' || negocio.pedidoLiberado}
            onClick={() => setPerdendo(true)}
            className="rounded-lg border border-red-300 bg-white px-3 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {negocio.etapa === 'PERDIDO' ? '● Perdido' : 'Marcar perdido'}
          </button>
        </div>
        {negocio.etapa === 'PERDIDO' && !negocio.pedidoLiberado && (
          <p className="mt-3 text-xs text-gray-500">Para reabrir, escolha uma etapa acima.</p>
        )}
        {/* Mesmo aviso do servidor (validarFechamento), antecipado: sem isto a
            vendedora só descobre que falta orçamento depois de tentar Ganho. */}
        {bloqueioGanho && negocio.etapa !== 'VENDIDO' && negocio.etapa !== 'PERDIDO' && (
          <p className="mt-3 text-xs font-medium text-amber-600">{bloqueioGanho}</p>
        )}
      </Card>

      {/* Produtos do negócio — compõem o valor estimado (soma dos subtotais) */}
      <Card className="p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">Produtos do negócio</h2>
          <div className="flex items-center gap-3">
            {/* Orçamento COM valores para mandar ao cliente (mapa mental 2.5).
                Único impresso do sistema que mostra preço. */}
            {produtos.length > 0 && (
              <a
                href={`/orcamento/${negocio.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-verde/40 bg-verde/10 px-3 py-1.5 text-xs font-bold text-verde-escuro transition hover:bg-verde/20"
              >
                Gerar {negocio.temPedido ? 'pedido' : 'orçamento'} (PDF)
              </a>
            )}
            <span className="text-sm font-bold text-grafite">
              Total: <span className="text-verde-escuro">{reais(totalProdutos)}</span>
            </span>
          </div>
        </div>

        {/* SELETOR DA TABELA — antes do produto, porque MUDA O PREÇO de tudo
            que vem depois: são duas colunas diferentes da planilha, não um
            desconto. Fica no negócio inteiro, não por item: meio pedido com
            papel é coisa que não existe.

            ⚠️ DISCRETO DE PROPÓSITO (Rodrigo, 05/08/2026: "isso precisa ficar
            mais sutil… e tirar o escrito de nota fiscal"). A caixa cinza, o
            texto explicativo e o aviso de reprecificação saíram: era um bloco
            gritando numa escolha que, na maioria dos orçamentos, nem se toca.
            O que se perdeu em texto está no `title` — a informação continua a
            um passar de mouse, sem ocupar a tela toda hora. */}
        {/* 🔴 VENDA LIBERADA NÃO SE REESCREVE (24/08/2026).
            "Os que foram vendidos hoje têm que ficar no sistema tudo certinho e
            amarrado que foi vendido a cem. No sistema deles, mudavam o valor de
            um insumo e todas as vendas anteriores mudavam junto."

            O servidor recusa de qualquer jeito (`travaDaVenda` em
            `crm/actions.ts`); aqui a tela para de OFERECER o que vai ser
            recusado — e diz por quê, no lugar de deixar a pessoa descobrir com
            um erro depois de preencher o formulário. */}
        {/* ⚠️ MESMA LINGUAGEM DO AVISO DA ETAPA, logo acima nesta tela: cadeado
            + verde-escuro, sem caixa. A primeira versão era um bloco âmbar, e o
            resultado era a tela dizendo "Venda fechada" duas vezes em dois
            desenhos diferentes — o leitor lê como dois problemas. Um estado, uma
            aparência; o que muda é só a CONSEQUÊNCIA que cada linha explica:
            lá o funil não anda, aqui o preço não muda. */}
        {vendaTrancada && (
          <p className="mb-3 flex items-start gap-1.5 text-sm font-medium text-verde-escuro">
            <Icone d={ICONE.cadeado} className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Itens e preços travados — ficam como foram vendidos, mesmo que o custo mude depois. Para corrigir, fale
              com o financeiro.
            </span>
          </p>
        )}

        <div className="mb-4 flex items-center gap-2.5">
          <span className="text-[11px] font-semibold text-gray-400">Selecione a Tabela</span>
          <div className="inline-flex overflow-hidden rounded-lg border border-gray-200">
            {/* ⚠️ REVENDA SÓ APARECE QUANDO CONFIGURADA. Um botão que existe e
                recusa ao ser clicado ensina a vendedora a desconfiar da tela;
                ausente, ela pergunta — e a resposta é "o Kaique precisa
                preencher as margens". A action tem a mesma guarda, para o caso
                de a escolha chegar por outro caminho. */}
            {(temRevenda ? (['COM_NF', 'SEM_NF', 'REVENDA'] as const) : (['COM_NF', 'SEM_NF'] as const)).map((t) => (
              <button
                key={t}
                type="button"
                disabled={pendente || vendaTrancada}
                onClick={() => trocarTabela(t)}
                aria-pressed={tabela === t}
                title={
                  (t === 'COM_NF'
                    ? 'Tabela de valor maior'
                    : t === 'REVENDA'
                      ? 'Tabela de quem revende'
                      : 'Tabela de valor menor') +
                  (temProdutos ? ` · trocar reprecifica os ${produtos.length} produto(s) abaixo` : '')
                }
                className={cls(
                  'px-3 py-1 text-[11px] font-semibold transition disabled:opacity-50',
                  tabela === t ? 'bg-gray-700 text-white' : 'bg-white text-gray-400 hover:text-gray-600',
                )}
              >
                {ROTULO_CURTO_TABELA[t]}
              </button>
            ))}
          </div>
        </div>

        {produtos.length === 0 ? (
          <Vazio msg="Nenhum produto anexado. Adicione abaixo para compor o valor do negócio." />
        ) : (
          <ul className="mb-4 divide-y divide-gray-100">
            {produtos.map((p) => (
              <li key={p.id} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-gray-800">
                    {p.produtoNome ?? p.descricao ?? 'Item'}
                    {p.acabamento ? <span className="font-normal text-gray-500"> · {p.acabamento}</span> : null}
                  </p>
                  {p.medidas.length > 0 && <p className="mt-0.5 text-xs text-gray-600">{resumoMedidas(p.medidas)}</p>}
                  <p className="mt-0.5 text-xs text-gray-500">
                    {/* Peça é "12 un × R$ 1,30/un", não "12,00 m" (15/09/2026). */}
                    {textoQuantidade(p.quantidade_m, p.unidade)} × {p.preco_metro != null ? reais(p.preco_metro) : '—'}/{p.unidade === 'UN' ? 'un' : 'm'}
                    {p.desconto_pct > 0 ? ` · ${NUM_BR.format(p.desconto_pct)}% desc.` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="text-sm font-semibold text-gray-800">{reais(p.subtotal)}</span>
                  <button
                    type="button"
                    disabled={pendente || vendaTrancada}
                    title={vendaTrancada ? 'Venda liberada — o item não muda mais' : undefined}
                    onClick={() => setEditandoProduto(p)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 transition hover:text-verde-escuro disabled:opacity-50"
                  >
                    <Icone d={ICONE.nota} className="h-3.5 w-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    disabled={pendente || vendaTrancada}
                    title={vendaTrancada ? 'Venda liberada — o item não muda mais' : undefined}
                    onClick={() => {
                      if (window.confirm('Remover este produto do negócio?')) removerProduto(p.id)
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-gray-400 transition hover:text-red-600 disabled:opacity-50"
                  >
                    <Icone d={ICONE.fechar} className="h-3.5 w-3.5" />
                    Remover
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {!vendaTrancada && (
          <FormProduto catalogo={catalogo} matriz={matriz} motor={motor} eletrostaticas={eletrostaticas} coresBobina={coresBobina} pendente={pendente} tabela={tabela} onAdicionar={adicionarProduto} />
        )}
      </Card>

      {/* Registrar atividade */}
      <FormAtividade
        negocioId={negocio.id}
        pendente={pendente}
        onEnviar={(payload, sucesso) =>
          iniciar(async () => {
            const r = await adicionarAtividade(payload)
            if (r.ok) {
              setMsg({ ok: true, texto: 'Atividade registrada.' })
              sucesso()
              router.refresh()
            } else {
              setMsg({ ok: false, texto: r.erro })
            }
          })
        }
      />

      {/* CHAMADAS e TAREFAS em cards SEPARADOS (Rodrigo, 07/08/2026).
          São duas leituras diferentes: "consegui falar com ele?" e "o que
          tenho pra fazer?". Misturadas, a pergunta que se quer responder fica
          escondida no meio da outra — e quem procura uma gravação tem que
          passar por dez tarefas. */}
      {ligacoes.length > 0 && (
        <Card className="p-4">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">
            Chamadas <span className="ml-1 font-normal normal-case text-gray-400">({ligacoes.length})</span>
          </h2>
          <ol className="space-y-0">
            {ligacoes.map((l) => (
              <ItemLigacao key={l.id} l={l} hoje={hoje} contato={nomeDoContato} />
            ))}
          </ol>
        </Card>
      )}

      {/* Histórico do negócio: notas, tarefas e mudanças de etapa. */}
      <Card className="p-4">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">Tarefas e histórico</h2>
        {atividades.length === 0 ? (
          <Vazio msg="Nenhuma atividade ainda." />
        ) : (
          <ol className="space-y-4">
            {atividades.map((a) => (
              <ItemTimeline
                key={a.id}
                ativ={a}
                hoje={hoje}
                pendente={pendente}
                onAlternar={alternar}
                onEditar={setEditando}
                onExcluir={excluir}
              />
            ))}
          </ol>
        )}
      </Card>

      {perdendo && (
        <ModalPerda
          pendente={pendente}
          onFechar={() => setPerdendo(false)}
          onConfirmar={(motivo, obs) => {
            setPerdendo(false)
            mover('PERDIDO', motivo, obs)
          }}
        />
      )}

      {ganhando && (
        <ModalGanho
          total={negocio.valorEstimado ?? 0}
          tabela={tabela}
          produtos={produtos}
          condicaoDoOrcamento={{ parcelas: negocio.cartaoParcelas, entrada: negocio.entradaCombinada, entradaPctProposta: negocio.entradaPctProposta }}
          pendente={pendente}
          onFechar={() => setGanhando(false)}
          onConfirmar={(forma, entrada, parcelas) => {
            setGanhando(false)
            ganhar(forma, entrada, parcelas)
          }}
        />
      )}

      {editando && (
        <ModalEditarTarefa
          tarefa={editando}
          pendente={pendente}
          onFechar={() => setEditando(null)}
          onSalvar={salvarEdicao}
        />
      )}

      {editandoNegocio && (
        <ModalEditarNegocio
          negocio={negocio}
          temProdutos={temProdutos}
          pendente={pendente}
          onFechar={() => setEditandoNegocio(false)}
          onSalvar={salvarNegocio}
        />
      )}

      {editandoProduto && (
        <Modal
          onFechar={() => setEditandoProduto(null)}
          titulo="Editar produto"
          descricao="Ajuste medidas, acabamento, preço ou desconto."
          largura="larga"
          rodape={
            <div className="flex items-center justify-end gap-2">
              <Btn type="button" variante="fantasma" onClick={() => setEditandoProduto(null)} disabled={pendente}>
                Cancelar
              </Btn>
              <Btn type="submit" form={FORM_EDITAR_PRODUTO} disabled={pendente}>
                {pendente ? 'Salvando…' : 'Salvar produto'}
              </Btn>
            </div>
          }
        >
          <div>
            <FormProduto
              formId={FORM_EDITAR_PRODUTO}
              catalogo={catalogo}
              matriz={matriz}
              motor={motor}
              eletrostaticas={eletrostaticas}
              coresBobina={coresBobina}
              pendente={pendente}
              tabela={tabela}
              inicial={produtoParaInicial(editandoProduto)}
              rotuloBotao="Salvar produto"
              onAdicionar={(entrada, aoSucesso) => salvarEdicaoProduto(editandoProduto.id, entrada, aoSucesso)}
            />
          </div>
        </Modal>
      )}
    </div>
  )
}

/** O id que liga o botão do rodapé da janela ao formulário que ele submete. */
const FORM_EDITAR_PRODUTO = 'form-editar-produto'

// ── Item da timeline ─────────────────────────────────────────────────────────

function ItemTimeline({
  ativ,
  hoje,
  pendente,
  onAlternar,
  onEditar,
  onExcluir,
}: {
  ativ: AtividadeView
  hoje: string
  pendente: boolean
  onAlternar: (id: string) => void
  onEditar: (ativ: AtividadeView) => void
  onExcluir: (id: string) => void
}) {
  const meta = TIPO_ATIV[ativ.tipo] ?? TIPO_ATIV.OUTRO
  const ehTarefa = ativ.tipo === 'TAREFA'
  const st = ehTarefa && !ativ.concluida ? statusTarefa(ativ.dataTarefa, hoje) : null

  return (
    <li className="flex gap-3">
      <span className={cls('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full', meta.cor)}>
        <Icone d={meta.icone} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span className="text-sm font-semibold text-gray-800">{meta.rotulo}</span>
          <span className="text-xs text-gray-400">
            {ativ.autor ? `${ativ.autor} · ` : ''}
            {fmtDataHoraSP(ativ.ts)}
          </span>
        </div>

        {ativ.texto && (
          <p className={cls('mt-0.5 text-sm text-gray-600', ativ.concluida && ehTarefa && 'line-through opacity-60')}>
            {ativ.texto}
          </p>
        )}

        {ehTarefa && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={ativ.concluida}
                disabled={pendente}
                onChange={() => onAlternar(ativ.id)}
                className="h-4 w-4 accent-verde"
              />
              <span className={cls(ativ.concluida ? 'text-verde-escuro' : 'text-gray-700')}>
                {ativ.concluida ? 'Concluída' : 'Concluir'}
              </span>
            </label>
            {ativ.dataTarefa && (
              <span className="inline-flex items-center gap-1 text-xs text-gray-500">
                <Icone d={ICONE.relogio} className="h-3.5 w-3.5" />
                {dataCurta(String(ativ.dataTarefa).slice(0, 10))}
              </span>
            )}
            {st && (
              <span className={cls('inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-bold uppercase', STATUS_TAREFA[st].classe)}>
                {st === 'ATRASADA' && <Icone d={ICONE.alerta} className="h-3 w-3" />}
                {STATUS_TAREFA[st].rotulo}
              </span>
            )}
            {ativ.concluida && ativ.concluidaEm && (
              <span className="text-xs text-gray-400">em {fmtDataHoraSP(ativ.concluidaEm)}</span>
            )}
            {/* Editar / excluir a tarefa (reagendar, corrigir texto, remover) */}
            <span className="ml-auto flex items-center gap-2">
              <button
                type="button"
                disabled={pendente}
                onClick={() => onEditar(ativ)}
                className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 transition hover:text-verde-escuro disabled:opacity-50"
              >
                <Icone d={ICONE.nota} className="h-3.5 w-3.5" />
                Editar
              </button>
              <button
                type="button"
                disabled={pendente}
                onClick={() => {
                  if (window.confirm('Excluir esta tarefa? Não dá pra desfazer.')) onExcluir(ativ.id)
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-gray-400 transition hover:text-red-600 disabled:opacity-50"
              >
                <Icone d={ICONE.fechar} className="h-3.5 w-3.5" />
                Excluir
              </button>
            </span>
          </div>
        )}
      </div>
    </li>
  )
}

// ── Formulário de atividade ──────────────────────────────────────────────────

function FormAtividade({
  negocioId,
  pendente,
  onEnviar,
}: {
  negocioId: string
  pendente: boolean
  onEnviar: (payload: NovaAtividadePayload, sucesso: () => void) => void
}) {
  const [tipo, setTipo] = useState<TipoAtividade>('NOTA')
  const [texto, setTexto] = useState('')
  const [dataTarefa, setDataTarefa] = useState('')
  const [erroLocal, setErroLocal] = useState<string | null>(null)

  const ehTarefa = tipo === 'TAREFA'

  function enviar(e: React.FormEvent) {
    e.preventDefault()
    setErroLocal(null)
    if (ehTarefa && !dataTarefa) {
      setErroLocal('Escolha a data da tarefa.')
      return
    }
    if (!texto.trim() && tipo !== 'ORCAMENTO_ENVIADO') {
      setErroLocal('Escreva o conteúdo da atividade.')
      return
    }
    onEnviar(
      { negocio_id: negocioId, tipo, texto: texto.trim() || null, data_tarefa: ehTarefa ? dataTarefa : null },
      () => {
        setTexto('')
        setDataTarefa('')
        setTipo('NOTA')
      },
    )
  }

  return (
    <Card className="p-4">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">Registrar atividade</h2>
      <form onSubmit={enviar} className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <Label>Tipo</Label>
            <Select value={tipo} onChange={(e) => setTipo(e.target.value as TipoAtividade)}>
              {TIPOS_ATIVIDADE.map((t) => (
                <option key={t} value={t}>
                  {TIPO_ATIV[t].rotulo}
                </option>
              ))}
            </Select>
          </label>
          {ehTarefa && (
            <label className="block">
              <Label>Data da tarefa</Label>
              <Input type="date" value={dataTarefa} onChange={(e) => setDataTarefa(e.target.value)} />
            </label>
          )}
        </div>
        <label className="block">
          <Label>{ehTarefa ? 'O que precisa ser feito' : 'Anotação'}</Label>
          <Textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder={ehTarefa ? 'Ex.: ligar para fechar o orçamento' : 'Escreva o que aconteceu com o cliente…'}
          />
        </label>
        <Aviso msg={erroLocal ? { ok: false, texto: erroLocal } : null} aoFechar={() => setErroLocal(null)} />
        <div className="flex justify-end">
          <Btn type="submit" disabled={pendente}>
            {ehTarefa ? 'Agendar tarefa' : 'Registrar'}
          </Btn>
        </div>
      </form>
    </Card>
  )
}

// ── Modal de perda ───────────────────────────────────────────────────────────

/**
 * A JANELA QUE FLUTUA SOBRE A TELA.
 *
 * 🔴 O DEFEITO QUE ISTO CORRIGE (Rodrigo, 19/08/2026, com print): ao editar um
 * produto do orçamento, o botão "Salvar produto" não aparecia. Não era estilo —
 * era tarefa bloqueada. A janela antiga era `items-center` sem altura máxima e
 * sem rolagem: com o formulário da cascata dentro, o conteúdo sangrava para fora
 * em cima E embaixo, e o rodapé com a ação simplesmente não existia na tela.
 * Não havia como salvar a edição.
 *
 * O que muda:
 *  · altura limitada a 92svh, com o CORPO rolando e cabeçalho/rodapé firmes;
 *  · `svh` e não `vh` — no iOS a barra do navegador come `vh` e o rodapé some
 *    justamente onde mora o botão de confirmar;
 *  · duas larguras, porque um formulário de cascata e um "tem certeza?" não
 *    pedem a mesma janela;
 *  · Esc fecha e o fundo trava de rolar, que é o que qualquer um espera de uma
 *    janela modal e ninguém tinha implementado.
 *
 * Sobre o desenho: aqui a janela SOBREPÕE conteúdo de verdade, então ela usa a
 * elevação de flutuação do sistema e dispensa o fio de 1px — a regra da casa é
 * aresta definida OU elevação suave, nunca as duas no mesmo elemento. O véu é
 * grafite 950, não preto: preto puro não existe nesta marca.
 */
function Modal({
  children,
  onFechar,
  titulo,
  descricao,
  largura = 'estreita',
  rodape,
}: {
  children: ReactNode
  onFechar: () => void
  /** Título da janela. Vira o rótulo acessível do diálogo. */
  titulo: string
  descricao?: string
  /** `larga` para formulário de várias colunas; `estreita` para decisão curta. */
  largura?: 'estreita' | 'larga'
  /** Ações fixas no pé. Ficam visíveis por mais que o corpo role. */
  rodape?: ReactNode
}) {
  const tituloId = useId()

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFechar()
    }
    document.addEventListener('keydown', aoTeclar)
    // Sem isto a página de trás rola junto com a roda do mouse, e ao fechar a
    // janela o operador está noutro ponto da tela sem ter pedido.
    const overflowAnterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', aoTeclar)
      document.body.style.overflow = overflowAnterior
    }
  }, [onFechar])

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-grafite-950/55 p-4 sm:items-center sm:p-6"
      onClick={onFechar}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        onClick={(e) => e.stopPropagation()}
        className={cls(
          'flex max-h-[92svh] w-full flex-col overflow-hidden rounded-xl bg-white shadow-[0_10px_24px_-6px_rgba(26,94,46,0.55)]',
          largura === 'larga' ? 'max-w-3xl' : 'max-w-md',
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-gray-200/80 px-5 py-4">
          <div className="min-w-0">
            <h3 id={tituloId} className="text-base font-bold tracking-tight text-grafite">
              {titulo}
            </h3>
            {/* A régua de cota do sistema, na escala da janela: 28px em vez dos
                36px do título de página. É o gesto assinatura do Toledo OS e ele
                não abre exceção. */}
            <div className="mt-1 h-0.5 w-7 rounded-full bg-verde" />
            {/* `text-gray-600` (#4b5563), não 500: o cinza 500 sobre branco dá
                4,09:1 e o piso de texto corrido é 4,5. Medido no navegador em
                19/08. O 600 é a "tinta média" do sistema — o mesmo cinza do
                rótulo e do cabeçalho de tabela — e dá 7,0:1. */}
            {descricao && <p className="mt-2 text-sm leading-relaxed text-gray-600">{descricao}</p>}
          </div>
          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar"
            className="-mr-1.5 -mt-1.5 shrink-0 rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-grafite focus:outline-none focus-visible:ring-2 focus-visible:ring-verde"
          >
            <Icone d={ICONE.fechar} className="h-4 w-4" />
          </button>
        </div>

        {/* O CORPO é quem rola. Cabeçalho e rodapé não saem do lugar — é o que
            garante que a ação principal continue à vista num formulário longo. */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {rodape && (
          <div className="border-t border-gray-200/80 bg-gray-50/80 px-5 py-3">{rodape}</div>
        )}
      </div>
    </div>
  )
}

function ModalPerda({
  pendente,
  onFechar,
  onConfirmar,
}: {
  pendente: boolean
  onFechar: () => void
  onConfirmar: (motivo: MotivoPerda, obs: string) => void
}) {
  const [motivo, setMotivo] = useState<MotivoPerda>(MOTIVOS_PERDA[0].valor)
  const [obs, setObs] = useState('')
  return (
    <Modal
      onFechar={onFechar}
      titulo="Marcar como perdido"
      descricao="O motivo fica registrado no histórico e alimenta o relatório de perdas."
    >
      <label className="block">
        <Label>Motivo</Label>
        <Select value={motivo} onChange={(e) => setMotivo(e.target.value as MotivoPerda)}>
          {MOTIVOS_PERDA.map((m) => (
            <option key={m.valor} value={m.valor}>
              {m.rotulo}
            </option>
          ))}
        </Select>
      </label>
      <label className="mt-3 block">
        <Label>Observação (opcional)</Label>
        <Textarea value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Detalhe o que aconteceu…" />
      </label>
      <div className="mt-4 flex justify-end gap-2">
        <Btn type="button" variante="fantasma" onClick={onFechar}>
          Voltar
        </Btn>
        <Btn type="button" variante="perigo" disabled={pendente} onClick={() => onConfirmar(motivo, obs.trim())}>
          Confirmar perda
        </Btn>
      </div>
    </Modal>
  )
}

// ── Modal de Ganho (forma de pagamento + entrada) ─────────────────────────────

/**
 * Rodrigo, 11/08/2026: "quando mover para a parte de Ganho vai pedir qual é a
 * forma de pagamento, quanto que é o valor de entrada, e daí sim vai ficar em
 * amarelo, vai passar pela aprovação... após aprovado vai entrar para o PCP."
 *
 * Forma de pagamento reaproveita `domain/forma-pagamento.ts` (Dinheiro/PIX/
 * Cartão — já usada no registro de pagamento dos pedidos), não uma lista nova.
 */
function ModalGanho({
  total,
  tabela,
  produtos,
  condicaoDoOrcamento,
  pendente,
  onFechar,
  onConfirmar,
}: {
  total: number
  /** A tabela do orçamento — cartão é sempre com papel. */
  tabela: TabelaPreco
  /**
   * Os itens da venda, para medir o que a taxa faz com a margem ANTES de
   * confirmar. Esta tela tem o dado; o modal do kanban não — lá a rede é a do
   * servidor, em `moverEtapa`.
   */
  produtos: ProdutoNegocioView[]
  /** O que a vendedora já combinou no orçamento. */
  condicaoDoOrcamento: { parcelas: number | null; entrada: number | null; entradaPctProposta?: number }
  pendente: boolean
  onFechar: () => void
  onConfirmar: (forma: FormaPagamento, entrada: number, parcelas: number | null) => void
}) {
  // ⚠️ NASCE COM O QUE O ORÇAMENTO JÁ DIZ. Quando a vendedora definiu cartão em
  // 5x na proposta, o Ganho abre nessa condição — ela confirma, não redigita. O
  // campo continua editável: a negociação pode mudar na hora de fechar.
  const [forma, setForma] = useState<FormaPagamento | ''>(condicaoDoOrcamento.parcelas != null ? 'CARTAO' : '')
  const [entradaTxt, setEntradaTxt] = useState(
    condicaoDoOrcamento.entrada != null && condicaoDoOrcamento.entrada > 0
      ? condicaoDoOrcamento.entrada.toFixed(2)
      : '',
  )
  const [parcelas, setParcelas] = useState<number | null>(condicaoDoOrcamento.parcelas)
  const entradaNum = entradaTxt.trim() === '' ? 0 : Number(entradaTxt.replace(',', '.'))
  // Texto que não vira número não pode virar 0 silenciosamente — deixaria
  // passar uma entrada inválida como se fosse "sem entrada".
  const entradaEhNumero = Number.isFinite(entradaNum)
  // Mesma regra do servidor (validarFechamento) — o botão só libera quando o
  // SERVIDOR de fato aceitaria.
  const validacao = validarFechamento({
    forma_pagamento: forma || null,
    entrada_valor: entradaEhNumero ? entradaNum : -1,
    valor_total: total,
    cartao_parcelas: parcelas,
    tabela,
  })
  const cartaoLiberado = cartaoAceitaTabela(tabela)

  // As duas somas devolvem `null` se UM item faltar — ver a nota em
  // `somarCustoCongelado`. Nulo chega ao componente como "não sei", que é
  // diferente de não passar o dado.
  const custoTotal = somarCustoCongelado(produtos)
  const totalCheio = somarPrecoCheio(produtos)

  /**
   * Ao escolher Cartão, o campo de entrada nasce com a entrada da PROPOSTA
   * (`orc_entrada_pct`, 30% por padrão desde 14/09/2026) — a mesma que o papel
   * mostrou ao cliente — e SÓ quando está vazio, para não apagar um valor que a
   * vendedora já digitou conferindo com o cliente.
   *
   * ⚠️ Isto NÃO contradiz o campo vazio do registro de recebimento. Lá o campo é
   * FATO (dinheiro que caiu, conferido no comprovante) e pré-preencher viraria
   * clique de confirmação sobre dinheiro que ninguém viu. Aqui é o PADRÃO
   * COMERCIAL declarado pelo dono — a mesma lógica de `condicoes-orcamento.ts`,
   * onde a casa tem uma palavra e a venda pode sobrescrevê-la.
   */
  function trocarForma(nova: FormaPagamento | '') {
    setForma(nova)
    if (nova !== 'CARTAO') {
      setParcelas(null)
      return
    }
    if (entradaTxt.trim() === '' && total > 0) {
      const pct = condicaoDoOrcamento.entradaPctProposta ?? ENTRADA_PADRAO_PCT
      setEntradaTxt((Math.round(((total * pct) / 100) * 100) / 100).toFixed(2))
    }
  }

  return (
    <Modal
      onFechar={onFechar}
      titulo="Marcar como Ganho"
      descricao="Fica com a tarjinha amarela até a aprovação (Kaique, Jefferson ou financeiro) — depois entra para o PCP."
    >
      <label className="mt-4 block">
        <Label>Forma de pagamento</Label>
        <Select value={forma} onChange={(e) => trocarForma(e.target.value as FormaPagamento | '')}>
          <option value="">Escolha a forma…</option>
          {FORMAS.map((f) => {
            // 🔴 Cartão fica VISÍVEL e desabilitado em vez de sumir: opção
            // faltando na lista parece defeito da tela, e o rótulo diz a regra.
            const barrada = f.valor === 'CARTAO' && !cartaoLiberado
            return (
              <option key={f.valor} value={f.valor} disabled={barrada}>
                {barrada ? `${f.rotulo} — só com papel` : f.rotulo}
              </option>
            )
          })}
        </Select>
        {!cartaoLiberado && <span className="mt-1 block text-[11px] text-gray-400">{AVISO_CARTAO_SEM_PAPEL}</span>}
      </label>
      <label className="mt-3 block">
        <Label>{forma === 'CARTAO' ? 'Entrada em PIX' : 'Valor de entrada (opcional)'}</Label>
        <Input
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          value={entradaTxt}
          onChange={(e) => setEntradaTxt(e.target.value)}
          placeholder="0,00"
        />
        <span className="mt-1 block text-[11px] text-gray-400">
          Total do orçamento: {reais(total)} — a entrada não pode passar disso.
        </span>
      </label>
      {forma === 'CARTAO' && (
        <CamposCartao
          total={total}
          entrada={entradaEhNumero ? entradaNum : 0}
          parcelas={parcelas}
          onParcelas={setParcelas}
          custoTotal={custoTotal}
          totalCheio={totalCheio}
        />
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Btn type="button" variante="fantasma" onClick={onFechar}>
          Voltar
        </Btn>
        <Btn
          type="button"
          disabled={pendente || forma === '' || !validacao.ok}
          onClick={() => forma !== '' && onConfirmar(forma, entradaEhNumero ? entradaNum : 0, parcelas)}
        >
          Confirmar Ganho
        </Btn>
      </div>
    </Modal>
  )
}

// ── Modal de edição de tarefa (reagendar + corrigir texto) ───────────────────

function ModalEditarTarefa({
  tarefa,
  pendente,
  onFechar,
  onSalvar,
}: {
  tarefa: AtividadeView
  pendente: boolean
  onFechar: () => void
  onSalvar: (texto: string, data: string) => void
}) {
  const [texto, setTexto] = useState(tarefa.texto ?? '')
  const [data, setData] = useState(tarefa.dataTarefa ? String(tarefa.dataTarefa).slice(0, 10) : '')
  const [erroLocal, setErroLocal] = useState<string | null>(null)

  function salvar() {
    setErroLocal(null)
    if (!texto.trim()) {
      setErroLocal('Escreva o que precisa ser feito.')
      return
    }
    if (!data) {
      setErroLocal('Escolha a data da tarefa.')
      return
    }
    onSalvar(texto.trim(), data)
  }

  return (
    <Modal onFechar={onFechar} titulo="Editar tarefa">
      <p className="mt-1 text-sm text-gray-500">Reagende, corrija o texto ou ajuste o prazo do follow-up.</p>
      <label className="mt-4 block">
        <Label>O que precisa ser feito</Label>
        <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: ligar para fechar o orçamento" />
      </label>
      <label className="mt-3 block">
        <Label>Data</Label>
        <Input type="date" value={data} onChange={(e) => setData(e.target.value)} />
      </label>
      <Aviso msg={erroLocal ? { ok: false, texto: erroLocal } : null} aoFechar={() => setErroLocal(null)} />
      <div className="mt-4 flex justify-end gap-2">
        <Btn type="button" variante="fantasma" onClick={onFechar}>
          Cancelar
        </Btn>
        <Btn type="button" disabled={pendente} onClick={salvar}>
          Salvar
        </Btn>
      </div>
    </Modal>
  )
}

// ── Formulário: anexar produto por MEDIDAS (spec da telha) ───────────────────

interface LinhaMedida {
  quantidade: string
  comprimento: string
  pingadeira: boolean
  tamanhoPing: string
}
function novaLinha(): LinhaMedida {
  return { quantidade: '', comprimento: '', pingadeira: false, tamanhoPing: '' }
}

interface InicialProduto {
  produtoId: string
  descricao: string
  acabamento: string
  preco: string
  linhas: LinhaMedida[]
  /** Peças do item vendido por unidade; vazio em telha. */
  pecas: string
  /** A cascata como foi vendida — ver a nota em `ProdutoNegocioView`. */
  tipoTelha: string
  maquina: string
  espessura: string
  corInterna: string
  corExterna: string
  eletroSup: string
  eletroInf: string
}

/** ProdutoNegocioView → estado inicial do FormProduto (modo edição). */
function produtoParaInicial(p: ProdutoNegocioView): InicialProduto {
  return {
    produtoId: p.produto_id ?? ITEM_LIVRE,
    descricao: p.descricao ?? '',
    acabamento: p.acabamento ?? '',
    // ⚠️ CARREGA O VALOR PRATICADO, NÃO O DE TABELA.
    //
    // Item gravado ANTES de 08/08/2026 guarda o preço de tabela em `preco_metro`
    // e o abatimento em `desconto_pct`. Jogar `preco_metro` cru no campo faria a
    // simples edição de uma medida devolver o item ao preço cheio — o cliente
    // recebia a proposta reajustada sem ninguém ter mexido em preço.
    // `precoPraticado` resolve os dois formatos.
    preco: p.preco_metro != null ? String(precoPraticado(p)) : '',
    // A cascata como foi vendida. Sem isto o formulário de edição abria em
    // branco e o salvamento morria em "não consegui identificar o modelo".
    tipoTelha: p.tipo_telha ?? '',
    maquina: p.maquina ?? '',
    espessura: p.espessura_mm != null ? String(p.espessura_mm) : '',
    corInterna: p.cor_interna ?? '',
    corExterna: p.cor_externa ?? '',
    eletroSup: p.eletrostatica_superior ?? '',
    eletroInf: p.eletrostatica_inferior ?? '',
    // Peça guarda as peças em `quantidade_m` (domain/unidade-de-venda).
    pecas: p.unidade === 'UN' ? String(p.quantidade_m) : '',
    linhas: p.medidas.length
      ? p.medidas.map((m) => ({
          quantidade: String(m.quantidade),
          comprimento: String(m.comprimento_m),
          pingadeira: Boolean(m.pingadeira),
          tamanhoPing: m.tamanho_pingadeira_cm != null ? String(m.tamanho_pingadeira_cm) : '',
        }))
      : [novaLinha()],
  }
}

/**
 * ESCOLHA EM BOTÕES — no lugar do `<select>`.
 *
 * PEDIDO (Rodrigo, 07/08/2026): "na tela de orçamento, deixar um pouco mais
 * intuitivo, do que listinhas, acho legal os BOTOES pra selecioanr o modelo".
 *
 * Não é só estética. Num `<select>` fechado a vendedora não vê quantas opções
 * existem nem quais sumiram — e a cascata FILTRA opção o tempo todo (o
 * termoforro só roda em TM40/980, a chapa 0,50 elimina as pré-pintadas). Com as
 * opções à vista, o que a cascata tirou fica evidente em vez de virar "sumiu o
 * modelo que eu sempre uso".
 *
 * `type="button"` é obrigatório: dentro de um <form>, botão sem type é submit —
 * escolher a máquina mandaria o orçamento.
 */
function EscolhaBotoes({
  opcoes,
  valor,
  onEscolher,
  vazio,
}: {
  opcoes: { valor: string; rotulo: string; sub?: string }[]
  valor: string
  onEscolher: (v: string) => void
  vazio?: string
}) {
  if (opcoes.length === 0) {
    return <p className="text-xs italic text-gray-400">{vazio ?? 'Nenhuma opção disponível.'}</p>
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {opcoes.map((o) => {
        const ativo = valor === o.valor
        return (
          <button
            key={o.valor}
            type="button"
            onClick={() => onEscolher(o.valor)}
            aria-pressed={ativo}
            className={cls(
              'rounded-lg border px-3 py-2 text-left text-sm font-semibold transition',
              // 🔴 SELECIONADO FICA ACESO, não pastel (Rodrigo, 18/08/2026).
              //
              // Antes o ativo era `bg-verde/10` — verde a 10%, quase branco. Numa
              // cascata de cinco passos que muda conforme a escolha anterior, a
              // pergunta que a vendedora faz o tempo todo é "onde eu estou", e um
              // realce que só se vê de perto não responde isso.
              //
              // Verde sólido com texto branco: 4,97:1 de contraste, passa AA. O
              // `ring` fica na cor da marca e o `shadow` dá o aceso sem estourar
              // a paleta.
              ativo
                ? 'border-verde bg-verde text-white shadow-sm ring-2 ring-verde/25'
                : 'border-gray-200 bg-white text-gray-600 hover:border-verde/40 hover:bg-gray-50',
            )}
          >
            {o.rotulo}
            {/* No fundo verde o subtítulo herda o branco; no branco, o cinza.
                `opacity-80` em vez de 70: sobre o verde, 70 já sumia. */}
            {o.sub && <span className="mt-0.5 block text-[10px] font-normal leading-tight opacity-80">{o.sub}</span>}
          </button>
        )
      })}
    </div>
  )
}

function FormProduto({
  catalogo,
  matriz,
  motor,
  eletrostaticas,
  coresBobina,
  pendente,
  tabela,
  onAdicionar,
  inicial = null,
  rotuloBotao = 'Adicionar produto',
  formId,
}: {
  catalogo: CatalogoProdutoView[]
  matriz: LinhaMatriz[]
  motor: MotorInsumos
  eletrostaticas: { nome: string; preco_m2: number }[]
  coresBobina: CorBobina[]
  pendente: boolean
  /** COM PAPEL × SEM PAPEL — decide de qual coluna da planilha sai o preço. */
  tabela: TabelaPreco
  inicial?: InicialProduto | null
  rotuloBotao?: string
  /**
   * Manda a ação de confirmar para FORA do formulário.
   *
   * Com `formId`, a tag `<form>` ganha esse id e a linha do botão some daqui —
   * quem chama põe o botão onde quiser com `form={formId}`, e o navegador
   * submete o formulário certo. É HTML padrão, não gambiarra.
   *
   * Existe por causa da janela de edição: a cascata é longa, e ação de confirmar
   * que só aparece depois de rolar até o fim é ação que a vendedora não acha.
   */
  formId?: string
  onAdicionar: (
    entrada: {
      produto_id: string | null
      descricao: string | null
      acabamento: string | null
      medidas: MedidaNegocio[]
      preco_metro: number | null
      desconto_pct: number
      tipo_telha: string | null
      maquina: string | null
      espessura_mm: number | null
      cor_interna: string | null
      cor_externa: string | null
      eletrostatica_superior: string | null
      eletrostatica_inferior: string | null
      /** Peças, quando o produto é vendido por unidade; `null` em telha. */
      quantidade_pecas: number | null
    },
    aoSucesso: () => void,
  ) => void
}) {
  const [produtoId, setProdutoId] = useState(inicial?.produtoId ?? '') // '' = escolher, ITEM_LIVRE = item livre
  const [descricao, setDescricao] = useState(inicial?.descricao ?? '')
  const [acabamento, setAcabamento] = useState(inicial?.acabamento ?? '')
  const [preco, setPreco] = useState(inicial?.preco ?? '') // R$/m² editável
  const [linhas, setLinhas] = useState<LinhaMedida[]>(inicial?.linhas?.length ? inicial.linhas : [novaLinha()])
  const [pecas, setPecas] = useState(inicial?.pecas ?? '')
  // Pintura eletrostática: uma face pode ter cor e a outra não. Guarda o NOME
  // (não o id) — é isso que vai pro orçamento e pra folha de produção.
  const [eletroSup, setEletroSup] = useState(inicial?.eletroSup ?? '')
  const [eletroInf, setEletroInf] = useState(inicial?.eletroInf ?? '')
  const [erroLocal, setErroLocal] = useState<string | null>(null)

  // ── Cascata de seleção (mapa mental 2.1), dirigida pela matriz de preço ──
  // Cada passo só oferece o que EXISTE na tabela do Kaique. A regra do 0,50 mm
  // (chapa 0,50 não tem pré-pintada) cai fora sozinha: a cor não aparece.
  // ⚠️ SEMEADOS DO ITEM. Ficavam vazios em modo edição, e o produto não podia
  // responder por eles: os 4 produtos ativos têm `matriz_maquina` nulo de
  // propósito — o perfil é escolha da venda, não do cadastro.
  const [tipoTelha, setTipoTelha] = useState(inicial?.tipoTelha ?? '')
  const [maquina, setMaquina] = useState(inicial?.maquina ?? '')
  const [espessura, setEspessura] = useState(inicial?.espessura ?? '')
  const [corInterna, setCorInterna] = useState(inicial?.corInterna ?? '')
  const [corExterna, setCorExterna] = useState(inicial?.corExterna ?? '')

  const ehLivre = produtoId === ITEM_LIVRE
  const catItem = produtoId && produtoId !== ITEM_LIVRE ? catalogo.find((c) => c.id === produtoId) : null

  function escolherProduto(valor: string) {
    const trocouDeProduto = valor !== produtoId
    setProdutoId(valor)
    setErroLocal(null)

    // 🔴 TROCAR O PRODUTO DESCARTA O PREÇO NEGOCIADO DO PRODUTO ANTERIOR.
    //
    // Auditoria de 11/08/2026: em EDIÇÃO o campo de preço nunca está vazio (vem
    // semeado com o praticado antigo), então a regra "só preenche quando o campo
    // está vazio", lá embaixo, deixava o preço do produto velho colado no
    // produto novo. Reproduzido com escrita real: item de Termoacústica a
    // R$ 116,52/m virou Telha Simples (ideal R$ 51,37/m) e gravou R$ 116,52 —
    // R$ 1.954,50 de sobrepreço num item de 30 m, sem erro e sem aviso, porque
    // a trava do servidor só barra preço ABAIXO do mínimo.
    //
    // Preço praticado pertence ao produto que foi negociado. Outro produto, outro
    // preço base — a cascata recalcula, e a vendedora renegocia se quiser. É o
    // oposto de trocar com/sem papel, onde o produto é o MESMO e o abatimento em
    // R$/m é preservado de propósito.
    if (trocouDeProduto) setPreco('')

    // O PRODUTO JÁ É O MODELO + PERFIL (Rodrigo, 04/08/2026: "deveria ter apenas
    // 1 cadastro de produto... a pessoa seleciona só o PRODUTO, já com preço
    // base, e depois escolhe o EPS, pintura, etc.").
    //
    // Antes a vendedora escolhia o produto e o formulário perguntava DE NOVO o
    // modelo e a máquina — dava para montar "Telha Forro TM 40/980" com máquina
    // TM25/1020, uma telha que não existe. Agora o cadastro responde os dois, e
    // sobra só o que de fato varia na venda: espessura e cores.
    const item = valor && valor !== ITEM_LIVRE ? catalogo.find((c) => c.id === valor) : undefined
    // 🔴 O PRODUTO PODE DEFINIR SÓ O TIPO — e é o caso de TODOS os ativos hoje.
    //
    // Quando o Rodrigo pediu "apenas 1 cadastro de produto" (04/08), os produtos
    // novos passaram a ter `matriz_tipo` e `matriz_maquina` NULO: a máquina virou
    // passo 2 da cascata. Esta condição continuou exigindo os DOIS, então nunca
    // entrava — e `setTipoTelha` nunca rodava. O tipo ficava vazio no state e o
    // item era gravado com `tipo_telha` NULL, o que derrubava a busca na matriz
    // e, com ela, a trava do preço mínimo (auditoria de 05/08).
    if (item?.matrizTipo) {
      setTipoTelha(item.matrizTipo)
      // Máquina só é fixada quando o cadastro a define; senão a pessoa escolhe.
      setMaquina(item.matrizMaquina ?? '')
      // Espessura e cores dependem da nova linha: zera para a cascata refazer.
      setEspessura('')
      setCorInterna('')
      setCorExterna('')
    } else if (valor !== ITEM_LIVRE) {
      // Produto ainda não ligado à matriz (ex.: Telha Semi Sanduíche, cujo nome
      // não diz a máquina). Cai no modo antigo — escolher à mão é melhor que
      // ficar sem preço.
      setTipoTelha('')
      setMaquina('')
    }

    // NÃO mexe no preço: quando a cascata resolve, o valor vem da tabela. Só
    // preenche o preço legado quando não há tabela e o campo está vazio.
    if (valor && valor !== ITEM_LIVRE && !preco.trim()) {
      if (item?.precoM2 != null) setPreco(String(item.precoM2))
    }
  }

  // O PRODUTO É O PASSO 1 (Rodrigo, 04/08/2026: "PRODUTO é o 1. E depois entra
  // no acabamento, SEM PERGUNTAR DO PRODUTO DE NOVO"). Escolher "Telha
  // Galvalume" já respondeu "tipo da telha" — repetir a pergunta é redundância
  // e deixa montar combinação que não existe.
  const itemEscolhido = produtoId && produtoId !== ITEM_LIVRE ? catalogo.find((c) => c.id === produtoId) : undefined
  const produtoDefineOTipo = Boolean(itemEscolhido?.matrizTipo)
  const produtoDefineOPerfil = Boolean(itemEscolhido?.matrizTipo && itemEscolhido?.matrizMaquina)

  // ─── PEÇA POR UNIDADE (Rodrigo, 15/09/2026) ─────────────────────────────
  //
  // Parafuso: "o valor de venda já é esse ... mantem esses valores como finais".
  // Sem cascata, sem medida, sem negociação: quantidade × preço do cadastro.
  // Cumieira: "é o preço do m² da telha simples, cada unidade". A cascata da
  // Telha Simples (perfil, cor, pintura nas duas faces) continua; a MEDIDA vira
  // QUANTIDADE DE PEÇAS, e as peças fazem o papel dos metros na conta.
  const porUnidade = itemEscolhido?.unidadeVenda === 'UN'
  const precoFixo = porUnidade && itemEscolhido?.precoUnitario != null ? itemEscolhido.precoUnitario : null
  const pecasLidas = validarQuantidadePecas(pecas)
  /** A unidade que aparece nos rótulos de preço: "/m" ou "/peça". */
  const porQuanto = porUnidade ? 'peça' : 'm'

  // METRAGEM AO VIVO = Σ (quantidade × comprimento). A largura NÃO entra: a telha é
  // vendida por metro linear e a largura já está embutida no preço do modelo.
  const medidasValidas = linhas
    .map((l) => ({
      quantidade: Number(l.quantidade.replace(',', '.')),
      comprimento_m: Number(l.comprimento.replace(',', '.')),
      // Pingadeira soma ao metro cobrado (5,00 + 3 cm = 5,03) — o preview do
      // orçamento tem que bater com o que o servidor grava.
      pingadeira: l.pingadeira,
      pingadeira_tamanho_cm: l.pingadeira && l.tamanhoPing.trim() ? Number(l.tamanhoPing.replace(',', '.')) : null,
    }))
    .filter((m) => Number.isFinite(m.quantidade) && m.quantidade > 0 && Number.isFinite(m.comprimento_m) && m.comprimento_m > 0)
  // Em peça, as PEÇAS fazem o papel dos metros: faixa, subtotal e desconto saem
  // da mesma conta (ver domain/unidade-de-venda).
  const m2 = porUnidade ? (pecasLidas.ok ? pecasLidas.qtd : 0) : comprimentoTotal(medidasValidas)
  const precoNum = preco.trim() ? Number(preco.replace(',', '.')) : null
  const subtotalVivo = 0 // recalculado abaixo, após resolver a tabela

  // ⚠️ "Natural (sem pintura)" É UMA COR DA MATRIZ, não ausência de cor.
  //
  // Ao trocar a opção vazia do select para "Natural (sem pintura)" (pedido do
  // Rodrigo), o vazio deixou de casar com qualquer linha — e o preço vinha
  // R$ 0,00. A matriz tem "Natural 0,40" / "Natural 0,50" com preço próprio.
  // Aqui o vazio é RESOLVIDO para a cor natural disponível, que é o que o
  // rótulo promete.
  // ⚠️ O TIPO VEM DO PRODUTO, não do state.
  //
  // `tipoTelha` só é preenchido no onChange de escolher produto; se o form for
  // remontado (ou o produto vier pré-selecionado), o state fica vazio e a
  // cascata perde o filtro — foi assim que a Telha Termoacústica Forro, que só
  // existe em TM40/980, oferecia as SEIS máquinas (Rodrigo, 04/08/2026).
  const tipoEfetivo = itemEscolhido?.matrizTipo ?? tipoTelha ?? ''
  // Mesma história da máquina: o produto responde os dois, e o state pode estar
  // vazio num remount.
  const maquinaEfetiva = itemEscolhido?.matrizMaquina ?? maquina ?? ''

  // ─── O QUE DÁ PARA VENDER SAI DOS INSUMOS ────────────────────────────────
  //
  // DECISÃO (Rodrigo, 08/08/2026): "não é pra ter 98 produtos, é pra ter somente
  // os insumos e o sistema cria o produto + descrição de acordo com os itens
  // selecionados no orçamento".
  //
  // Antes quem dizia o que existe era `toledo_precos_matriz` — 371 linhas que
  // respondiam ao mesmo tempo *o que existe* e *quanto custa*. Desde que o preço
  // passou a nascer do custo, ela só respondia a primeira, e mal: bobina nova
  // cadastrada em Insumos não aparecia para vender até alguém regerar a matriz.
  //
  // O que sumiu junto, e é o melhor da troca: `chapaUnica`, `soCorExterna` e
  // `temFaceInferior` eram DEDUZIDOS da matriz ("nenhuma linha de simples traz
  // as duas cores"). Agora vêm do domínio, que sabe a resposta de verdade.
  const opcoes = opcoesDaVenda({ tipo: tipoEfetivo || null }, motor.insumos, motor.maquinas)
  const usaEspessura = opcoes.exigeEspessura
  const umaFace = opcoes.faces === 1

  // 🔴 UMA FACE = UM CAMPO DE COR, e é o campo EXTERNO.
  //
  // Aqui morava um erro de R$ 16,59/m: a telha de uma face mostrava DOIS campos
  // e o preço saía do INTERNO, auto-preenchido com "Natural" mesmo quando a
  // vendedora escolhia pré-pintada no externo — o único campo à vista no
  // Semitermo. A fábrica produzia a telha certa e o preço era o da chapa nua;
  // R$ 6.220 num item de 375 m.
  //
  // Sem campo escondido não há o que divergir. O servidor recebe `cor_interna`
  // nula em telha de uma face e `cor_unica: cor_interna ?? cor_externa` acerta
  // sozinho — as duas pontas passam a concordar por construção, não por
  // coincidência.
  // 🎨 O ORÇAMENTO ABRE EM "Natural 0,40" — a regra mora no domínio, com teste
  // (`cor-padrao.test.ts`). Antes o select abria VAZIO com o rótulo "Natural
  // (sem pintura)" e a cor só era resolvida no cálculo: a tela não dizia QUAL
  // natural, e as três (0,40/0,50/0,65) têm preço de chapa diferente.
  const corPadrao = corNaturalPadrao(opcoes.cores)
  const corExternaEfetiva = corExterna || corPadrao
  const corInternaEfetiva = umaFace ? null : corInterna || corPadrao

  const selecao = {
    tipo: tipoEfetivo || null,
    maquina: maquinaEfetiva || null,
    espessura_mm: espessura ? Number(espessura) : null,
    cor_interna: corInternaEfetiva,
    cor_externa: corExternaEfetiva,
  }

  // Telha SIMPLES é chapa nua dos dois lados; SEMITERMO tem o EPS colado por
  // baixo. Os dois têm uma face de bobina, mas só a Simples tem dois lados
  // expostos para eletrostática — quem separa é o isolante (Rodrigo, 04/08).
  const chapaComIsolante = umaFace && usaEspessura

  // Termoforro tem duas chapas, mas a de baixo é forro acabado — `chapaUnica` é
  // false e ele passava direto. Quem decide é o domínio.
  const temFaceInferior =
    !chapaComIsolante && facesPintaveisDoTipo(tipoPorId(tipoEfetivo), { tipo: tipoEfetivo, maquina: maquinaEfetiva }, () => true).inferior
  const soCorExterna = chapaComIsolante
  // Eletrostática só em chapa NUA: bobina pré-pintada já vem com tinta curada em
  // forno, e pintar por cima é venda que a fábrica não entrega (domain/eletrostatica).
  //
  // 🔴 E SÓ NA FACE QUE EXISTE. `facesPintaveis` olha apenas a cor da bobina —
  // não sabe o tipo. No TERMOFORRO a chapa de baixo é o forro acabado, então
  // ela apareceu como pintável, entrou na composição com margem (+R$18/m) e
  // saiu impressa no orçamento do cliente: "Pintura eletrostática: FACE
  // INFERIOR". Uma OP que a fábrica não tem como executar.
  //
  // `facesPintaveisDoTipo` combina as duas regras e já estava escrita e testada
  // desde 07/08 — só não tinha sido ligada. Função de domínio que ninguém chama
  // é regra que não vale.
  const pintavelPorCor = facesPintaveis(selecao, coresBobina)
  const porTipo = facesPintaveisDoTipo(
    tipoPorId(tipoEfetivo),
    { tipo: tipoEfetivo, maquina: maquinaEfetiva },
    () => true,
  )
  const pintavel = {
    superior: pintavelPorCor.superior && porTipo.superior,
    inferior: pintavelPorCor.inferior && porTipo.inferior,
  }
  // COM PAPEL × SEM PAPEL: a linha da matriz carrega as DUAS colunas da planilha
  // (`preco_cheio_base` = com nota, `preco_piso_base` = sem nota). Quem traduz
  // isso em "preço" e "mínimo" é o domínio — aqui só se escolhe a coluna.
  // A matriz virou APENAS fallback de preço — ela não diz mais o que existe.
  // A busca é pela seleção; combinação que a matriz não tem (agora são muitas,
  // porque o catálogo saiu dos insumos) simplesmente não tem fallback, e o preço
  // vem da composição.
  const linhaMatriz =
    matriz.find(
      (l) =>
        l.tipo === tipoEfetivo &&
        l.maquina === maquinaEfetiva &&
        (l.espessura_mm ?? null) === (espessura ? Number(espessura) : null) &&
        (l.cor_interna ?? null) === corInternaEfetiva &&
        (l.cor_externa ?? null) === corExternaEfetiva,
    ) ?? null
  const baseDaTabela = linhaMatriz ? baseNaTabela(linhaMatriz, tabela) : null
  const semPrecoNaTabela = linhaMatriz != null && baseDaTabela == null

  // ─── DE ONDE VEM O PREÇO (migration 047) ─────────────────────────────────
  //
  // MATRIZ  — as 455 linhas geradas da planilha, com o fator de faixa do domínio.
  // INSUMOS — custo do insumo × margem, já na faixa da metragem.
  //
  // A queda para a matriz é intencional e não é preguiça: TELHA TERMOPIR ainda
  // não tem o insumo PIR cadastrado, e `composicaoDaTelha` devolve "faltando"
  // em vez de somar pela metade. Sem este fallback, virar a chave tiraria 84
  // produtos da venda de uma vez.
  const usaInsumos = motor.origem === 'INSUMOS'

  // ⚠️ CHAPA ÚNICA NÃO TEM FACE INFERIOR — e o que não aparece não pode cobrar.
  // Ao esconder o campo, o valor escolhido antes ficava no state e seguia
  // somando R$ 12/m em silêncio: a tela mostrava "+R$ 24,00/m" com uma face só
  // à vista. Resolvido AQUI, antes da composição, porque agora a pintura entra
  // nela — e uma face fantasma viraria margem em cima de tinta que não existe.
  const eletroInfEfetivo = temFaceInferior ? eletroInf : ''

  const composicao = usaInsumos
    ? composicaoDaTelha(
        {
          tipo: tipoEfetivo,
          maquina: maquinaEfetiva,
          espessura: chaveDaEspessuraNominal(espessura ? Number(espessura) : null),
          // Telha de chapa única guarda a cor ora em interna, ora em externa.
          cor_unica: corInternaEfetiva ?? corExternaEfetiva,
          cor_interna: corInternaEfetiva,
          cor_externa: corExternaEfetiva,
          // DECISÃO (Rodrigo, 07/08/2026): "faz tudo com insumos + margem de
          // cada coisa". A pintura deixou de ser um valor colado no fim do
          // preço e virou item da composição, como na calculadora do Kaique —
          // logo recebe o mesmo markup do resto. O adicional de limpeza das
          // duas faces entra junto, pela mesma regra.
          pintura_superior: eletroSup || null,
          pintura_inferior: eletroInfEfetivo || null,
        },
        { insumos: motor.insumos, pinturas: motor.pinturas, adicionalLimpeza: motor.margens.adicional_limpeza },
      )
    : null
  const precoTabela =
    composicao?.ok === true
      ? precoCalculado(composicao.custo, motor.margens, m2, tabela)
      : baseDaTabela
        ? precoDoItem(baseDaTabela, m2)
        : null
  // Com a tabela resolvida, o preço por metro NÃO é estado editável: é derivado.
  // Sincronizar um input com a tabela dava bug silencioso (escolher o produto do
  // catálogo depois da cascata zerava o preço). A negociação acontece pelo
  // DESCONTO, que é onde ela deve aparecer — e é o que o mínimo trava.
  // PINTURA ELETROSTÁTICA — R$/metro linear, somado por face pintada.
  // Rodrigo (29/07): "por face, somando ao preço" · "metro linear (mesmo
  // esquema do metro da telha)". Some ao cheio E ao piso: tinta não é margem
  // de negociação, então não pode virar brecha pra furar o mínimo.
  const precoEletroSup = eletrostaticas.find((c) => c.nome === eletroSup)?.preco_m2 ?? null
  const precoEletroInf = eletrostaticas.find((c) => c.nome === eletroInfEfetivo)?.preco_m2 ?? null

  // ⚠️ NÃO SOMAR A PINTURA DUAS VEZES.
  //
  // Com o preço vindo dos insumos ela JÁ ESTÁ no custo que virou preço, com
  // margem — somar de novo aqui cobraria a tinta em dobro, e o número ainda
  // pareceria plausível na tela. Este caminho serve só a produto que caiu de
  // volta na tabela da planilha, onde a pintura nunca entrou na composição.
  const pinturaJaNoPreco = composicao?.ok === true
  const adicionalEletro = pinturaJaNoPreco ? 0 : adicionalEletrostaticoPorMetro(precoEletroSup, precoEletroInf)
  const precoTabelaComTinta = precoTabela ? precoComPintura(precoTabela, adicionalEletro) : null

  // Quanto de tinta está embutido no preço — só para a tela mostrar o "+R$ X/m".
  // Sai da COMPOSIÇÃO, e não de uma segunda soma, para não haver duas contas da
  // mesma coisa vivendo em paralelo.
  const tintaNoResumo = pinturaJaNoPreco
    ? composicao!.custo.itens
        .filter((i) => i.codigo === 'PINTURA' || i.codigo === 'LIMPEZA')
        .reduce((soma, i) => soma + i.liquido, 0)
    : adicionalEletro

  // ─── VALOR IDEAL × VALOR MÍNIMO ──────────────────────────────────────────
  //
  // PEDIDO (Rodrigo, 08/08/2026): "nem precisa ter a questão do desconto. Apenas
  // mostrar na tela o valor ideal e valor mínimo que pode vender (sistema travar
  // no valor mínimo e não conseguir abaixar mais do que aquilo)".
  //
  // O campo de desconto % saiu. A vendedora digita o VALOR e a régua é o mínimo.
  // Antes o preço era derivado e o input ficava decorativo quando havia tabela —
  // negociar só dava pelo percentual, que é uma conta a mais na cabeça de quem
  // está no telefone com o cliente.
  const valorIdealM = precoTabelaComTinta ? precoTabelaComTinta.cheio : null
  const minimoM = precoTabelaComTinta ? precoTabelaComTinta.piso : null
  // Enquanto ninguém digitou, o valor corrente é o ideal — negociar é descer a
  // partir dele, nunca subir a partir do mínimo.
  const precoBase =
    precoFixo != null
      ? precoFixo
      : precoNum != null && Number.isFinite(precoNum) && precoNum > 0 ? precoNum : (valorIdealM ?? null)
  const precoFinal = precoBase
  const abaixoDoMinimo = precoBase != null && minimoM != null ? !validarPrecoPraticado(precoBase, minimoM).ok : false
  const subtotal = subtotalProdutoCRM(m2, precoBase, 0)
  // O que o cliente vai ver como "Desconto: R$ X" na proposta.
  const descontoReais =
    valorIdealM != null && precoBase != null && valorIdealM > precoBase
      ? Math.round((valorIdealM - precoBase) * m2 * 100) / 100
      : 0

  /** Reinicia os passos seguintes da cascata — senão sobra escolha inválida. */
  function escolherCascata(campo: 'tipo' | 'maquina' | 'espessura' | 'interna' | 'externa', valor: string) {
    setErroLocal(null)
    if (campo === 'tipo') { setTipoTelha(valor); setMaquina(''); setEspessura(''); setCorInterna(''); setCorExterna('') }
    if (campo === 'maquina') { setMaquina(valor); setEspessura(''); setCorInterna(''); setCorExterna('') }
    if (campo === 'espessura') { setEspessura(valor); setCorInterna(''); setCorExterna('') }
    if (campo === 'interna') { setCorInterna(valor); setCorExterna('') }
    if (campo === 'externa') setCorExterna(valor)
  }

  function limpar() {
    setProdutoId('')
    setDescricao('')
    setAcabamento('')
    setPreco('')
    setEletroSup('')
    setEletroInf('')
    setLinhas([novaLinha()])
    setPecas('')
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault()
    setErroLocal(null)
    if (!produtoId) {
      setErroLocal('Escolha um produto do catálogo ou "Item livre".')
      return
    }
    if (ehLivre && !descricao.trim()) {
      setErroLocal('Descreva o item livre.')
      return
    }
    // PEÇA: a quantidade no lugar das medidas. O servidor confere tudo de novo e
    // lê o preço do parafuso do CADASTRO — o que vai daqui é só sugestão.
    if (porUnidade) {
      if (!pecasLidas.ok) {
        setErroLocal(pecasLidas.motivo)
        return
      }
      if (precoFixo == null && precoTabela && precoFinal != null) {
        const v = validarPrecoPraticado(precoFinal, precoTabela.piso)
        if (!v.ok) {
          setErroLocal(v.motivo)
          return
        }
      }
      onAdicionar(
        {
          produto_id: produtoId,
          descricao: null,
          acabamento: null,
          medidas: [],
          preco_metro: precoBase,
          desconto_pct: 0,
          tipo_telha: precoFixo != null ? null : tipoEfetivo || null,
          maquina: precoFixo != null ? null : maquinaEfetiva || null,
          espessura_mm: null,
          cor_interna: precoFixo != null ? null : corInternaEfetiva,
          cor_externa: precoFixo != null ? null : corExternaEfetiva,
          eletrostatica_superior: precoFixo != null ? null : eletroSup || null,
          eletrostatica_inferior: precoFixo != null ? null : eletroInfEfetivo || null,
          quantidade_pecas: pecasLidas.qtd,
        },
        limpar,
      )
      return
    }
    // A combinação existe na matriz mas não na TABELA escolhida. Deixar salvar
    // gravaria o preço da outra tabela com o rótulo desta — o erro mais caro
    // possível aqui, porque some da tela e só aparece na fatura.
    if (semPrecoNaTabela) {
      setErroLocal(avisoSemPreco(tabela))
      return
    }
    // Trava do mínimo (decisão do Rodrigo): a venda não fecha abaixo do valor
    // mínimo do produto. Produto sem mínimo na tabela passa — quem segura aí é a
    // alçada da vendedora, verificada no servidor.
    if (precoTabela && precoFinal != null) {
      const v = validarPrecoPraticado(precoFinal, precoTabela.piso)
      if (!v.ok) {
        setErroLocal(v.motivo)
        return
      }
    }
    const medidas: MedidaNegocio[] = linhas
      .map((l) => ({
        quantidade: Number(l.quantidade.replace(',', '.')),
        comprimento_m: Number(l.comprimento.replace(',', '.')),
        pingadeira: l.pingadeira,
        tamanho_pingadeira_cm: l.pingadeira && l.tamanhoPing.trim() ? Number(l.tamanhoPing.replace(',', '.')) : null,
      }))
      .filter((m) => Number.isFinite(m.quantidade) && m.quantidade > 0 && Number.isFinite(m.comprimento_m) && m.comprimento_m > 0)
    if (medidas.length === 0) {
      setErroLocal('Adicione ao menos uma medida (quantidade × comprimento).')
      return
    }
    // O mesmo teto do servidor, dito antes de tentar salvar. A frase vem da
    // mesma função (`motivoDoComprimento`) nos dois lados — mensagem que muda de
    // texto conforme quem barra é mensagem que ninguém confia.
    const foraDoTeto = medidas.find((m) => !validarComprimento(m.comprimento_m).ok)
    if (foraDoTeto) {
      const v = validarComprimento(foraDoTeto.comprimento_m)
      if (!v.ok) {
        setErroLocal(motivoDoComprimento(v))
        return
      }
    }
    onAdicionar(
      {
        produto_id: ehLivre ? null : produtoId,
        descricao: ehLivre ? descricao.trim() : null,
        acabamento: acabamento.trim() || null,
        medidas,
        preco_metro: precoBase,
        // O desconto virou consequência do valor, não entrada. O servidor
        // deduz o percentual para a alçada; o que ele grava é o valor.
        desconto_pct: 0,
        // 🔴 EFETIVOS, NUNCA O STATE CRU (auditoria de 05/08/2026).
        //
        // `tipoTelha`/`maquina` só são preenchidos no onChange de escolher o
        // produto; num remount (ou com produto pré-selecionado) ficam VAZIOS e
        // o item era gravado com tipo_telha = null. Conferido no banco: os 4
        // itens existentes estavam assim.
        //
        // ⚠️ A CONSEQUÊNCIA NÃO ERA COSMÉTICA. `precoDaMatriz` começa com
        // `if (!p.tipo_telha || !p.maquina) return null` — sem tipo, o item
        // nunca casava com a matriz, `preco_piso` gravava null, e a TRAVA DO
        // PREÇO MÍNIMO nunca disparava: nem no orçamento, nem na conversão em
        // pedido (que lê esse mesmo `preco_piso`). Dava para vender abaixo do
        // mínimo sem nada acusar.
        //
        // O mesmo bug foi corrigido nas CORES em 04/08 — e o tipo ficou para
        // trás, na linha de cima.
        tipo_telha: tipoEfetivo || null,
        maquina: maquinaEfetiva || null,
        espessura_mm: espessura ? Number(espessura) : null,
        // ⚠️ Manda as cores EFETIVAS, não o state cru. "Natural (sem pintura)"
        // é a cor natural da matriz; enviar vazio fazia o servidor entender
        // "sem cor definida" e recusar a pintura eletrostática com "escolha a
        // cor da bobina primeiro" — mesmo com tudo preenchido na tela.
        cor_interna: corInternaEfetiva,
        cor_externa: corExternaEfetiva,
        eletrostatica_superior: eletroSup || null,
        eletrostatica_inferior: eletroInfEfetivo || null,
        quantidade_pecas: null,
      },
      limpar,
    )
  }

  return (
    <form
      id={formId}
      onSubmit={enviar}
      // Dentro da janela o formulário não é um bloco à parte na página: ele É a
      // página. A moldura tracejada, que serve para separar "adicionar produto"
      // do resto do painel, ali só duplicaria a borda da própria janela.
      className={formId ? '' : 'rounded-xl border border-dashed border-gray-200 p-3'}
    >
      {/* Produto + acabamento */}
      <div className="grid grid-cols-1 gap-3">
        {/* PRODUTO EM BOTÕES, não em lista (Rodrigo, 18/08/2026: "pode ser
            botão aqui também, e quando selecionar fica verde em volta").

            É o MESMO `EscolhaBotoes` do modelo, da espessura e das cores logo
            abaixo — o produto era o único passo da cascata que ainda abria uma
            lista suspensa, e ela escondia as opções atrás de um clique enquanto
            os passos seguintes já estavam todos à vista. Com botões, a vendedora
            vê o caminho inteiro de uma vez e a tela deixa de trocar de
            comportamento no meio da mesma tarefa.

            ⚠️ O verde aceso não é enfeite: é o que responde "onde eu estou" numa
            cascata de cinco passos que muda conforme a escolha anterior. */}
        <div className="block">
          <Label>Produto</Label>
          <EscolhaBotoes
            opcoes={[
              // Sem o "— sem preço": o preço não vem mais do produto e sim da
              // matriz, resolvida pela cascata abaixo. O aviso dizia que o
              // produto não tinha preço quando ele tem.
              ...catalogo.map((c) => ({ valor: c.id, rotulo: c.nome })),
              { valor: ITEM_LIVRE, rotulo: 'Item livre', sub: 'fora do catálogo' },
            ]}
            valor={produtoId}
            onEscolher={escolherProduto}
            vazio="Nenhum produto no catálogo. Cadastre em Produtos."
          />
        </div>

        {ehLivre && (
          <label className="block">
            <Label>Descrição do item</Label>
            <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: telha especial sob medida" />
          </label>
        )}

        {/* CAMPO ACABAMENTO REMOVIDO (Rodrigo, 04/08/2026: "tira esse acabamento,
            é inútil"). Era texto livre para descrever o que a cascata logo
            abaixo já define com precisão — EPS, cor interna, cor externa e
            pintura. Dois lugares dizendo o acabamento é como eles se
            contradizem no orçamento do cliente.

            O `acabamento` continua sendo ENVIADO (vazio) e lido dos registros
            antigos, que ainda o exibem: apagar o histórico não era o pedido. */}
      </div>

      {/* ── Cascata: modelo → máquina → EPS → cores (mapa mental 2.1) ──
          Cada passo só mostra o que existe na tabela de preços. Parafuso não tem
          cascata: o preço é o do cadastro. */}
      {precoFixo == null && (
      <div className="mt-3 rounded-lg border border-verde/25 bg-verde/[0.03] p-3">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-verde-escuro">Acabamento e preço</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* Modelo e perfil só aparecem para produto AINDA não ligado à matriz.
              Para os demais, o cadastro já respondeu — perguntar de novo é o que
              deixava montar telha que não existe. */}
          {/* PASSO 1 — o tipo da telha. É o que a vendedora pensa primeiro
              ("é termoacústica ou galvalume?"), e é o que abre o resto. */}
          {produtoDefineOPerfil ? (
            <p className="sm:col-span-2 text-sm text-gray-600">
              <strong className="text-verde-escuro">{tipoTelha}</strong> · perfil{' '}
              <strong className="text-verde-escuro">{maquina}</strong>{' '}
              <span className="text-gray-400">— definidos pelo produto</span>
            </p>
          ) : produtoDefineOTipo ? (
            // Caso normal do catálogo novo: o produto diz o TIPO, e só o
            // modelo/máquina continua sendo escolha da venda.
            <>
              <p className="sm:col-span-2 text-sm text-gray-600">
                {/* Lê do PRODUTO, não do state: o state só é preenchido no
                    onChange, então ao reabrir o form o texto saía sozinho,
                    como um travessão órfão. */}
                <strong className="text-verde-escuro">{rotuloTipoTelha(tipoEfetivo)}</strong>{' '}
                <span className="text-gray-400">
                  {porUnidade ? '— cada peça sai pelo preço do metro desta telha' : '— definido pelo produto'}
                </span>
              </p>
              <div className="sm:col-span-2">
                <Label>Modelo / máquina</Label>
                <EscolhaBotoes
                  opcoes={opcoes.maquinas.map((m) => ({ valor: m, rotulo: m }))}
                  valor={maquina}
                  onEscolher={(v) => escolherCascata('maquina', v)}
                  vazio="Nenhum perfil disponível para este produto."
                />
              </div>
            </>
          ) : (
            <>
              {/* SEM SEGUNDO SELETOR DE PRODUTO (Rodrigo, 04/08/2026: "não tem
                  necessidade de ter 2 campos pra escolher produto, mantenha
                  apenas o primeiro de cima").
                  O "Tipo da telha" só aparece para ITEM LIVRE, que não vem do
                  catálogo e por isso precisa dizer de que telha se trata. Para
                  produto do catálogo o tipo já veio dele. */}
              {ehLivre && (
                <div className="sm:col-span-2">
                  <Label>Tipo da telha</Label>
                  <EscolhaBotoes
                    opcoes={opcoes.tipos.map((t) => ({
                      valor: t.id,
                      rotulo: t.nome,
                      sub: t.descricao,
                    }))}
                    valor={tipoTelha}
                    onEscolher={(v) => escolherCascata('tipo', v)}
                  />
                </div>
              )}

              {/* PASSO 2 — MODELO / MÁQUINA. Ordem definida pelo Rodrigo
                  (04/08/2026). O perfil quase nunca muda o preço (conferido: 88
                  de 89 combinações da matriz), mas é ele que define a
                  perfiladeira — e é assim que a vendedora fala com o cliente. */}
              {tipoTelha && (
                <div className="sm:col-span-2">
                  <Label>Modelo / máquina</Label>
                  <EscolhaBotoes
                    opcoes={opcoes.maquinas.map((m) => ({ valor: m, rotulo: m }))}
                    valor={maquina}
                    onEscolher={(v) => escolherCascata('maquina', v)}
                    vazio="Nenhum perfil disponível para este tipo."
                  />
                </div>
              )}
            </>
          )}

          {maquina && usaEspessura && (
            <div className="sm:col-span-2">
              <Label>Espessura do EPS</Label>
              <EscolhaBotoes
                opcoes={opcoes.espessuras.map((e2) => ({ valor: e2.valor, rotulo: e2.rotulo }))}
                valor={espessura}
                onEscolher={(v) => escolherCascata('espessura', v)}
                vazio="Nenhuma espessura disponível para este perfil."
              />
            </div>
          )}

          {/* PINTURA — as duas faces aparecem JUNTAS (Rodrigo, 04/08/2026:
              "precisa já mostrar Pintura Interna e Externa, padrão Natural (sem
              pintura)"). Antes a externa só surgia depois de escolher a interna,
              e telha pintada só por fora — que é a mais vendida — obrigava a
              mexer num campo que não era para mexer. */}
          {/* CHAPA ÚNICA PINTA POR FORA (Rodrigo, 04/08/2026: "na SEMI TERMO é
              somente cor EXTERNA, tanto pré-pintada quanto eletrostática — não
              era pra ter a opção cor INTERNA"). É a telha de cima: o lado de
              dentro encosta no EPS. Vale igual para a telha simples, onde a
              única face pintável já era tratada como externa. */}
          {/* 🔴 TELHA DE UMA FACE NÃO TEM "COR INTERNA".
              Este campo só aparece quando o TIPO tem duas chapas. Enquanto ele
              existia na telha de uma face, era ele que governava o preço — e
              vinha auto-preenchido com Natural, cobrando chapa nua por telha
              pré-pintada (R$ 16,59/m). O domínio responde `faces`; a tela
              obedece. */}
          {maquina && (!usaEspessura || espessura) && !umaFace && opcoes.cores.length > 0 && (
            <label className="block">
              <Label>Cor interna</Label>
              {/* PADRÃO NATURAL (Rodrigo, 04/08/2026: "vir por padrão sempre
                  escrito Pintura: Natural (sem pintura)"). A opção vazia dizia
                  "Escolha…", o que faz a telha sem pintura parecer pendência. */}
              <Select value={corInterna || corPadrao || ''} onChange={(e) => escolherCascata('interna', e.target.value)}>
                {/* A opção vazia só sobra quando o tipo NÃO tem natural na
                    matriz. Havendo natural, ela é a selecionada de saída e um
                    "sem pintura" à parte seria uma segunda forma de dizer a
                    mesma coisa — com preço diferente conforme a espessura. */}
                {!corPadrao && <option value="">Escolha…</option>}
                {opcoes.cores.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </Select>
            </label>
          )}

          {/* ⚠️ AS OPÇÕES DE CADA FACE VÊM DE `casc0` (cascata SEM cor), não de
              `casc`. Ao resolver o vazio para "Natural", a seleção passou a
              filtrar as linhas — e a cor EXTERNA sumia da tela, porque as
              linhas de Natural interna não têm externa. Semi termo, que é só a
              telha de cima, ficava sem como pintar por fora.
              A seleção completa continua valendo para resolver o PREÇO. */}
          {maquina && (!usaEspessura || espessura) && opcoes.cores.length > 0 && (
            <label className="block">
              <Label>{umaFace ? 'Cor da telha' : 'Cor externa'}</Label>
              <Select value={corExterna || corPadrao || ''} onChange={(e) => escolherCascata('externa', e.target.value)}>
                {/* A opção vazia só sobra quando o tipo NÃO tem natural na
                    matriz. Havendo natural, ela é a selecionada de saída e um
                    "sem pintura" à parte seria uma segunda forma de dizer a
                    mesma coisa — com preço diferente conforme a espessura. */}
                {!corPadrao && <option value="">Escolha…</option>}
                {opcoes.cores.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </Select>
            </label>
          )}
        </div>

        {/* PINTURA ELETROSTÁTICA — cobrada por face, em R$/metro.
            Só aparece depois que a cascata resolveu a linha de preço: pintura
            sem telha definida não tem em cima do que somar. */}
        {precoTabela && eletrostaticas.length > 0 && (
          <div className="mt-3 rounded-md border border-gray-200 bg-white p-3">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-gray-400">
              Pintura eletrostática (opcional) — cobrada por face
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block">
                {/* Cumieira: "ambas as faces (interno e externo)" — Rodrigo, 15/09/2026. */}
                <span className="mb-1 block text-xs text-gray-500">
                  {porUnidade ? 'Face externa' : temFaceInferior ? 'Face superior' : 'Pintura da chapa'}
                </span>
                <Select value={eletroSup} onChange={(e) => setEletroSup(e.target.value)} disabled={!pintavel.superior}>
                  <option value="">— sem pintura —</option>
                  {pintavel.superior &&
                    eletrostaticas.map((c) => (
                      <option key={c.nome} value={c.nome}>{c.nome} · {reais(c.preco_m2)}/{porQuanto}</option>
                    ))}
                </Select>
                {!pintavel.superior && (
                  <span className="mt-1 block text-[11px] text-amber-700">{motivoBloqueio(corExterna || corInterna)}</span>
                )}
              </label>
              {/* CHAPA ÚNICA NÃO TEM FACE INFERIOR (Rodrigo, 04/08/2026: "não
                  deveria vir a opção face INFERIOR na SEMI TERMO, porque semi
                  termo é somente a telha de cima").
                  Vale igual para a telha simples: é uma chapa só, e oferecer
                  duas faces é vender pintura numa superfície que não existe. */}
              {temFaceInferior && (
                <label className="block">
                  <span className="mb-1 block text-xs text-gray-500">{porUnidade ? 'Face interna' : 'Face inferior'}</span>
                  <Select value={eletroInf} onChange={(e) => setEletroInf(e.target.value)} disabled={!pintavel.inferior}>
                    <option value="">— sem pintura —</option>
                    {pintavel.inferior &&
                      eletrostaticas.map((c) => (
                        <option key={c.nome} value={c.nome}>{c.nome} · {reais(c.preco_m2)}/{porQuanto}</option>
                      ))}
                  </Select>
                  {!pintavel.inferior && (
                    <span className="mt-1 block text-[11px] text-amber-700">{motivoBloqueio(corInterna || corExterna)}</span>
                  )}
                </label>
              )}
            </div>
            {tintaNoResumo > 0 && (
              <div className="mt-2 space-y-0.5 text-xs font-semibold text-verde-escuro">
                <p>
                  + {reais(tintaNoResumo)}/{porQuanto} de pintura
                  {pinturaJaNoPreco && <span className="font-normal text-gray-400"> (já com margem, no preço)</span>}
                </p>
                {linhasEletrostatica(eletroSup || null, eletroInfEfetivo || null, porUnidade).map((l) => (
                  <p key={l}>{l}</p>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Preço resolvido: valor de tabela + mínimo da negociação */}
        {precoTabelaComTinta && (
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-md bg-white px-3 py-2 text-sm">
            <span className="text-gray-500">
              Faixa:{' '}
              <strong className="text-grafite">
                {porUnidade ? ROTULO_FAIXA[precoTabelaComTinta.faixa].replace(/ m$/, ' peças') : ROTULO_FAIXA[precoTabelaComTinta.faixa]}
              </strong>
            </span>
            <span className="text-gray-500">
              Valor: <strong className="text-grafite">{reais(precoTabelaComTinta.cheio)}</strong>/{porQuanto}
            </span>
            <span className="text-gray-500">
              Mínimo:{' '}
              {precoTabelaComTinta.piso != null ? (
                <strong className="text-verde-escuro">{reais(precoTabelaComTinta.piso)}</strong>
              ) : (
                <strong className="text-amber-600">não definido</strong>
              )}
              {precoTabelaComTinta.piso != null && <span>/{porQuanto}</span>}
            </span>
            {precoTabelaComTinta.descontoMaximoPct != null && (
              <span className="text-gray-400">desconto máx. {NUM_BR.format(precoTabelaComTinta.descontoMaximoPct)}%</span>
            )}
          </div>
        )}
        {/* Antes dizia "não existe na tabela de preços". Agora a tabela não
            manda mais em nada: se falta alguma coisa, falta INSUMO — e o aviso
            diz exatamente qual, em vez de mandar conferir o modelo. */}
        {tipoEfetivo && composicao?.ok === false && (
          <p className="mt-2 text-sm text-amber-700">
            Falta escolher: {composicao.faltando.join(' · ')}
          </p>
        )}
      </div>
      )}

      {/* PEÇA: quantidade de peças no lugar das medidas (15/09/2026). */}
      {porUnidade ? (
        <label className="mt-3 block max-w-[14rem]">
          <Label>Quantidade de peças</Label>
          <Input
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            value={pecas}
            onChange={(e) => setPecas(e.target.value)}
            placeholder="0"
            aria-invalid={pecas.trim() !== '' && !pecasLidas.ok}
          />
          {pecas.trim() !== '' && !pecasLidas.ok && (
            <span className="mt-1 block text-[11px] font-semibold text-perigo">{pecasLidas.motivo}</span>
          )}
        </label>
      ) : (
      /* Medidas (repetidor) */
      <div className="mt-3">
        <Label>Medidas</Label>
        <div className="space-y-2">
          {linhas.map((l, i) => (
            <LinhaMedidaInput
              key={i}
              linha={l}
              onChange={(nova) => setLinhas((xs) => xs.map((x, j) => (j === i ? nova : x)))}
              onRemover={linhas.length > 1 ? () => setLinhas((xs) => xs.filter((_, j) => j !== i)) : null}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={() => setLinhas((xs) => [...xs, novaLinha()])}
          className="mt-2 text-sm font-semibold text-verde-escuro hover:underline"
        >
          + adicionar medida
        </button>
      </div>
      )}

      {/* ── VALOR IDEAL · VALOR PRATICADO · MÍNIMO ──────────────────────────
          "Apenas mostrar na tela o valor ideal e valor mínimo que pode vender"
          (Rodrigo, 08/08/2026). O campo de desconto % saiu: ela digita o VALOR,
          e a única régua é o mínimo. Os dois números ficam LADO A LADO do campo
          porque a pergunta na hora da negociação é sempre "até quanto eu posso
          descer?" — e a resposta não pode estar em outra parte da tela. */}
      {precoFixo != null ? (
        // PARAFUSO: "mantem esses valores como finais" — um preço, sem ideal nem
        // mínimo para negociar.
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="flex flex-col justify-end">
            <Label>Preço por peça</Label>
            <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-semibold text-gray-600">
              {reais(precoFixo)}
            </div>
          </div>
          <div className="flex flex-col justify-end sm:col-start-4">
            <Label>Subtotal · {textoQuantidade(m2, 'UN')}</Label>
            <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-semibold text-verde-escuro">
              {reais(subtotal)}
            </div>
          </div>
        </div>
      ) : (
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div className="flex flex-col justify-end">
          <Label>Valor ideal</Label>
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-semibold text-gray-600">
            {valorIdealM != null ? `${reais(valorIdealM)}/${porQuanto}` : '—'}
          </div>
        </div>

        <label className="block">
          <Label>Valor de venda R$/{porQuanto}</Label>
          <Input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={preco !== '' ? preco : valorIdealM != null ? String(valorIdealM) : ''}
            onChange={(e) => setPreco(e.target.value)}
            placeholder="0,00"
            className={cls(abaixoDoMinimo && '!border-red-400 !ring-1 !ring-red-300')}
          />
          {descontoReais > 0 && (
            <span className="mt-0.5 block text-[11px] font-semibold text-verde-escuro">
              desconto de {reais(descontoReais)} — sai na proposta
            </span>
          )}
        </label>

        <div className="flex flex-col justify-end">
          <Label>Valor mínimo</Label>
          <div
            className={cls(
              'rounded-lg border px-3 py-2 text-sm font-semibold',
              abaixoDoMinimo ? 'border-red-300 bg-red-50 text-red-700' : 'border-gray-200 bg-gray-50 text-gray-600',
            )}
          >
            {minimoM != null ? `${reais(minimoM)}/${porQuanto}` : '—'}
          </div>
        </div>

        <div className="flex flex-col justify-end">
          <Label>Subtotal · {textoQuantidade(m2, porUnidade ? 'UN' : 'M')}</Label>
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-semibold text-verde-escuro">
            {reais(subtotal)}
          </div>
        </div>
      </div>
      )}

      {/* ── AS TRÊS FAIXAS DE METRAGEM ──────────────────────────────────────
          "Deixar abaixo do preço a tabela de preço (relativa às 3 tabelas que
          temos): 0-50, 50-100, 100+" (Rodrigo, 04/08/2026).

          A faixa em uso é destacada. Serve para a vendedora ver, na hora, que
          faltam poucos metros para o cliente cair na faixa melhor — é
          argumento de venda que só existe se estiver na tela. */}
      {precoFixo == null && (baseDaTabela || composicao?.ok === true) && (
        <div className="mt-3 rounded-lg border border-gray-200 bg-white p-3">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-gray-400">
            {porUnidade ? 'Tabela de preço por quantidade' : 'Tabela de preço por metragem'} · {ROTULO_TABELA[tabela]} · você está em{' '}
            {textoQuantidade(m2, porUnidade ? 'UN' : 'M')}
          </p>
          <div className="grid grid-cols-3 gap-2 text-center">
            {(['ABAIXO_50', 'ACIMA_50', 'ACIMA_100'] as const).map((f) => {
              const un = porUnidade ? 'peças' : 'm'
              const rotulo = f === 'ABAIXO_50' ? `até 50 ${un}` : f === 'ACIMA_50' ? `50 a 100 ${un}` : `acima de 100 ${un}`
              // ⚠️ AS TRÊS FAIXAS TÊM QUE SAIR DA MESMA ORIGEM DO PREÇO PRATICADO.
              //
              // Este bloco calculava sempre pela matriz. Com o preço vindo dos
              // insumos, a faixa destacada mostraria um valor e o campo de preço
              // logo acima mostraria outro — duas contas para o mesmo produto na
              // mesma tela, que é o jeito mais rápido de a vendedora perder a
              // confiança no número (e de negociar em cima do errado).
              const cheioF =
                composicao?.ok === true
                  ? precoCalculado(composicao.custo, motor.margens, f === 'ABAIXO_50' ? 1 : f === 'ACIMA_50' ? 50 : 100, tabela)
                  : precoComPintura(
                      { faixa: f, cheio: precoNaFaixa(baseDaTabela!.preco_cheio_base, f), piso: baseDaTabela!.preco_piso_base != null ? precoNaFaixa(baseDaTabela!.preco_piso_base, f) : null, descontoMaximoPct: null },
                      adicionalEletro,
                    )
              const atual = precoTabela?.faixa === f
              return (
                <div
                  key={f}
                  className={cls(
                    'rounded-lg border px-2 py-1.5',
                    atual ? 'border-verde bg-verde-claro/50' : 'border-gray-200 bg-gray-50',
                  )}
                >
                  <p className={cls('text-[10px] font-bold uppercase', atual ? 'text-verde-escuro' : 'text-gray-400')}>
                    {rotulo}
                  </p>
                  <p className={cls('text-sm font-extrabold', atual ? 'text-verde-escuro' : 'text-gray-600')}>
                    {reais(cheioF.cheio)}
                  </p>
                  <p className="text-[10px] text-gray-400">mín {cheioF.piso != null ? reais(cheioF.piso) : '—'}</p>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Produto que só existe na OUTRA tabela. Diz o que fazer, não só o que
          faltou — a saída é trocar o check lá em cima, não trocar de produto. */}
      {semPrecoNaTabela && (
        <p className="mt-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
          {avisoSemPreco(tabela)}
        </p>
      )}

      {abaixoDoMinimo && precoTabela?.piso != null && (
        <p className="mt-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
          Esse desconto passa do mínimo. O menor valor permitido é {reais(precoTabela.piso)}/{porQuanto}
          {precoTabela.descontoMaximoPct != null && ` — no máximo ${NUM_BR.format(precoTabela.descontoMaximoPct)}% de desconto`}.
        </p>
      )}
      <Aviso msg={erroLocal ? { ok: false, texto: erroLocal } : null} aoFechar={() => setErroLocal(null)} />
      {!formId && (
        <div className="mt-3 flex justify-end">
          <Btn type="submit" disabled={pendente}>
            {rotuloBotao}
          </Btn>
        </div>
      )}
    </form>
  )
}

/** Uma linha de medida: Quantidade × Comprimento + Pingadeira (Sim/Não → tamanho). */
function LinhaMedidaInput({
  linha,
  onChange,
  onRemover,
}: {
  linha: LinhaMedida
  onChange: (l: LinhaMedida) => void
  onRemover: (() => void) | null
}) {
  const comprimentoNum = Number(String(linha.comprimento).replace(',', '.'))
  const acimaDoTeto = Number.isFinite(comprimentoNum) && comprimentoNum > COMPRIMENTO_MAX_M

  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50/60 p-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold text-gray-500">Quantidade</span>
          <Input type="number" inputMode="numeric" min="0" step="1" value={linha.quantidade} onChange={(e) => onChange({ ...linha, quantidade: e.target.value })} placeholder="0" />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold text-gray-500">Comprimento (m)</span>
          {/* 🔴 O TETO APARECE NO CAMPO, não só no erro de envio.
              `max` dá as setinhas e a validação nativa do navegador; o aviso
              abaixo diz o número ANTES de a pessoa tentar salvar. Erro que só
              chega no envio faz a vendedora refazer a linha inteira — e foi
              assim que um "5000" passou batido no lugar de "5,00". */}
          <Input
            type="number"
            inputMode="decimal"
            min="0"
            max={COMPRIMENTO_MAX_M}
            step="0.01"
            value={linha.comprimento}
            onChange={(e) => onChange({ ...linha, comprimento: e.target.value })}
            placeholder="0,00"
            aria-invalid={acimaDoTeto || undefined}
            className={acimaDoTeto ? 'border-red-400 focus:border-red-500 focus:ring-red-400' : undefined}
          />
          {acimaDoTeto && (
            <span className="mt-1 block text-[11px] font-semibold text-red-700">
              Máximo {fmtComprimento(COMPRIMENTO_MAX_M)} m
            </span>
          )}
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold text-gray-500">Pingadeira</span>
          <Select value={linha.pingadeira ? 'sim' : 'nao'} onChange={(e) => onChange({ ...linha, pingadeira: e.target.value === 'sim' })}>
            <option value="nao">Não</option>
            <option value="sim">Sim</option>
          </Select>
        </label>
        {linha.pingadeira ? (
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold text-gray-500">Tam. pingadeira (cm)</span>
            <Input type="number" inputMode="decimal" min="0" step="0.5" value={linha.tamanhoPing} onChange={(e) => onChange({ ...linha, tamanhoPing: e.target.value })} placeholder="0" />
          </label>
        ) : (
          <div className="hidden sm:block" />
        )}
      </div>
      {onRemover && (
        <div className="mt-1 flex justify-end">
          <button type="button" onClick={onRemover} className="text-xs font-medium text-gray-400 transition hover:text-red-600">
            remover medida
          </button>
        </div>
      )}
    </div>
  )
}

// ── Modal: editar os dados comerciais do negócio ─────────────────────────────

function ModalEditarNegocio({
  negocio,
  temProdutos,
  pendente,
  onFechar,
  onSalvar,
}: {
  negocio: NegocioResumo
  temProdutos: boolean
  pendente: boolean
  onFechar: () => void
  onSalvar: (dados: {
    origem: string | null
    cidade: string | null
    contato_nome: string | null
    contato_telefone: string | null
    valor_estimado: number | null
    previsao_fechamento: string | null
  }) => void
}) {
  const [origem, setOrigem] = useState(negocio.origem ?? '')
  const [cidade, setCidade] = useState(negocio.cidade ?? '')
  const [contatoNome, setContatoNome] = useState(negocio.contatoNome ?? '')
  const [contatoTelefone, setContatoTelefone] = useState(negocio.contatoTelefone ?? '')
  const [previsao, setPrevisao] = useState(negocio.previsaoFechamento ? String(negocio.previsaoFechamento).slice(0, 10) : '')
  const [valor, setValor] = useState(negocio.valorEstimado != null ? String(negocio.valorEstimado) : '')

  function salvar() {
    const valorNum = valor.trim() ? Number(valor.replace(',', '.')) : null
    onSalvar({
      origem: origem.trim() || null,
      cidade: cidade.trim() || null,
      contato_nome: contatoNome.trim() || null,
      contato_telefone: contatoTelefone.trim() || null,
      // valor_estimado é ignorado no server quando há produtos (calculado por eles)
      valor_estimado: temProdutos ? null : valorNum != null && Number.isFinite(valorNum) ? valorNum : null,
      previsao_fechamento: previsao || null,
    })
  }

  return (
    <Modal onFechar={onFechar} titulo="Editar negócio" descricao="Ajuste os dados comerciais do negócio.">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {negocio.clienteNome ? (
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm sm:col-span-2">
            <span className="font-semibold text-gray-700">Cliente:</span> {negocio.clienteNome}
            {negocio.clienteTelefone ? ` · ${negocio.clienteTelefone}` : ''}
            <p className="mt-1 text-xs text-gray-400">Nome e telefone vêm do cadastro do cliente — edite lá se precisar.</p>
          </div>
        ) : (
          <>
            <label className="block">
              <Label>Contato</Label>
              <Input value={contatoNome} onChange={(e) => setContatoNome(e.target.value)} placeholder="Nome do contato" />
            </label>
            <label className="block">
              <Label>Telefone</Label>
              <Input value={contatoTelefone} onChange={(e) => setContatoTelefone(e.target.value)} placeholder="(00) 00000-0000" />
            </label>
          </>
        )}
        <label className="block">
          <Label>Origem</Label>
          <Input value={origem} onChange={(e) => setOrigem(e.target.value)} placeholder="Ex.: indicação, Google" />
        </label>
        <label className="block">
          <Label>Cidade</Label>
          <Input value={cidade} onChange={(e) => setCidade(e.target.value)} placeholder="Cidade" />
        </label>
        <label className="block">
          <Label>Previsão de fechamento</Label>
          <Input type="date" value={previsao} onChange={(e) => setPrevisao(e.target.value)} />
        </label>
        <label className="block">
          <Label>Valor estimado (R$)</Label>
          <Input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={temProdutos ? '' : valor}
            onChange={(e) => setValor(e.target.value)}
            disabled={temProdutos}
            placeholder="0,00"
          />
          {temProdutos && <p className="mt-1 text-xs text-gray-400">Calculado pelos produtos anexados.</p>}
        </label>
      </div>

      <div className="mt-5 flex justify-end gap-2">
        <Btn type="button" variante="fantasma" onClick={onFechar}>
          Cancelar
        </Btn>
        <Btn type="button" disabled={pendente} onClick={salvar}>
          Salvar
        </Btn>
      </div>
    </Modal>
  )
}
