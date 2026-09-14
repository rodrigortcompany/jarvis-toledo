'use client'

// Board do Funil comercial (Client Component). ARRASTA-E-SOLTA entre as colunas
// (HTML5 nativo, sem libs), CARD TODO CLICÁVEL abre o detalhe, e VALOR + PRODUTO
// em destaque. Toda mutação vai pelas server actions de ./actions.ts.
//
// Movimento (src/domain/crm):
//  Arraste o card pra outra coluna → moverEtapa. Soltar em VENDIDO abre o modal
//  de Ganho (forma de pagamento + entrada — Rodrigo, 11/08/2026) e chama
//  moverEtapa direto: o orçamento já existe (nasceu com o 1º produto), então
//  não há mais pedido novo pra gerar aqui — só falta registrar o acordo. O
//  card fica AMARELO até o financeiro liberar. Perder abre o mini-form.

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { usarPanHorizontal } from './usar-pan'
import { Badge, Btn, Card, Input, Label, Select, Textarea, Vazio, cls } from '@/components/ui'
import {
  COLUNAS_FUNIL,
  MOTIVOS_PERDA,
  TIPOS_FUNIL,
  diasParado,
  estiloLiberacao,
  estiloSelo,
  seloDocumento,
  sinalDoCard,
  dataDoSinal,
  SINAL_ROTULO,
  type SinalFollowUp,
  type TarefaDoCard,
  dataUltimaAtualizacao,
  temperatura,
  textoDiasParado,
  type CardNegocio,
  type ColunaFunil,
  type EtapaFunil,
  type MotivoPerda,
} from '@/domain/crm'
import { hrefDocumento, rotuloDocumento } from '@/domain/numeracao'
import { validarContatoMinimo } from '@/domain/contato-obrigatorio'
import { validarFechamento } from '@/domain/fechamento-venda'
import { FORMAS, type FormaPagamento } from '@/domain/forma-pagamento'
import { AVISO_CARTAO_SEM_PAPEL, ENTRADA_PADRAO_PCT, cartaoAceitaTabela } from '@/domain/taxa-cartao'
import { CamposCartao } from '@/app/painel/crm/campos-cartao'
import { BuscaCliente } from '@/components/busca-cliente'
// Apelido: este arquivo já tem um `type Aviso` local (a mensagem em si).
import { Aviso as PopupAviso } from '@/components/aviso'
import { BOARD, TEMP_ESTILO } from './estilos'
import type { VendedoraRow } from './shared'
import { criarNegocio, moverEtapa } from './actions'
import type { NovoNegocioPayload } from './tipos'

interface ClienteOpcao {
  id: string
  nome: string
  telefones?: string[] | null
}

interface Props {
  colunas: ColunaFunil[]
  vendedoras: VendedoraRow[]
  clientes: ClienteOpcao[]
  podeGerir: boolean
  /** `?novo=1` na URL — é por onde "+ Novo orçamento" entra no funil. */
  abrirNovo?: boolean
}

