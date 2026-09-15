// Payloads client↔server do CRM. Sem imports de Next/Supabase (client-safe).

import type { EtapaFunil, TipoFunil, MotivoPerda } from '@/domain/crm'
import type { EntregaDoGanho } from '@/domain/acordo-do-ganho'
import type { CadastroParaNota } from '@/domain/cadastro-do-cliente'

/**
 * `aviso` é para o caso que deu certo MAS o usuário precisa saber de algo — hoje
 * usado na troca com papel ↔ sem papel, que reprecifica o que consegue e precisa
 * dizer o que ficou de fora. Sem esse canal, a alternativa era transformar um
 * sucesso parcial em erro (mentira) ou engolir a informação (pior).
 */
export type ResultadoCRM = { ok: true; id: string; aviso?: string } | { ok: false; erro: string }
export type RespostaCRM = { ok: boolean; msg: string }

export interface NovoNegocioPayload {
  /** Cliente existente OU contato avulso (lead rápido, 10s — PLANO 2.2). */
  cliente: { id: string } | { contato: { nome: string; telefone: string | null } }
  vendedor_id: string | null
  tipo_funil: TipoFunil
  origem: string | null
  cidade: string | null
}

export interface NovaAtividadePayload {
  negocio_id: string
  tipo: 'NOTA' | 'LIGACAO' | 'TAREFA' | 'ORCAMENTO_ENVIADO' | 'WHATSAPP' | 'VISITA' | 'OUTRO'
  texto: string | null
  /** yyyy-mm-dd — obrigatório para TAREFA. */
  data_tarefa: string | null
}

export interface MoverEtapaPayload {
  negocio_id: string
  para: EtapaFunil
  /** obrigatório quando para = PERDIDO */
  motivo_perda?: MotivoPerda | null
  motivo_perda_obs?: string | null
  /**
   * Obrigatórios quando para = VENDIDO (Rodrigo, 11/08/2026): "quando mover
   * para a parte de Ganho vai pedir qual é a forma de pagamento, quanto que é
   * o valor de entrada". A venda fica AMARELA até alguém com permissão aprovar.
   */
  forma_pagamento?: string | null
  entrada_valor?: number | null
  /**
   * Em quantas vezes o SALDO foi parcelado no link do cartão. Só faz sentido
   * quando `forma_pagamento` é CARTAO — em qualquer outra forma o servidor
   * ignora, porque parcelamento de PIX não existe e gravá-lo criaria uma
   * condição que ninguém combinou. Ver `domain/taxa-cartao.ts`.
   */
  cartao_parcelas?: number | null
  /**
   * O ACORDO DO GANHO (Rodrigo, 15/09/2026): "assim que arrastar pra dentro da
   * etapa GANHO, precisa solicitar todas essas informações". `forma_pagamento`
   * acima é o meio do SALDO; a entrada tem o seu. Ver `domain/acordo-do-ganho`.
   */
  entrada_forma?: string | null
  obs_pagamento?: string | null
  entrega?: EntregaDoGanho | null
  /**
   * Cadastro do cliente para a nota — só venda COM PAPEL (Rodrigo, 15/09/2026:
   * "se tiver COM PAPEL (NF) aí é obrigatório esses dados"). Sem papel, ignorado.
   * Ver `domain/cadastro-do-cliente`.
   */
  cliente?: CadastroParaNota | null
  /**
   * PRAZO combinado com o cliente, em ISO (Rodrigo, 15/09/2026: "Adicionar
   * PRAZO/PREVISÃO na tela de GANHO"). Vira `data_maxima_entrega` do pedido — a
   * promessa do comercial — e sai na folha de produção como Data Prevista.
   */
  data_prevista?: string | null
}

/** O que o Ganho já conhece do pedido e do cliente (`dadosParaGanho`). Tudo texto: vai direto para os campos. */
export interface DadosConhecidosDoGanho {
  retira: boolean | null
  /** Prazo já gravado no pedido (ISO), para confirmar. */
  dataPrevista: string | null
  endereco: { cep: string; logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string; referencia: string } | null
  cliente: {
    nome: string
    documento: string
    inscricaoEstadual: string
    semInscricaoEstadual: boolean
    email: string
    /** `null` = o mesmo da entrega (ou ainda não escolhido). */
    endereco: { cep: string; logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string } | null
  } | null
}

/** Cadastro de vendedora (cria auth user + perfil). Admin-only. */
export interface NovaVendedoraPayload {
  nome: string
  email: string
  senha: string
  papel: 'vendedor' | 'pcp' | 'producao' | 'logistica' | 'financeiro' | 'admin'
}

/** Uma medida do produto no orçamento (quantidade × comprimento + pingadeira). */
export interface MedidaNegocio {
  quantidade: number
  comprimento_m: number
  pingadeira: boolean
  /** Tamanho da pingadeira em cm (só quando pingadeira = true). */
  tamanho_pingadeira_cm: number | null
}

/** Anexar um produto do catálogo (ou item livre) ao negócio, por MEDIDAS.
 *  O m² é calculado no servidor a partir das medidas × largura útil do produto. */
export interface ProdutoNegocioPayload {
  negocio_id: string
  produto_id: string | null
  descricao: string | null
  acabamento: string | null
  medidas: MedidaNegocio[]
  preco_metro: number | null
  desconto_pct: number
  /** Cascata do mapa mental 2.1 — resolve a linha da matriz de preço. */
  tipo_telha?: string | null
  maquina?: string | null
  espessura_mm?: number | null
  cor_interna?: string | null
  cor_externa?: string | null
  /** Pintura eletrostática por face (nome da cor). Cobrada em R$/metro. */
  eletrostatica_superior?: string | null
  eletrostatica_inferior?: string | null
  /**
   * PEÇA POR UNIDADE (parafuso, cumieira — 15/09/2026): quantas peças. Só vale
   * quando o PRODUTO do cadastro é vendido por unidade; quem decide é o servidor,
   * lendo o cadastro, nunca este campo. Em telha fica vazio e valem as medidas.
   */
  quantidade_pecas?: number | null
}

/** Editar campos do negócio (dados comerciais, valor manual, previsão). */
export interface EditarNegocioPayload {
  negocio_id: string
  origem: string | null
  cidade: string | null
  contato_nome: string | null
  contato_telefone: string | null
  valor_estimado: number | null
  previsao_fechamento: string | null
}
