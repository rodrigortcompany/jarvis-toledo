// O PREÇO DE UMA VENDA FECHADA NÃO PODE MUDAR — E ISSO SE PROVA LENDO O FONTE.
//
// 🔴 Rodrigo, 24/08/2026:
//
//   "Hoje está sendo vendido a cem reais o metro. Amanhã teve aumento de trinta
//    por cento no aço e vai ser vendido a cento e trinta. Os que foram vendidos
//    hoje têm que ficar no sistema tudo certinho e amarrado que foi vendido a
//    cem. No sistema deles, mudavam o valor de um insumo e todas as vendas
//    anteriores também eram alteradas. Isso não pode acontecer."
//
// A garantia tem DUAS metades, e este arquivo tranca as duas:
//
//   1. O preço vendido é COLUNA GRAVADA, não conta refeita. Mudar o custo da
//      bobina não encosta em linha que já existe.
//   2. Ninguém REESCREVE essa coluna depois que a venda foi liberada.
//
// A metade 1 já está provada com dado real de produção: o pedido 10027, vendido
// em 11/08 a R$ 96,86/m, continua R$ 96,86 depois que a régua de preço mudou em
// 21/08 e passou a calcular R$ 78,59 para a mesma telha — 19% de diferença, e a
// venda não se mexeu. Nenhum teste substitui esse fato; o que falta é impedir
// que uma porta nova apareça.
//
// ⚠️ POR QUE LER O FONTE, e não montar um cenário de banco: o defeito aqui não
// é uma conta errada, é uma ESCRITA QUE NÃO DEVIA EXISTIR. Teste de
// comportamento só pega o caminho que ele lembrar de exercitar; um `update`
// novo, numa action nova, escrito daqui a três meses, passaria despercebido por
// qualquer suíte de cenário. Ler o fonte pega o que ainda não foi escrito.
// Mesmo padrão de `select-completo.test.ts`.
//
// SE ESTE TESTE FICAR VERMELHO: não conserte o teste. Alguém abriu uma porta que
// reescreve preço de venda. Ou a porta tem a trava (`travaDaVenda`), ou ela não
// deveria existir.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const ler = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')

const CRM_ACTIONS = ler('app/painel/crm/actions.ts')
const SINCRONIZAR = ler('app/painel/crm/sincronizar-orcamento.ts')
const PEDIDOS_ACTIONS = ler('app/painel/pedidos/actions.ts')

/**
 * O corpo de uma função, por CONTAGEM DE CHAVES.
 *
 * ⚠️ A primeira versão cortava no próximo `export async function` — e engolia os
 * helpers privados que moram entre duas actions. `alternarTarefa` aparecia
 * "escrevendo em toledo_negocio_produtos" porque o `recomputarValorEstimado`
 * logo abaixo dela lê essa tabela. Fronteira errada acusa inocente e, pior,
 * absolve culpado: a última action do arquivo herdaria tudo o que viesse depois.
 */
function corpoDa(fonte: string, nome: string): string {
  const i = fonte.indexOf(`export async function ${nome}`)
  expect(i, `função ${nome} sumiu de actions.ts — o teste precisa ser reescrito junto`).toBeGreaterThan(-1)
  const abre = fonte.indexOf('{', i)
  let nivel = 0
  for (let k = abre; k < fonte.length; k++) {
    if (fonte[k] === '{') nivel++
    else if (fonte[k] === '}') {
      nivel--
      if (nivel === 0) return fonte.slice(i, k + 1)
    }
  }
  return fonte.slice(i)
}

