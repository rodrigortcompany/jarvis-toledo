/**
 * NOTA FISCAL NO PEDIDO — registro do que já foi emitido fora do sistema.
 *
 * PEDIDO (Rodrigo, 04/08/2026): "Sim, em breve vai tirar NF pelo sistema (pode
 * ir deixando pronto tbm), com chave api e tudo certinho."
 *
 * ⚠️ ISTO NÃO EMITE NADA. Hoje a NF sai no emissor da contabilidade e o número
 * volta para cá na mão. O módulo fiscal de verdade (SEFAZ, certificado A1,
 * série própria) está bloqueado por decisões que só o Kaique e o contador podem
 * tomar — `docs/fiscal/FISCAL_DECISIONS_PENDING.md`. Registrar o número já
 * resolve o que dói agora: achar o pedido pela NF e saber o que ainda não foi
 * faturado.
 *
 * ⚠️ E NADA AQUI CALCULA IMPOSTO. Regra de ouro do módulo fiscal: o motor
 * BLOQUEIA em vez de escolher um default. Chutar alíquota é o erro que só
 * aparece na malha fina.
 */

/** Estados que o banco aceita (constraint em toledo_pedidos.nf_status). */
export type StatusNF = 'SEM_NF' | 'MANUAL' | 'AUTORIZADA' | 'CANCELADA' | 'REJEITADA'

export const ROTULO_NF: Record<StatusNF, string> = {
  SEM_NF: 'Sem nota',
  MANUAL: 'Lançada à mão',
  AUTORIZADA: 'Autorizada',
  CANCELADA: 'Cancelada',
  REJEITADA: 'Rejeitada',
}

/**
 * `MANUAL` = alguém digitou o número de uma nota emitida em outro sistema.
 * `AUTORIZADA` fica reservado para quando o próprio Toledo OS emitir e a SEFAZ
 * devolver o protocolo — usar `AUTORIZADA` para digitação manual apagaria essa
 * diferença justamente no dia em que ela passar a importar.
 */
export const STATUS_DIGITACAO_MANUAL: StatusNF = 'MANUAL'

// ─── Chave de acesso (44 dígitos) ───────────────────────────────────────────

/**
 * Dígito verificador da chave de acesso — módulo 11, pesos 2..9 cíclicos da
 * direita para a esquerda (layout da NF-e).
 *
 * Existe porque o `CHECK (nf_chave ~ '^[0-9]{44}$')` do banco só conta dígitos:
 * 44 zeros passam. O DV pega o erro que acontece de verdade — um dígito trocado
 * ao copiar da DANFE.
 */
function digitoVerificadorChave(chave43: string): number {
  let soma = 0
  let peso = 2
  for (let i = chave43.length - 1; i >= 0; i--) {
    soma += Number(chave43[i]) * peso
    peso = peso === 9 ? 2 : peso + 1
  }
  const resto = soma % 11
  // Regra da NF-e: resto 0 ou 1 → DV 0.
  return resto < 2 ? 0 : 11 - resto
}

/** Só os dígitos — a chave costuma chegar colada com espaços da DANFE. */
export function limparChave(bruta: string | null | undefined): string {
  return String(bruta ?? '').replace(/\D/g, '')
}

export type ResultadoChave =
  | { ok: true; chave: string }
  | { ok: false; motivo: string }

export function validarChaveNF(bruta: string | null | undefined): ResultadoChave {
  const chave = limparChave(bruta)
  if (chave.length === 0) return { ok: false, motivo: 'Informe a chave de acesso.' }
  if (chave.length !== 44) {
    return { ok: false, motivo: `A chave tem 44 dígitos — você informou ${chave.length}.` }
  }
  const esperado = digitoVerificadorChave(chave.slice(0, 43))
  if (Number(chave[43]) !== esperado) {
    return { ok: false, motivo: 'Chave inválida — confira os dígitos, algum saiu trocado.' }
  }
  return { ok: true, chave }
}

