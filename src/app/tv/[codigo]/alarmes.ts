// A FAIXA DE ALARME DA PAREDE — o que precisa ser visto em QUALQUER tela.
//
// 🔴 POR QUE EXISTE (crítica do impeccable, 13/09/2026): com seis painéis
// girando, a máquina parada só aparecia 1/6 do tempo. Quem passa de empilhadeira
// tinha uma chance em seis de ver. Os três alarmes da parede — máquina parada,
// material abaixo do mínimo, valor vencido — sobem para uma faixa fixa que
// aparece em todas as telas.
//
// Deriva do pacote que JÁ CHEGOU (nenhuma leitura nova) e só dos painéis
// LIGADOS: painel desligado não tem pacote (ver o topo de `payload.ts`), então
// não tem como vazar vencido de uma parede que não mostra financeiro.
//
// Omite o alarme do painel que está na tela: ele já está desenhado ali, maior.

import type { DadosTv } from '@/app/api/tv/[codigo]/payload'
import type { ChavePainelTv } from '@/domain/painel-tv'
import { inteiro, moeda } from '@/app/tv/[codigo]/paineis/base'

/** Quanto de nome de máquina cabe na faixa antes de virar "+N" (a faixa divide a linha com os outros alarmes). */
const ORCAMENTO_NOMES = 32

/** A frase da faixa, ou `null` quando não há alarme fora da tela atual. */
export function alarmeDaParede(dados: DadosTv, naTela: ChavePainelTv | undefined): string | null {
  const ligado = (chave: ChavePainelTv) => dados.telas.includes(chave) && chave !== naTela
  const partes: string[] = []

  const producao = dados.producao
  if (producao && ligado('PRODUCAO') && producao.maquinasFora > 0) {
    const nomes = producao.maquinas.filter((m) => !m.operando).map((m) => m.nome)
    const listados: string[] = []
    let gasto = 0
    for (const nome of nomes) {
      gasto += nome.length + 2
      if (listados.length > 0 && gasto > ORCAMENTO_NOMES) break
      listados.push(nome)
    }
    // Conta pelo total, não pela lista: a faixa não pode esconder máquina parada.
    const resto = producao.maquinasFora - listados.length
    const sujeito = producao.maquinasFora === 1 ? 'Máquina parada' : 'Máquinas paradas'
    partes.push(
      listados.length > 0
        ? `${sujeito}: ${listados.join(', ')}${resto > 0 ? ` +${inteiro(resto)}` : ''}`
        : `${inteiro(producao.maquinasFora)} ${sujeito.toLowerCase()}`,
    )
  }

  const estoque = dados.estoque
  if (estoque && ligado('ESTOQUE') && estoque.abaixoDoMinimo > 0) {
    partes.push(`${inteiro(estoque.abaixoDoMinimo)} ${estoque.abaixoDoMinimo === 1 ? 'material' : 'materiais'} abaixo do mínimo`)
  }

  // 🔴 Dinheiro só com o FINANCEIRO ligado — é o painel que o Kaique marcou
  // como "mostra R$". O pacote já não traz o financeiro desligado; a checagem
  // de `telas` é a segunda tranca.
  const financeiro = dados.financeiro
  if (financeiro && ligado('FINANCEIRO') && financeiro.vencido > 0) {
    partes.push(`${moeda(financeiro.vencido)} vencido`)
  }

  return partes.length > 0 ? partes.join(' · ') : null
}
