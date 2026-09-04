/**
 * COM PAPEL × SEM PAPEL — as DUAS tabelas de preço da planilha do Kaique.
 *
 * PEDIDO (Rodrigo, 04/08/2026): "Precisamos adicionar um campo de CHECK antes do
 * PRODUTO — COM PAPEL e SEM PAPEL (seria para identificar COM NF ou SEM NF). E
 * então, se SEM NF → VALOR menor da planilha. COM NF → Valor maior. Tem isso na
 * planilha, tudo separadinho." · "puxando valor com nf e sem nf (da planilha)".
 *
 * ⚠️ ISSO REVERTE UMA DECISÃO ANTERIOR DELE, e o histórico importa para quem ler
 * depois. Em 27/07/2026 a ordem foi o oposto: "Não coloca sem NF escrito
 * claramente. Coloca apenas o VALOR CHEIO, e depois o máximo que as medidas
 * conseguem abaixar o valor". Por isso a coluna "sem NF" da planilha entrou no
 * banco disfarçada de PISO (`preco_piso_base`) e o sistema passou a apresentar as
 * duas tabelas como se fossem teto e chão de UMA negociação.
 *
 * O efeito colateral disso ficou escondido até hoje: uma vendedora descendo até
 * o "mínimo" estava, na verdade, praticando o preço de venda SEM NOTA — e ainda
 * assim emitindo nota. O desconto parecia autorizado porque a tela chamava
 * aquilo de piso.
 *
 * A PARTIR DAQUI as duas tabelas são explícitas e o vocabulário é o do Rodrigo:
 * "com papel" e "sem papel".
 *
 *   preco_cheio_base → planilha `preco_nf_mais100`      (COM PAPEL, valor maior)
 *   preco_piso_base  → planilha `preco_sem_nf_mais100`  (SEM PAPEL, valor menor)
 *
 * Conferido linha a linha em `docs/dados/precificacao_itens.csv`: TELHA SIMPLES
 * TM25/1020 Natural 0,40 → 43,40 com NF / 38,47 sem NF, exatamente os valores
 * que estão no banco. Nada aqui foi derivado nem arredondado por mim.
 *
 * ⚠️ Os NOMES DAS COLUNAS do banco continuam `preco_cheio_base`/`preco_piso_base`
 * de propósito: renomear coluna usada por 437 linhas de matriz, itens já
 * gravados e telas de cadastro é risco sem retorno. O nome errado morre aqui —
 * quem lê a matriz passa por esta função e recebe o conceito certo.
 */

import type { BasePreco } from '@/domain/precificacao'

export type TabelaPreco = 'COM_NF' | 'SEM_NF' | 'REVENDA'

export const TABELA_PADRAO: TabelaPreco = 'COM_NF'

/**
 * Como a tabela aparece DENTRO DE UMA FRASE — mensagem de confirmação, aviso,
 * cabeçalho da tabela de faixas. Aqui cabe a palavra inteira.
 */
export const ROTULO_TABELA: Record<TabelaPreco, string> = {
  COM_NF: 'Com papel',
  SEM_NF: 'Sem papel',
  // ⚠️ "Revenda" pode ser dito por extenso — diferente de "com/sem papel", não
  // é eufemismo de nada. É o nome do negócio: venda para quem revende.
  REVENDA: 'Revenda',
}

/**
 * Como aparece NO SELETOR, que é um controle pequeno e repetido.
 *
 * REGRA (Rodrigo, 05/08/2026): "isso precisa ficar mais sutil. C/ Papel,
 * S/ Papel. E tirar o escrito de 'nota fiscal'."
 *
 * ⚠️ "NOTA FISCAL" NÃO APARECE EM TELA NENHUMA de propósito. A escolha é
 * interna — qual coluna da planilha precifica — e nomear o imposto ali dá ao
 * controle um peso que ele não deveria ter na rotina da vendedora. A mesma
 * razão pela qual isso não sai no PDF do cliente (ver o teste
 * impresso-sem-papel).
 */
export const ROTULO_CURTO_TABELA: Record<TabelaPreco, string> = {
  COM_NF: 'C/ Papel',
  SEM_NF: 'S/ Papel',
  REVENDA: 'Revenda',
}

