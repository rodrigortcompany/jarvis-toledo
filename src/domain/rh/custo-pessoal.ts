/**
 * CUSTO DE PESSOAL — o que um funcionário custa por mês, de verdade.
 *
 * 🔴 O PEDIDO DO KAIQUE (call de 18/08/2026, sobre o DRE): pessoas/RH entram no
 * resultado "com 1/12 de férias e 13º". Salário não é o custo: a empresa provisiona
 * todo mês uma fração do que vai pagar em férias, em 13º e nos encargos que
 * incidem sobre os dois.
 *
 * Sem provisionar, o DRE fica bonito onze meses e leva um tombo em dezembro —
 * e a margem de cada venda parece maior do que é o ano inteiro.
 *
 * ─── O QUE ESTE MÓDULO NÃO FAZ ──────────────────────────────────────────────
 *
 * ⚠️ **NÃO É FOLHA DE PAGAMENTO.** Não calcula INSS do empregado, IRRF, FGTS a
 * recolher, nem gera guia. É a visão GERENCIAL do custo, para o DRE saber quanto
 * a mão de obra pesa no mês. Quem faz a folha é o contador, e os números dele
 * mandam.
 *
 * ⚠️ **AS ALÍQUOTAS DEPENDEM DO REGIME.** Empresa no Simples Nacional não
 * recolhe os 20% de INSS patronal; no Lucro Real/Presumido, recolhe. O regime da
 * Toledo é `PEND-002` em `docs/fiscal/FISCAL_DECISIONS_PENDING.md` — ainda **não
 * confirmado por documento**. Por isso os encargos são PARÂMETRO, e não constante
 * cravada: quem configura é quem sabe.
 *
 * ⚠️ SEM I/O.
 */

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Os encargos que a empresa paga POR CIMA do salário, em %.
 *
 * 🔴 NASCEM EM ZERO, de propósito. Chutar "uns 68% de encargos" produziria um
 * custo de pessoal plausível e errado, e ele entraria no DRE com cara de
 * apurado. Zero é visível: a tela mostra que ninguém configurou.
 */
export interface EncargosPct {
  /** INSS patronal. 20% no Lucro Real/Presumido; 0 no Simples. */
  inssPatronal: number
  /** RAT/SAT — 1% a 3% conforme o risco da atividade, ajustado pelo FAP. */
  rat: number
  /** Terceiros (Sistema S, INCRA, SEBRAE) — até 5,8%. */
  terceiros: number
  /** FGTS: 8% sobre a remuneração. */
  fgts: number
}

export const ENCARGOS_ZERADOS: EncargosPct = { inssPatronal: 0, rat: 0, terceiros: 0, fgts: 0 }

export interface CustoMensal {
  /** O salário contratual. */
  salario: number
  /** 1/12 do salário — a fração do 13º que este mês gerou. */
  provisao13: number
  /**
   * 1/12 do salário mais 1/3 constitucional — a fração das férias deste mês.
   * Art. 7º XVII da Constituição: férias com pelo menos um terço a mais.
   */
  provisaoFerias: number
  /** Encargos sobre salário + as duas provisões. */
  encargos: number
  /** Benefícios que a empresa banca (VT, VR, plano…). */
  beneficios: number
  /** 🔴 O NÚMERO QUE VAI PARA O DRE. */
  custoTotal: number
  /** Quantas vezes o salário. Um jeito rápido de farejar erro de configuração. */
  fatorSobreSalario: number
  /** Nenhum encargo configurado — o custo está subestimado e a tela precisa dizer. */
  encargosNaoConfigurados: boolean
}

/**
 * O custo mensal de um funcionário, com as provisões que o Kaique pediu.
 *
 * ⚠️ AS PROVISÕES INCIDEM ENCARGO TAMBÉM. FGTS e INSS patronal pesam sobre o 13º
 * e sobre as férias, não só sobre o salário — calcular encargo só do salário
 * subestima o custo em cerca de 17%, que é exatamente a fatia que some do DRE.
 */
