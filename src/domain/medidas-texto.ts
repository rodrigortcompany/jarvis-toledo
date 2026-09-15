// COMO SE ESCREVE UM LOTE DE TELHA — num lugar só.
//
// 🔴 Rodrigo, 24/08/2026, olhando o PDF do orçamento:
//
//   "No tamanho da telha, seis vezes sete metros, aí tem um pontinho muito
//    discreto, dez por quatro metros. Acho interessante separar com uma barra em
//    vez desse pontinho — está muito sutil. Tem que distinguir bem uma telha da
//    outra."
//
// Ele tem razão, e o motivo é que `·` estava fazendo DOIS trabalhos diferentes
// na mesma linha de produto:
//
//   EPS 30 mm · cor Natural 0,40      ← atributos de UMA telha, descrita em pedaços
//   6 × 7,00 m · 10 × 4,00 m          ← DOIS LOTES, que são coisas separadas
//
// O mesmo sinal para "e também" e para "outra coisa". Quem confere no pátio lê
// os dois igual, e um lote inteiro passa despercebido. O `·` fica onde está
// certo (a linha de atributos); os lotes passam a ser separados por barra.
//
// ⚠️ E ESTAVAM ESCRITOS EM DOIS LUGARES, com formatos diferentes: o PDF fazia
// `6 × 7,00 m`, o painel do CRM fazia `6×7,00m`, e a pingadeira era
// "c/ pingadeira" num e "c/ ping." no outro. Duas implementações da mesma frase
// derivam sozinhas — a barra teria sido trocada num e esquecida no outro. Agora
// é uma função, e quem quiser mudar o formato muda aqui.

import { mmDosCm, qtdTam } from '@/domain/milimetros'

export interface LoteDeTelha {
  quantidade: number
  comprimento_m: number
  pingadeira?: boolean | null
  tamanho_pingadeira_cm?: number | null
}

/**
 * A barra que separa um lote do outro.
 *
 * Barra VERTICAL, não `/`: numa lista de medidas, `6 × 7,00 m / 10 × 4,00 m`
 * pode ser lido como fração ou como "por". A vertical só significa divisão.
 *
 * 🔴 O ESPAÇO É `\u00A0`, NÃO ESPAÇO COMUM. Metade do que resolve o problema é o
 * respiro, e a primeira versão usava dois espaços normais — que o HTML COLAPSA
 * num só. O texto ficava certo na string, certo no teste de unidade, e a folga
 * sumia calada na tela e no PDF: exatamente o defeito que se está consertando,
 * de volta por outra porta. Foi o teste de tela que pegou.
 *
 * A receita é `espaço comum + nbsp` de cada lado: o nbsp garante a largura (não
 * colapsa), e o espaço comum ao lado mantém a oportunidade de quebra de linha —
 * uma lista de seis lotes precisa poder quebrar em algum lugar.
 */
export const SEPARADOR_DE_LOTE = ' \u00A0|\u00A0 '

/**
 * Um lote: `Qtd: 6 x Tam: 7.000 mm`, com a pingadeira quando existe.
 *
 * 🔴 EM MILÍMETROS desde 15/09/2026 (Rodrigo: "nessa parte colocar por exemplo:
 * Qtd: 10 x Tam: 5,000 mm — tudo em mm"). A conversão mora em `milimetros`.
 */
export function textoDoLote(m: LoteDeTelha): string {
  const base = qtdTam(m.quantidade, m.comprimento_m)
  if (!m.pingadeira) return base
  const mm = m.tamanho_pingadeira_cm ? mmDosCm(m.tamanho_pingadeira_cm) : ''
  return `${base} c/ pingadeira${mm ? ` ${mm}` : ''}`
}

/** A linha inteira: `Qtd: 6 x Tam: 7.000 mm  |  Qtd: 10 x Tam: 4.000 mm`. Vazia sem medida. */
export function textoDosLotes(medidas: LoteDeTelha[] | null | undefined): string {
  return (medidas ?? []).map(textoDoLote).join(SEPARADOR_DE_LOTE)
}