/**
 * A tabela da venda, a partir do que o banco guarda.
 *
 * 🔴 DOIS CAMPOS, E A ORDEM IMPORTA. `tabela_preco` (migration 068) é a fonte
 * da verdade e comporta os três estados; `com_nf` é o boolean antigo, que só
 * distingue dois. Ler o boolean primeiro faria toda REVENDA voltar como COM_NF
 * — o preço sairia certo por acaso na tabela errada, e a venda perderia o
 * registro de que era revenda.
 *
 * Registro anterior à 068 tem `tabela_preco` nulo e cai no boolean, que é
 * exatamente o que ele sabe responder.
 */
export function tabelaDe(comNf: boolean | null | undefined, tabelaPreco?: string | null): TabelaPreco {
  const t = String(tabelaPreco ?? '').trim().toUpperCase()
  if (t === 'COM_NF' || t === 'SEM_NF' || t === 'REVENDA') return t
  return comNf === false ? 'SEM_NF' : 'COM_NF'
}

/**
 * Volta para o boolean que o banco guarda.
 *
 * ⚠️ REVENDA É `true`. Quem revende é lojista, e lojista precisa da nota para
 * creditar o imposto na entrada — não existe revenda sem documento. É isso que
 * permite os 40 pontos do código que perguntam "tem nota?" continuarem certos
 * sem saber que existe uma terceira tabela.
 */
export function comNfDe(tabela: TabelaPreco): boolean {
  return tabela !== 'SEM_NF'
}

/** Aceita o que vier de um `<form>` sem confiar no formato. */
export function tabelaDoFormulario(valor: unknown): TabelaPreco {
  const t = String(valor ?? '').trim().toUpperCase()
  return t === 'SEM_NF' || t === 'REVENDA' ? t : 'COM_NF'
}

/** Linha da matriz, com as duas tabelas ainda sob os nomes antigos do banco. */
export interface LinhaComDuasTabelas {
  /** Planilha `preco_nf_mais100` — COM papel. */
  preco_cheio_base: number
  /** Planilha `preco_sem_nf_mais100` — SEM papel. `null` = a planilha não trouxe. */
  preco_piso_base: number | null
}

/**
 * Preço base do item na tabela escolhida — o valor da faixa acima de 100 m, que
 * `precoDoItem` depois ajusta pela metragem.
 *
 * COM PAPEL mantém exatamente o comportamento que já estava no ar: valor de
 * tabela em cima, e o valor sem nota fazendo as vezes de mínimo. Não é um
 * mínimo inventado — é o menor preço que a empresa comprovadamente pratica
 * naquele produto, então descer abaixo dele merece a mesa do Kaique.
 *
 * SEM PAPEL já parte do menor preço da planilha. Não existe um segundo degrau
 * abaixo dele, então o mínimo é o próprio preço: qualquer desconto vira pedido
 * de aprovação em vez de virar preço novo sem ninguém saber.
 *
 * Devolve `null` quando a tabela escolhida não tem preço para aquele produto —
 * caso real de TELHA TERMOPIR TM40/1100, que na planilha só existe com nota (84
 * das 455 linhas). Inventar o valor sem nota ali seria fabricar preço, e é
 * melhor a tela dizer que não tem.
 */
export function baseNaTabela(linha: LinhaComDuasTabelas, tabela: TabelaPreco): BasePreco | null {
  const comNf = Number(linha.preco_cheio_base)
  const semNf = linha.preco_piso_base == null ? null : Number(linha.preco_piso_base)

  if (tabela === 'SEM_NF') {
    if (semNf == null || !Number.isFinite(semNf) || semNf <= 0) return null
    return { preco_cheio_base: semNf, preco_piso_base: semNf }
  }

  if (!Number.isFinite(comNf) || comNf <= 0) return null
  return {
    preco_cheio_base: comNf,
    preco_piso_base: semNf != null && Number.isFinite(semNf) && semNf > 0 ? semNf : null,
  }
}

/** Este produto existe na tabela escolhida? Usado para explicar o vazio na tela. */
export function temPrecoNaTabela(linha: LinhaComDuasTabelas, tabela: TabelaPreco): boolean {
  return baseNaTabela(linha, tabela) != null
}

/**
 * Aviso para quando o produto não tem preço na tabela escolhida.
 *
 * A frase diz o que fazer, não só o que faltou: a vendedora precisa saber que a
 * saída é trocar o check, não ficar procurando outro produto.
 */
export function avisoSemPreco(tabela: TabelaPreco): string {
  return tabela === 'SEM_NF'
    ? 'Este produto não tem preço SEM PAPEL na planilha — só existe com nota. Mude o check para "Com papel" ou fale com o Kaique.'
    : 'Este produto não tem preço na planilha.'
}