export function custoMensal(v: {
  salario: number
  encargos?: EncargosPct
  /** Benefícios bancados pela empresa, já líquidos do que o funcionário paga. */
  beneficios?: number
  /** Média de horas extras do mês, em reais. Entra na base de provisão e encargo. */
  extras?: number
}): CustoMensal {
  const salario = Math.max(0, Number(v.salario) || 0)
  const extras = Math.max(0, Number(v.extras) || 0)
  const beneficios = Math.max(0, Number(v.beneficios) || 0)
  const e = v.encargos ?? ENCARGOS_ZERADOS

  // A remuneração que gera provisão inclui as horas extras habituais — elas
  // entram na média do 13º e das férias.
  const remuneracao = salario + extras

  const provisao13 = round2(remuneracao / 12)
  // 1/12 das férias + o terço constitucional sobre essa mesma fração.
  const provisaoFerias = round2((remuneracao / 12) * (1 + 1 / 3))

  const pctEncargos = (Number(e.inssPatronal) || 0) + (Number(e.rat) || 0) + (Number(e.terceiros) || 0) + (Number(e.fgts) || 0)
  const baseEncargo = remuneracao + provisao13 + provisaoFerias
  const encargos = round2((baseEncargo * pctEncargos) / 100)

  const custoTotal = round2(remuneracao + provisao13 + provisaoFerias + encargos + beneficios)

  return {
    salario: round2(salario),
    provisao13,
    provisaoFerias,
    encargos,
    beneficios: round2(beneficios),
    custoTotal,
    fatorSobreSalario: salario > 0 ? Math.round((custoTotal / salario) * 100) / 100 : 0,
    encargosNaoConfigurados: pctEncargos === 0,
  }
}

/** O custo do time inteiro, para a linha de pessoal do DRE. */
export function custoDaFolha(
  pessoas: { salario: number; beneficios?: number; extras?: number }[],
  encargos?: EncargosPct,
): { total: number; porPessoa: CustoMensal[]; encargosNaoConfigurados: boolean } {
  const porPessoa = pessoas.map((p) => custoMensal({ ...p, encargos }))
  return {
    total: round2(porPessoa.reduce((a, c) => a + c.custoTotal, 0)),
    porPessoa,
    encargosNaoConfigurados: porPessoa.some((p) => p.encargosNaoConfigurados),
  }
}

// ─── FÉRIAS ─────────────────────────────────────────────────────────────────

export interface SituacaoFerias {
  /** Meses completos desde o início do período aquisitivo. */
  mesesTrabalhados: number
  /** Dias de férias já adquiridos (30 a cada 12 meses completos). */
  diasAdquiridos: number
  /** O período aquisitivo fechou? */
  periodoCompleto: boolean
  /**
   * 🔴 Passou dos 12 meses seguintes ao fim do aquisitivo (art. 134): as férias
   * estão VENCIDAS e a empresa paga em dobro (art. 137).
   */
  vencidas: boolean
  /** Dias até o fim do período concessivo. Negativo = já venceu. */
  diasAteVencer: number
}

/**
 * Situação de férias de um funcionário.
 *
 * Art. 130: 30 dias corridos após cada 12 meses de trabalho.
 * Art. 134: as férias são concedidas nos 12 meses SEGUINTES ao aquisitivo.
 * Art. 137: fora desse prazo, pagamento em dobro.
 *
 * ⚠️ O DESCONTO POR FALTAS (art. 130, que reduz os 30 dias a 24, 18 ou 12
 * conforme o número de faltas injustificadas) **não** é aplicado aqui. Depende
 * de faltas apuradas e justificadas no período, e errar para menos é tirar
 * direito do trabalhador. Fica para quando o módulo de ocorrências estiver
 * rodando com dado real.
 */
export function situacaoFerias(v: {
  /** Início do período aquisitivo (admissão, ou fim do período anterior). */
  inicioAquisitivo: string
  /** Data de referência. */
  hoje: string
}): SituacaoFerias | null {
  const ini = new Date(`${v.inicioAquisitivo}T12:00:00`)
  const hoje = new Date(`${v.hoje}T12:00:00`)
  if (Number.isNaN(ini.getTime()) || Number.isNaN(hoje.getTime())) return null

  const meses =
    (hoje.getFullYear() - ini.getFullYear()) * 12 +
    (hoje.getMonth() - ini.getMonth()) -
    (hoje.getDate() < ini.getDate() ? 1 : 0)
  const mesesTrabalhados = Math.max(0, meses)

  const periodoCompleto = mesesTrabalhados >= 12
  // O concessivo termina 24 meses após o início do aquisitivo.
  const fimConcessivo = new Date(ini)
  fimConcessivo.setMonth(fimConcessivo.getMonth() + 24)
  const diasAteVencer = Math.round((fimConcessivo.getTime() - hoje.getTime()) / 86400000)

  return {
    mesesTrabalhados,
    diasAdquiridos: Math.floor(mesesTrabalhados / 12) * 30,
    periodoCompleto,
    vencidas: periodoCompleto && diasAteVencer < 0,
    diasAteVencer,
  }
}