/**
 * A chave CARREGA número e série. Colar a chave preenche os dois campos —
 * menos digitação e, principalmente, sem risco de a chave dizer uma nota e o
 * número digitado dizer outra.
 *
 * Layout: cUF(2) AAMM(4) CNPJ(14) mod(2) série(3) número(9) tpEmis(1) cNF(8) DV(1)
 */
export function dadosDaChave(chave: string): { numero: string; serie: string } | null {
  const c = limparChave(chave)
  if (c.length !== 44) return null
  // Sem zeros à esquerda: a nota 000012345 é a 12345 para quem lê.
  const numero = String(Number(c.slice(25, 34)))
  const serie = String(Number(c.slice(22, 25)))
  return { numero, serie }
}

// ─── Número e série ─────────────────────────────────────────────────────────

export interface EntradaNF {
  numero?: string | null
  serie?: string | null
  chave?: string | null
  /** `YYYY-MM-DD` da emissão. */
  emitida_em?: string | null
}

export type ResultadoNF =
  | { ok: true; numero: string; serie: string | null; chave: string | null; emitida_em: string | null }
  | { ok: false; motivo: string }

/**
 * Valida o que a pessoa digitou.
 *
 * A CHAVE É OPCIONAL de propósito: nota de série antiga e NFS-e de serviço nem
 * sempre têm chave de 44 dígitos à mão, e exigir travaria o registro do número
 * — que é o que o pessoal precisa para achar o pedido. Mas se a chave VIER, ela
 * manda: número e série passam a sair dela.
 */
export function validarNotaFiscal(e: EntradaNF): ResultadoNF {
  const chaveBruta = String(e.chave ?? '').trim()
  let numero = String(e.numero ?? '').trim()
  let serie = String(e.serie ?? '').trim()
  let chave: string | null = null

  if (chaveBruta) {
    const v = validarChaveNF(chaveBruta)
    if (!v.ok) return { ok: false, motivo: v.motivo }
    chave = v.chave
    const daChave = dadosDaChave(v.chave)!
    // A chave é a fonte da verdade — divergência avisa em vez de escolher sozinho.
    if (numero && numero.replace(/^0+/, '') !== daChave.numero) {
      return {
        ok: false,
        motivo: `A chave é da nota ${daChave.numero}, mas o número digitado é ${numero}. Confira qual está certo.`,
      }
    }
    numero = daChave.numero
    if (!serie) serie = daChave.serie
  }

  if (!numero) return { ok: false, motivo: 'Informe o número da nota.' }
  if (!/^\d+$/.test(numero)) return { ok: false, motivo: 'O número da nota é só dígitos.' }
  if (serie && !/^\d+$/.test(serie)) return { ok: false, motivo: 'A série é só dígitos.' }

  const emitida = String(e.emitida_em ?? '').trim()
  if (emitida && !/^\d{4}-\d{2}-\d{2}/.test(emitida)) {
    return { ok: false, motivo: 'Data de emissão inválida.' }
  }

  return {
    ok: true,
    numero: String(Number(numero)),
    serie: serie ? String(Number(serie)) : null,
    chave,
    emitida_em: emitida || null,
  }
}

// ─── Quando a nota faz sentido ──────────────────────────────────────────────

/**
 * Pedido SEM PAPEL não tem nota — e a tela não deve pedir uma.
 *
 * Liga o registro de NF ao check com papel × sem papel (domain/tabela-preco).
 * Sem isso, o pedido sairia marcado "sem papel" e com número de nota preenchido
 * — dois campos contando histórias diferentes sobre a mesma venda.
 */
export function pedeNotaFiscal(comNf: boolean | null | undefined): boolean {
  return comNf !== false
}

/** Só faz sentido lançar nota do que já virou pedido. */
export function podeLancarNota(args: { liberadoEm: string | null | undefined; comNf: boolean | null | undefined }): boolean {
  return Boolean(args.liberadoEm) && pedeNotaFiscal(args.comNf)
}