type Aviso = { ok: boolean; texto: string }

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** Data de hoje no fuso da fábrica, no client (só p/ calcular o esfriamento). */
function hojeLocalSP(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function proximaEtapa(etapa: EtapaFunil): EtapaFunil | null {
  const i = COLUNAS_FUNIL.indexOf(etapa)
  return i >= 0 && i < COLUNAS_FUNIL.length - 1 ? COLUNAS_FUNIL[i + 1] : null
}

/**
 * Pré-checagem do modal de Ganho: reaproveita a MESMA regra do servidor
 * (`validarFechamento`, src/domain/fechamento-venda.ts) só para a parte do
 * orçamento — `forma_pagamento`/`entrada_valor` aqui são valores neutros só
 * pra não disparar ESSA checagem. Sem isto a vendedora preenche forma de
 * pagamento e entrada pra só então descobrir, no retorno do servidor, que
 * faltava anexar produto — pior do que travar o botão de cara.
 */
function bloqueioParaGanhar(card: CardNegocio): string | null {
  const v = validarFechamento({
    forma_pagamento: 'x',
    entrada_valor: 0,
    valor_total: card.temPedido ? card.valorEstimado : null,
    tabela: card.tabela,
  })
  return v.ok ? null : v.motivo
}

// ── Board ───────────────────────────────────────────────────────────────────

export function FunilBoard({ colunas, vendedoras, clientes, podeGerir, abrirNovo = false }: Props) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [aviso, setAviso] = useState<Aviso | null>(null)
  // `?novo=1` abre o cadastro já aberto. É como "+ Novo orçamento" chega aqui:
  // criar orçamento é criar o lead, e a tela do lead é onde a cascata mora
  // (Rodrigo, 05/08/2026: "falei 10x pra ser iguais").
  const [novo, setNovo] = useState(abrirNovo)
  const [perdendo, setPerdendo] = useState<CardNegocio | null>(null)
  const [ganhando, setGanhando] = useState<CardNegocio | null>(null)
  const [arrastando, setArrastando] = useState<CardNegocio | null>(null)
  const [sobre, setSobre] = useState<EtapaFunil | null>(null)
  // Navegar entre as etapas puxando o board com o mouse. O hook ignora cards e
  // controles, para não roubar o arraste que MOVE o negócio de coluna.
  const pan = usarPanHorizontal()
  const hoje = hojeLocalSP()

  function avisar(ok: boolean, texto: string) {
    setAviso({ ok, texto })
  }

  function abrir(card: CardNegocio) {
    // CARD ABRE O ORÇAMENTO (Rodrigo, 04/08/2026: "a tela do CARD do CRM, quando
    // clica pra abrir, deveria ser a mesma tela do Orçamento").
    //
    // Onde tem documento, o documento É a tela da venda: traz itens, valores,
    // pagamento, liberação e a régua do funil com volta para o card. Lead ainda
    // sem orçamento continua abrindo o negócio — é lá que se monta o primeiro.
    // ⚠️ ROTA CERTA DE PRIMEIRA + de onde veio. Abrir sempre em /orcamentos/
    // fazia o documento já liberado bater no redirect que corrige a rota — uma
    // ida e volta à toa. E o `?de=funil` é o que faz o "Voltar" devolver ao
    // board em vez de despejar na lista (Rodrigo, 05/08/2026).
    router.push(
      card.pedidoId
        ? hrefDocumento({ id: card.pedidoId, numero: card.pedidoNumero, liberado_em: card.pedidoLiberadoEm }, 'funil')
        : `/painel/crm/${card.id}`,
    )
  }

  /** Mover para uma etapa (por drag-and-drop OU pelo botão Avançar). */
  function moverPara(card: CardNegocio, para: EtapaFunil) {
    if (para === card.etapa) return
    // 🔴 GANHO ABRE O MODAL DE FECHAMENTO (Rodrigo, 11/08/2026) — o servidor
    // agora exige forma de pagamento + entrada para aceitar VENDIDO. Se o
    // negócio nem tem orçamento com valor, nem abrimos o modal: avisamos
    // direto, senão a vendedora preenche tudo pra tomar erro no fim.
    if (para === 'VENDIDO') {
      const bloqueio = bloqueioParaGanhar(card)
      if (bloqueio) {
        avisar(false, bloqueio)
        return
      }
      setGanhando(card)
      return
    }
    iniciar(async () => {
      const r = await moverEtapa({ negocio_id: card.id, para })
      avisar(r.ok, r.msg)
    })
  }

  /**
   * Confirma o Ganho com os campos que o servidor exige (validarFechamento), e o
   * parcelamento quando a forma é cartão.
   *
   * ⚠️ Sobe só a ESCOLHA do parcelamento — taxa e valor do link o servidor
   * recalcula da tabela da operadora, em `moverEtapa`.
   */
  function ganhar(card: CardNegocio, forma: FormaPagamento, entrada: number, parcelas: number | null) {
    setGanhando(null)
    iniciar(async () => {
      const r = await moverEtapa({
        negocio_id: card.id,
        para: 'VENDIDO',
        forma_pagamento: forma,
        entrada_valor: entrada,
        cartao_parcelas: parcelas,
      })
      avisar(r.ok, r.msg)
    })
  }

  function avancar(card: CardNegocio) {
    const para = proximaEtapa(card.etapa)
    if (para) moverPara(card, para)
  }

  function soltarEm(etapa: EtapaFunil) {
    const card = arrastando
    setArrastando(null)
    setSobre(null)
    if (card) moverPara(card, etapa)
  }

  function perder(motivo: MotivoPerda, obs: string) {
    const card = perdendo
    if (!card) return
    setPerdendo(null)
    iniciar(async () => {
      const r = await moverEtapa({
        negocio_id: card.id,
        para: 'PERDIDO',
        motivo_perda: motivo,
        motivo_perda_obs: obs.trim() || null,
      })
      avisar(r.ok, r.msg)
    })
  }

  function criar(payload: NovoNegocioPayload) {
    iniciar(async () => {
      const r = await criarNegocio(payload)
      if (r.ok) {
        setNovo(false)
        // ABRE A TELA DO NEGÓCIO — que É a tela do orçamento. Quem acabou de
        // cadastrar o lead vai anexar produto agora; largar a pessoa no board
        // obrigava a caçar o card que ela mesma acabou de criar.
        router.push(`/painel/crm/${r.id}`)
      } else {
        avisar(false, r.erro)
      }
    })
  }

  return (
    <div>
      {/* Pop-up flutuante: a faixa empurrava o board pra baixo a cada ação. */}
      <PopupAviso msg={aviso} aoFechar={() => setAviso(null)} />

      {/* Toolbar */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <Btn type="button" variante="primario" onClick={() => setNovo(true)} disabled={pendente} data-novo-lead>
          + Novo lead
        </Btn>
        <span className="hidden text-xs text-gray-400 sm:inline">
          Arraste o card entre as colunas · clique nele pra abrir o orçamento · ao ganhar, informe forma de pagamento e entrada.
        </span>
      </div>

      {/* Colunas do funil (scroll horizontal, estilo Pipedrive).
          PAN POR ARRASTE — Rodrigo, 14/08/2026: "quero poder navegar, quando
          CLICO e arrasto pro lado (entre etapas)". Ver `usePanHorizontal`. */}
      <div
        ref={pan.ref}
        onPointerDown={pan.onPointerDown}
        // `select-none` SÓ enquanto arrasta: fixo, impediria copiar o nome do
        // cliente de dentro do card, que é coisa que se faz todo dia.
        className={cls(
          'flex gap-4 overflow-x-auto pb-3',
          pan.arrastando ? 'cursor-grabbing select-none' : 'cursor-grab',
        )}
      >
        {colunas.map((col) => (
          <ColunaFunilBoard
            key={col.etapa}
            coluna={col}
            hoje={hoje}
            pendente={pendente}
            arrastando={arrastando}
            sobre={sobre}
            onAbrir={abrir}
            onAvancar={avancar}
            onPerder={setPerdendo}
            onArrastarInicio={setArrastando}
            onArrastarFim={() => {
              setArrastando(null)
              setSobre(null)
            }}
            onSobre={setSobre}
            onSoltar={soltarEm}
          />
        ))}
      </div>

      {novo && (
        <ModalNovoLead
          vendedoras={vendedoras}
          clientes={clientes}
          podeGerir={podeGerir}
          pendente={pendente}
          onFechar={() => setNovo(false)}
          onCriar={criar}
        />
      )}

      {perdendo && (
        <ModalPerda card={perdendo} pendente={pendente} onFechar={() => setPerdendo(null)} onConfirmar={perder} />
      )}

      {ganhando && (
        <ModalGanho
          card={ganhando}
          pendente={pendente}
          onFechar={() => setGanhando(null)}
          onConfirmar={(forma, entrada, parcelas) => ganhar(ganhando, forma, entrada, parcelas)}
        />
      )}
    </div>
  )
}

// ── Coluna (alvo de soltar) ──────────────────────────────────────────────────

function ColunaFunilBoard({
  coluna,
  hoje,
  pendente,
  arrastando,
  sobre,
  onAbrir,
  onAvancar,
  onPerder,
  onArrastarInicio,
  onArrastarFim,
  onSobre,
  onSoltar,
}: {
  coluna: ColunaFunil
  hoje: string
  pendente: boolean
  arrastando: CardNegocio | null
  sobre: EtapaFunil | null
  onAbrir: (c: CardNegocio) => void
  onAvancar: (c: CardNegocio) => void
  onPerder: (c: CardNegocio) => void
  onArrastarInicio: (c: CardNegocio) => void
  onArrastarFim: () => void
  onSobre: (e: EtapaFunil) => void
  onSoltar: (e: EtapaFunil) => void
}) {
  const podeSoltar = arrastando != null && arrastando.etapa !== coluna.etapa
  const destaque = podeSoltar && sobre === coluna.etapa

  return (
    <div
      className={cls(BOARD.coluna, destaque && 'rounded-xl ring-2 ring-verde ring-offset-2')}
      onDragOver={(e) => {
        if (podeSoltar) {
          e.preventDefault()
          // Sem dropEffect o cursor mostra "proibido" mesmo onde pode soltar,
          // e a pessoa solta o card achando que não vai funcionar.
          e.dataTransfer.dropEffect = 'move'
          if (sobre !== coluna.etapa) onSobre(coluna.etapa)
        }
      }}
      onDrop={(e) => {
        e.preventDefault()
        onSoltar(coluna.etapa)
      }}
    >
      <div className={BOARD.header}>
        <div className={BOARD.headerAcento} />
        <div className={BOARD.headerConteudo}>
          <div className="flex items-center justify-between gap-2">
            <span className={BOARD.headerTitulo}>{coluna.rotulo}</span>
            <Badge v={coluna.cor}>{coluna.n}</Badge>
          </div>
          <div className={BOARD.headerValor}>{BRL.format(coluna.valor)}</div>
        </div>
      </div>

      {destaque && (
        <div className="mb-2 rounded-lg border-2 border-dashed border-verde/60 bg-verde-claro/50 py-3 text-center text-xs font-bold text-verde-escuro">
          Soltar em {coluna.rotulo}
        </div>
      )}

      {coluna.n === 0 ? (
        <Card>
          <Vazio msg={podeSoltar ? 'Solte aqui' : 'Sem negócios aqui'} />
        </Card>
      ) : (
        <div className="space-y-2.5">
          {coluna.cards.map((card) => (
            <CardFunil
              key={card.id}
              card={card}
              hoje={hoje}
              pendente={pendente}
              arrastandoId={arrastando?.id ?? null}
              onAbrir={onAbrir}
              onAvancar={onAvancar}
              onPerder={onPerder}
              onArrastarInicio={onArrastarInicio}
              onArrastarFim={onArrastarFim}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// ── Card (arrastável + clicável) ─────────────────────────────────────────────

function CardFunil({
  card,
  hoje,
  pendente,
  arrastandoId,
  onAbrir,
  onAvancar,
  onPerder,
  onArrastarInicio,
  onArrastarFim,
}: {
  card: CardNegocio
  hoje: string
  pendente: boolean
  arrastandoId: string | null
  onAbrir: (c: CardNegocio) => void
  onAvancar: (c: CardNegocio) => void
  onPerder: (c: CardNegocio) => void
  onArrastarInicio: (c: CardNegocio) => void
  onArrastarFim: () => void
}) {
  const temp = temperatura(card.atualizadoISO, hoje, card.etapa)
  const dataAtualizacao = dataUltimaAtualizacao(card.atualizadoISO)
  const estilo = temp ? TEMP_ESTILO[temp] : null
  const prox = proximaEtapa(card.etapa)
  const frio = temp === 'FRIO'
  const vendido = card.etapa === 'VENDIDO'
  // Liberação financeira (mapa mental 1.2): amarelo aguardando, verde liberado.
  const liberacao = card.liberacao ?? 'N_A'
  const aguardando = liberacao === 'AGUARDANDO'
  // SELO DO DOCUMENTO: mostra ORC/PEDIDO + número assim que o documento existe,
  // em QUALQUER etapa (Rodrigo, 05/08/2026). Antes só aparecia em VENDIDO, e a
  // vendedora com o ORC na mão não achava o número sem abrir o negócio.
  const selo = estiloSelo(
    seloDocumento({ etapa: card.etapa, numero: card.pedidoNumero, liberadoEm: card.pedidoLiberadoEm }),
  )
  const numeroDoc = rotuloDocumento({
    numero: card.pedidoNumero,
    criado_em: card.pedidoCriadoEm,
    liberado_em: card.pedidoLiberadoEm,
  })
  const temValor = card.valorEstimado != null && card.valorEstimado > 0

  return (
    <div
      draggable={!pendente && !aguardando}
      onDragStart={(e) => {
        // ⚠️ setData É OBRIGATÓRIO. Sem ele o navegador não inicia o arrasto —
        // o card tinha draggable e onDragStart desde o começo, mas nada se
        // movia porque o HTML5 drag-and-drop só "pega" quando há dado no
        // dataTransfer. Era por isso que arrastar não funcionava.
        e.dataTransfer.setData('text/plain', card.id)
        e.dataTransfer.effectAllowed = 'move'
        onArrastarInicio(card)
      }}
      onDragEnd={onArrastarFim}
      onClick={() => onAbrir(card)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onAbrir(card)
        }
      }}
      className={cls(
        'group cursor-pointer rounded-lg border bg-white p-3 shadow-sm transition hover:-translate-y-px hover:border-verde/50 hover:shadow-md active:cursor-grabbing',
        arrastandoId === card.id && 'opacity-40 ring-2 ring-verde',
        aguardando
          ? 'border-[#e8ec00] bg-[#fffde0] ring-2 ring-[#fbff00]'
          : vendido
            ? 'border-verde/40 ring-1 ring-verde/20'
            : frio
              ? 'border-red-200'
              : 'border-gray-200',
      )}
    >
      {/* Cliente */}
      <div className="flex items-start justify-between gap-2">
        <div className="truncate text-sm font-bold text-grafite group-hover:text-verde-escuro">{card.cliente}</div>
        {/* O sinal fica na linha do NOME, à direita: é onde o olho já passa ao
            varrer a coluna, e não disputa espaço com o valor. */}
        <SinalCard tarefas={card.tarefas} hoje={hoje} />
      </div>

      {/* SELO DO DOCUMENTO — o número aparece assim que o documento existe, não
          só quando vira pedido (Rodrigo, 05/08/2026: "quando for feito orçamento
          quero o número do orçamento, igual tá o pedido"). */}
      {selo && (
        <div className="mt-1.5">
          {selo.pulsa ? (
            /* Amarelo neon pulsando (pedido do Rodrigo): no meio de um board cheio,
               o card travado no financeiro tem que dar na vista de longe. */
            <span className="tag-aguardando-liberacao inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] uppercase">
              ⏳ {selo.tag} · {numeroDoc}
            </span>
          ) : (
            <Badge v={selo.v}>
              {selo.v === 'verde' ? '✓ ' : ''}
              {selo.tag} · {numeroDoc}
            </Badge>
          )}
        </div>
      )}

      {/* VALOR na cara */}
      <div className="mt-0.5">
        {temValor ? (
          <span className="text-lg font-extrabold text-verde-escuro tnum">{BRL.format(card.valorEstimado!)}</span>
        ) : (
          <span className="text-xs font-semibold text-gray-400">sem valor — anexe produtos</span>
        )}
      </div>

      {/* PRODUTO na cara */}
      {card.produtoResumo && (
        <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-gray-700">
          <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-verde" />
          <span className="truncate">{card.produtoResumo}</span>
        </div>
      )}

      {/* Cidade · vendedor */}
      {(card.cidade || card.vendedor) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-gray-500">
          {card.cidade && <span>{card.cidade}</span>}
          {card.cidade && card.vendedor && <span className="text-gray-300">·</span>}
          {card.vendedor && <span>{card.vendedor}</span>}
        </div>
      )}

      {/* Temperatura (esfriamento) + data da última mexida + origem */}
      {/* ⚠️ `dataAtualizacao` entra na condição: card GANHO/PERDIDO não tem
          temperatura (o esfriamento não se aplica a venda fechada), e sem isto
          a data sumiria justamente das colunas do fim do funil. */}
      {(estilo || dataAtualizacao || card.origem) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {estilo && (
            <span className={cls('inline-flex items-center gap-1 text-[11px] font-bold', estilo.classe)}>
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-current" />
              {estilo.rotulo} · {textoDiasParado(diasParado(card.atualizadoISO, hoje))}
            </span>
          )}
          {/* A DATA, além do "há N dias". São perguntas diferentes: o relativo
              diz se está esquecido, a data diz QUANDO foi — que é o que se
              confere com a agenda e o WhatsApp (Rodrigo, 05/08/2026). */}
          {dataAtualizacao && (
            <span className="text-[10px] text-gray-400" title="Última atualização do lead">
              atualizado {dataAtualizacao}
            </span>
          )}
          {card.origem && (
            <span className="inline-flex items-center rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-gray-500">
              {card.origem}
            </span>
          )}
        </div>
      )}

      {/* Ações — stopPropagation pra não abrir o card ao clicar */}
      <div className="mt-2.5 flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
        {prox === 'VENDIDO' ? (
          <BotaoMini
            onClick={() => onAvancar(card)}
            disabled={pendente}
            titulo="Marcar venda — pede forma de pagamento e entrada"
            className="bg-verde text-white hover:bg-verde-escuro"
          >
            Ganhar venda
          </BotaoMini>
        ) : prox ? (
          <BotaoMini
            onClick={() => onAvancar(card)}
            disabled={pendente}
            titulo="Avançar etapa"
            className="bg-grafite text-white hover:bg-grafite-800"
          >
            Avançar →
          </BotaoMini>
        ) : null}

        {!vendido && (
          <BotaoMini
            onClick={() => onPerder(card)}
            disabled={pendente}
            titulo="Marcar como perdido"
            className="ml-auto text-red-600 hover:bg-red-50"
          >
            Perder
          </BotaoMini>
        )}
      </div>
    </div>
  )
}

function BotaoMini({
  children,
  onClick,
  disabled,
  className,
  titulo,
}: {
  children: React.ReactNode
  onClick: () => void
  disabled?: boolean
  className: string
  titulo?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={titulo}
      className={cls('inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-bold transition disabled:opacity-40', className)}
    >
      {children}
    </button>
  )
}

// ── Modais ──────────────────────────────────────────────────────────────────

function Modal({ children, onFechar }: { children: React.ReactNode; onFechar: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md">
        <Card className="p-5">{children}</Card>
      </div>
    </div>
  )
}

function ModalNovoLead({
  vendedoras,
  clientes,
  podeGerir,
  pendente,
  onFechar,
  onCriar,
}: {
  vendedoras: VendedoraRow[]
  clientes: ClienteOpcao[]
  podeGerir: boolean
  pendente: boolean
  onFechar: () => void
  onCriar: (p: NovoNegocioPayload) => void
}) {
  const [modo, setModo] = useState<'contato' | 'cliente'>('contato')
  const [nome, setNome] = useState('')
  const [telefone, setTelefone] = useState('')
  const [clienteId, setClienteId] = useState('')
  // FUNIL É CONSEQUÊNCIA, NÃO ESCOLHA (Rodrigo, 04/08/2026: "se já é cadastrado
  // então = Cliente Recorrente; se for lead novo = então lead novo").
  //
  // Era um select à parte, e nada impedia marcar "recorrente" num contato novo —
  // ou o contrário. Quem já está na carteira É recorrente por definição; o que
  // define é de onde o lead veio, não uma segunda opinião de quem digita.
  const tipoFunil: (typeof TIPOS_FUNIL)[number]['valor'] = modo === 'cliente' ? 'RECORRENCIA' : 'NOVO'
  const [origem, setOrigem] = useState('')
  const [cidade, setCidade] = useState('')
  const [vendedorId, setVendedorId] = useState('')

  // CONTATO MÍNIMO (Rodrigo, 04/08/2026): nome, WhatsApp e cidade obrigatórios
  // no cadastro NOVO. Cliente já na carteira passa direto — o telefone dele já
  // está no cadastro, e re-exigir aqui só faria alguém inventar um número.
  // O servidor revalida (domain/contato-obrigatorio): isto é só o botão.
  const invalido =
    modo === 'contato'
      ? !validarContatoMinimo({ nome, telefone, cidade }).ok
      : // CLIENTE JÁ CADASTRADO NÃO REPETE DADO (Rodrigo, 04/08/2026: "quando já
        // é cliente cadastrado, não deveria pedir cidade, nome, nada... já tem
        // cadastro"). Nome, telefone e endereço estão na ficha dele; pedir de
        // novo é digitação dupla e abre espaço para as duas versões divergirem.
        clienteId === ''

  function enviar() {
    if (invalido) return
    const cliente: NovoNegocioPayload['cliente'] =
      modo === 'cliente' && clienteId
        ? { id: clienteId }
        : { contato: { nome: nome.trim(), telefone: telefone.trim() || null } }
    onCriar({
      cliente,
      vendedor_id: podeGerir ? vendedorId || null : null,
      tipo_funil: tipoFunil,
      origem: origem.trim() || null,
      cidade: cidade.trim() || null,
    })
  }

  return (
    <Modal onFechar={onFechar}>
      <h3 className="text-base font-bold text-grafite">Novo lead</h3>
      <p className="mt-1 text-sm text-gray-500">
        Entra na coluna Lead.{' '}
        {modo === 'contato'
          ? 'Nome, WhatsApp e cidade são obrigatórios — sem telefone não há follow-up, sem cidade não há frete.'
          : 'Os dados vêm do cadastro do cliente.'}
      </p>

      {/* Alterna contato avulso x cliente já cadastrado */}
      <div className="mt-4 inline-flex rounded-lg border border-gray-300 p-0.5 text-sm">
        <button
          type="button"
          onClick={() => setModo('contato')}
          className={cls('rounded-md px-3 py-1 font-semibold transition', modo === 'contato' ? 'bg-verde text-white' : 'text-gray-600 hover:bg-gray-50')}
        >
          Contato novo
        </button>
        <button
          type="button"
          onClick={() => setModo('cliente')}
          className={cls('rounded-md px-3 py-1 font-semibold transition', modo === 'cliente' ? 'bg-verde text-white' : 'text-gray-600 hover:bg-gray-50')}
        >
          Cliente existente
        </button>
      </div>

      {modo === 'contato' ? (
        <div className="mt-3 space-y-3">
          <label className="block">
            <Label>Nome do contato *</Label>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="ex.: João da Silva" autoFocus />
          </label>
          <label className="block">
            <Label>WhatsApp *</Label>
            <Input value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="(19) 9 9999-9999" inputMode="tel" />
          </label>
        </div>
      ) : (
        <label className="mt-3 block">
          <Label>Cliente</Label>
          {/* Busca por nome OU celular, filtrando ao digitar (mapa mental 1.1) —
              era um <select> com a base inteira. */}
          <BuscaCliente clientes={clientes} valor={clienteId} onEscolher={setClienteId} autoFocus />
        </label>
      )}

      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="block">
          <Label>Funil</Label>
          <p className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-semibold text-gray-700">
            {TIPOS_FUNIL.find((t) => t.valor === tipoFunil)?.rotulo ?? tipoFunil}
          </p>
          <span className="mt-0.5 block text-[11px] text-gray-400">
            {modo === 'cliente' ? 'cliente já na carteira' : 'contato novo'}
          </span>
        </div>
        {modo === 'contato' ? (
          <label className="block">
            <Label>Cidade *</Label>
            <Input value={cidade} onChange={(e) => setCidade(e.target.value)} placeholder="ex.: Itapira" />
          </label>
        ) : (
          <p className="self-end pb-2 text-xs text-gray-400">Cidade e telefone vêm do cadastro do cliente.</p>
        )}
      </div>

      <label className="mt-3 block">
        <Label>Origem (opcional)</Label>
        <Input value={origem} onChange={(e) => setOrigem(e.target.value)} placeholder="ex.: Indicação, WhatsApp, feira" />
      </label>

      {podeGerir && (
        <label className="mt-3 block">
          <Label>Vendedora (opcional)</Label>
          <Select value={vendedorId} onChange={(e) => setVendedorId(e.target.value)}>
            <option value="">Atribuir a mim</option>
            {vendedoras.map((v) => (
              <option key={v.user_id} value={v.user_id}>
                {v.nome}
              </option>
            ))}
          </Select>
        </label>
      )}

      <div className="mt-5 flex justify-end gap-2">
        <Btn type="button" variante="fantasma" onClick={onFechar}>
          Cancelar
        </Btn>
        <Btn type="button" variante="primario" disabled={pendente || invalido} onClick={enviar}>
          Criar lead
        </Btn>
      </div>
    </Modal>
  )
}

function ModalPerda({
  card,
  pendente,
  onFechar,
  onConfirmar,
}: {
  card: CardNegocio
  pendente: boolean
  onFechar: () => void
  onConfirmar: (motivo: MotivoPerda, obs: string) => void
}) {
  // ⚠️ COMEÇA VAZIO (Rodrigo, 04/08/2026: "não pode vir um motivo PADRÃO aqui,
  // precisa esperar a vendedora selecionar").
  //
  // Vinha "Preço" pré-selecionado: bastava confirmar sem ler, e o relatório de
  // perdas passava a dizer que quase tudo se perde por preço — quando na
  // verdade ninguém escolheu. Motivo com padrão não é dado, é ruído com cara
  // de estatística.
  const [motivo, setMotivo] = useState<MotivoPerda | ''>('')
  const [obs, setObs] = useState('')
  const faltaObs = motivo === 'OUTRO' && obs.trim() === ''
  const semMotivo = motivo === ''

  return (
    <Modal onFechar={onFechar}>
      <h3 className="text-base font-bold text-grafite">Marcar como perdido</h3>
      <p className="mt-1 text-sm text-gray-500">
        <span className="font-semibold text-gray-700">{card.cliente}</span> sai do funil. O motivo fica no histórico.
      </p>
      <label className="mt-4 block">
        <Label>Motivo da perda</Label>
        <Select value={motivo} onChange={(e) => setMotivo(e.target.value as MotivoPerda | '')}>
          <option value="">Escolha o motivo…</option>
          {MOTIVOS_PERDA.map((m) => (
            <option key={m.valor} value={m.valor}>
              {m.rotulo}
            </option>
          ))}
        </Select>
      </label>
      <label className="mt-3 block">
        <Label>Observação {motivo === 'OUTRO' ? '(obrigatória)' : '(opcional)'}</Label>
        <Textarea value={obs} onChange={(e) => setObs(e.target.value)} placeholder="O que aconteceu?" />
      </label>
      <div className="mt-5 flex justify-end gap-2">
        <Btn type="button" variante="fantasma" onClick={onFechar}>
          Voltar
        </Btn>
        <Btn
          type="button"
          variante="perigo"
          disabled={pendente || semMotivo || faltaObs}
          onClick={() => motivo !== '' && onConfirmar(motivo, obs)}
        >
          Confirmar perda
        </Btn>
      </div>
    </Modal>
  )
}

/**
 * MODAL DE GANHO — forma de pagamento + entrada (Rodrigo, 11/08/2026): "quando
 * mover para a parte de Ganho vai pedir qual é a forma de pagamento, quanto
 * que é o valor de entrada, e daí sim vai ficar em amarelo, vai passar pela
 * aprovação... após aprovado vai entrar para o PCP na produção."
 *
 * Forma de pagamento reaproveita a lista de `domain/forma-pagamento.ts`
 * (Dinheiro/PIX/Cartão — já usada no registro de pagamento dos pedidos), em
 * vez de inventar uma lista nova só para este modal.
 */
function ModalGanho({
  card,
  pendente,
  onFechar,
  onConfirmar,
}: {
  card: CardNegocio
  pendente: boolean
  onFechar: () => void
  onConfirmar: (forma: FormaPagamento, entrada: number, parcelas: number | null) => void
}) {
  // ⚠️ COMEÇA VAZIO, mesma regra do motivo de perda (Rodrigo, 04/08/2026): uma
  // forma pré-marcada deixaria confirmar sem a vendedora realmente escolher.
  const [forma, setForma] = useState<FormaPagamento | ''>('')
  const [entradaTxt, setEntradaTxt] = useState('')
  const [parcelas, setParcelas] = useState<number | null>(null)
  const total = card.valorEstimado ?? 0
  const entradaNum = entradaTxt.trim() === '' ? 0 : Number(entradaTxt.replace(',', '.'))
  // Texto que não vira número (ex.: "abc") não pode virar 0 silenciosamente —
  // isso deixaria passar uma entrada inválida como se fosse "sem entrada".
  const entradaEhNumero = Number.isFinite(entradaNum)
  // Mesma regra do servidor (validarFechamento) — o botão só libera quando o
  // SERVIDOR de fato aceitaria, sem reescrever as três checagens aqui.
  const validacao = validarFechamento({
    forma_pagamento: forma || null,
    entrada_valor: entradaEhNumero ? entradaNum : -1,
    valor_total: total,
    cartao_parcelas: parcelas,
    tabela: card.tabela,
  })
  const cartaoLiberado = cartaoAceitaTabela(card.tabela)

  /**
   * Cartão traz a entrada da PROPOSTA (`orc_entrada_pct`, 30% por padrão desde
   * 14/09/2026) para o campo de entrada — e só se ele estiver vazio, para não
   * apagar o que a vendedora já digitou. Mesma decisão do modal do painel do
   * negócio; ver a nota longa lá.
   */
  function trocarForma(nova: FormaPagamento | '') {
    setForma(nova)
    if (nova !== 'CARTAO') {
      setParcelas(null)
      return
    }
    if (entradaTxt.trim() === '' && total > 0) {
      const pct = card.entradaPctProposta ?? ENTRADA_PADRAO_PCT
      setEntradaTxt((Math.round(((total * pct) / 100) * 100) / 100).toFixed(2))
    }
  }

  return (
    <Modal onFechar={onFechar}>
      <h3 className="text-base font-bold text-grafite">Marcar como Ganho</h3>
      <p className="mt-1 text-sm text-gray-500">
        <span className="font-semibold text-gray-700">{card.cliente}</span> fica com a tarjinha amarela até a
        aprovação (Kaique, Jefferson ou financeiro) — depois entra para o PCP.
      </p>
      <label className="mt-4 block">
        <Label>Forma de pagamento</Label>
        <Select value={forma} onChange={(e) => trocarForma(e.target.value as FormaPagamento | '')}>
          <option value="">Escolha a forma…</option>
          {FORMAS.map((f) => {
            // Mesma decisão do modal do painel do negócio: cartão visível e
            // desabilitado, com a regra no rótulo, em vez de sumir da lista.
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
          Total do orçamento: {BRL.format(total)} — a entrada não pode passar disso.
        </span>
      </label>
      {forma === 'CARTAO' && (
        <CamposCartao
          total={total}
          entrada={entradaEhNumero ? entradaNum : 0}
          parcelas={parcelas}
          onParcelas={setParcelas}
        />
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Btn type="button" variante="fantasma" onClick={onFechar}>
          Voltar
        </Btn>
        <Btn
          type="button"
          variante="primario"
          disabled={pendente || forma === '' || !validacao.ok}
          onClick={() => forma !== '' && onConfirmar(forma, entradaEhNumero ? entradaNum : 0, parcelas)}
        >
          Confirmar Ganho
        </Btn>
      </div>
    </Modal>
  )
}

/**
 * SINAL DE FOLLOW-UP — o círculo no canto do card.
 *
 * Rodrigo (07/08/2026), print do Pipedrive: verde/direita = tarefa hoje ·
 * vermelho/esquerda = atrasada · cinza/direita = próxima · amarelo = agendar.
 *
 * ⚠️ A SETA APONTA PARA TRÁS no atraso de propósito: é a única que anda contra
 * a leitura, e o olho tropeça nela. Um card em dívida não pode parecer igual a
 * um card em dia.
 *
 * ⚠️ `title` nativo, não tooltip de biblioteca: o board já é pesado (um card
 * por negócio, com drag-and-drop) e nenhuma dependência nova se paga por um
 * texto que aparece ao passar o mouse.
 */
function SinalCard({ tarefas, hoje }: { tarefas: TarefaDoCard[] | undefined; hoje: string }) {
  const sinal = sinalDoCard(tarefas ?? [], hoje)
  const quando = dataDoSinal(tarefas ?? [], hoje)

  const estilo: Record<SinalFollowUp, string> = {
    ATRASADA: 'bg-red-500 text-white',
    HOJE: 'bg-verde text-white',
    FUTURA: 'bg-gray-200 text-gray-500',
    SEM_ATIVIDADE: 'bg-amber-100 text-amber-600',
  }

  // dd/mm no title: "atrasada" sem data não diz se é de ontem ou do mês passado.
  const dataBR = quando ? quando.slice(8, 10) + '/' + quando.slice(5, 7) : null
  const titulo = SINAL_ROTULO[sinal] + (dataBR ? ` · ${dataBR}` : '')

  return (
    // ⚠️ TOOLTIP PRÓPRIO, não o `title` do navegador. O nativo tem ~1s de atraso
    // FIXO — o navegador não deixa mudar — e num board que se varre com o olho
    // isso faz a informação chegar depois que a pessoa já seguiu adiante
    // (Rodrigo, 07/08/2026: "deve aparecer mais rápido! tá meio lerdo").
    //
    // `group/sinal` nomeado: o card inteiro já é um `group`, e sem nomear o
    // tooltip abriria ao passar o mouse em qualquer canto do card.
    <span className="group/sinal relative inline-flex shrink-0">
      <span
        role="img"
        aria-label={titulo}
        className={cls('inline-flex h-6 w-6 items-center justify-center rounded-full', estilo[sinal])}
      >
        {sinal === 'SEM_ATIVIDADE' ? (
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden>
            <path d="M12 3.2 1.6 21h20.8L12 3.2zm0 5.6c.6 0 1 .4 1 1v4.4a1 1 0 1 1-2 0V9.8c0-.6.4-1 1-1zm0 8.2a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4z" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            {sinal === 'ATRASADA' ? <path d="M15 6l-6 6 6 6" /> : <path d="M9 6l6 6-6 6" />}
          </svg>
        )}
      </span>

      {/* Sai à ESQUERDA: o sinal fica na borda direita do card, e abrir para o
          lado de fora jogaria o texto para debaixo da coluna vizinha.
          `pointer-events-none` para o tooltip não roubar o clique do card. */}
      <span
        role="tooltip"
        className="pointer-events-none absolute right-full top-1/2 z-30 mr-2 hidden -translate-y-1/2 whitespace-nowrap rounded-md bg-grafite px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-lg group-hover/sinal:block"
      >
        {titulo}
      </span>
    </span>
  )
}