describe('metade 1 · o preço vendido é coluna gravada, nunca recalculada na leitura', () => {
  // ⚠️ ESTE TESTE JÁ CORRIGIU O AUTOR. A primeira versão afirmava "existe UM
  // update de preço" — porque o grep de linha do terminal só via o de uma linha
  // só. São TRÊS, e dois deles moram justamente nas portas que reprecificam.
  // Contar não é o ponto: o ponto é que toda escrita esteja atrás da trava.
  it('🔴 TODA escrita de preço mora numa função conhecida e travada', () => {
    const naFuncao = (fonte: string, idx: number) => {
      const antes = fonte.slice(0, idx)
      const m = [...antes.matchAll(/export async function (\w+)/g)].pop()
      return m ? m[1] : '<fora de função exportada>'
    }
    const ondeEscreve = (fonte: string) =>
      [...fonte.matchAll(/\.update\(\{[^}]*preco_(?:m2|metro)/g)]
        .map((m) => naFuncao(fonte, m.index!))
        .filter((v, i, a) => a.indexOf(v) === i)
        .sort()

    // As duas do CRM reescrevem o item do negócio — as duas são PORTAS travadas.
    expect(ondeEscreve(CRM_ACTIONS)).toEqual(['definirTabelaPrecoNegocio', 'editarProdutoNegocio'])
    // A do pedido é o reparo de item que nasceu sem preço, e só.
    expect(ondeEscreve(PEDIDOS_ACTIONS)).toEqual(['definirPrecoItem'])
    // O espelho NÃO atualiza preço: ele apaga e regrava copiando o do orçamento.
    expect(ondeEscreve(SINCRONIZAR)).toEqual([])
  })

  // O único update é reparo de item que NASCEU sem preço (MANUAL/IMPORTADO_PDF).
  // A recusa abaixo é o que impede que ele vire "alterar preço de venda".
  it('🔴 o único update RECUSA item que já tem preço — reparo não é reajuste', () => {
    const corpo = corpoDa(PEDIDOS_ACTIONS, 'definirPrecoItem')
    expect(corpo).toMatch(/item\.preco_m2 != null && Number\(item\.preco_m2\) > 0/)
    expect(corpo).toMatch(/já tem preço/i)
  })

  // O espelho orçamento → pedido copia o preço GRAVADO no negócio; não refaz a
  // conta com o cadastro do dia. Se um dia isso virar `precoPorInsumos(...)`, o
  // pedido passa a nascer com o preço de hoje em vez do que foi vendido.
  it('🔴 o pedido COPIA o preço do orçamento, não recalcula', () => {
    expect(SINCRONIZAR).toMatch(/preco_m2:\s*p\.preco_metro != null \? Number\(p\.preco_metro\) : null/)
  })

  it('🔴 e o espelho DESISTE quando o documento já foi liberado', () => {
    const corpo = corpoDa(SINCRONIZAR, 'sincronizarOrcamentoDoNegocio')
    expect(corpo).toMatch(/liberado_em/)
    expect(corpo).toMatch(/if \(ped\?\.liberado_em\) return/)
  })
})

describe('metade 2 · nenhuma porta reescreve o item de uma venda já liberada', () => {
  // As quatro ações que mexem em `toledo_negocio_produtos`. Elas são a fonte do
  // que o PDF do orçamento e o funil mostram — e `definirTabelaPrecoNegocio`
  // REPRECIFICA pela régua de hoje, que é literalmente o defeito descrito.
  const PORTAS = [
    'adicionarProdutoNegocio',
    'editarProdutoNegocio',
    'removerProdutoNegocio',
    'definirTabelaPrecoNegocio',
  ]

  for (const porta of PORTAS) {
    it(`🔴 ${porta} consulta a trava antes de escrever`, () => {
      const corpo = corpoDa(CRM_ACTIONS, porta)
      expect(corpo, `${porta} escreve no item do negócio sem checar se a venda já fechou`).toMatch(/await travaDaVenda\(/)
      // A trava tem que RECUSAR, não só consultar — uma chamada cujo resultado
      // ninguém lê é decoração (ver `feedback_dominio_que_ninguem_chama`).
      expect(corpo, `${porta} chama travaDaVenda e ignora o resultado`).toMatch(/if \(trancado\) return/)
    })
  }

  it('a lista de portas está completa — nenhuma action nova escapou', () => {
    // Toda função exportada que escreve em `toledo_negocio_produtos` tem que
    // estar na lista acima. Uma action nova aparece aqui vermelha, não em
    // produção reescrevendo venda de cliente.
    const exportadas = [...CRM_ACTIONS.matchAll(/export async function (\w+)/g)].map((m) => m[1])
    const escrevem = exportadas.filter((nome) => {
      const corpo = corpoDa(CRM_ACTIONS, nome)
      return /from\('toledo_negocio_produtos'\)[\s\S]{0,200}?\.(insert|update|delete|upsert)\(/.test(corpo)
    })
    expect(escrevem.sort()).toEqual([...PORTAS].sort())
  })
})
