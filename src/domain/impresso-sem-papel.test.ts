import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * O CLIENTE NUNCA PODE LER "COM PAPEL / SEM PAPEL" NO IMPRESSO.
 *
 * REGRA (Rodrigo, 04/08/2026): "isso, o pdf nao pode sair nada disso!"
 *
 * Com papel × sem papel é decisão INTERNA de precificação — qual coluna da
 * planilha vale (domain/tabela-preco). O cliente recebe um preço, ponto. Sair
 * escrito num PDF transforma uma escolha comercial em documento.
 *
 * ⚠️ Por que um teste e não só um comentário: os impressos hoje NÃO mostram
 * nada disso — o risco não é o presente, é a próxima pessoa que for "melhorar o
 * cabeçalho" e achar que a informação ajuda. Um comentário dentro de um arquivo
 * não é lido por quem edita OUTRO arquivo; este teste é.
 *
 * O teste lê os arquivos das rotas de impresso e falha se qualquer sinal do
 * conceito aparecer. Se algum dia a regra mudar, quem mudar tem que vir aqui
 * apagar o teste — que é exatamente o ponto de parada que se quer.
 */

const RAIZ = join(__dirname, '..', 'app')

/** Rotas que geram papel para fora da empresa. */
const IMPRESSOS = ['orcamento', 'pdf-producao', 'pedido-valores', 'romaneio-entrega']

/**
 * O que não pode aparecer. `com_nf` pega o campo do banco; as frases pegam
 * qualquer rótulo que alguém escreva à mão.
 *
 * ⚠️ `papel` sozinho NÃO entra: é o nome do campo de cargo (`perfil.papel`) e
 * apareceria em todo arquivo, transformando o teste em ruído que se desliga.
 */
const PROIBIDOS = [/\bcom_nf\b/i, /com papel/i, /sem papel/i, /sem nota/i, /\bSEM_NF\b/, /\bCOM_NF\b/]

function arquivosDe(dir: string): string[] {
  const achados: string[] = []
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    const caminho = join(dir, entrada.name)
    if (entrada.isDirectory()) achados.push(...arquivosDe(caminho))
    else if (/\.tsx?$/.test(entrada.name)) achados.push(caminho)
  }
  return achados
}

describe('impressos não vazam com papel / sem papel', () => {
  for (const rota of IMPRESSOS) {
    it(`/${rota} não menciona a tabela de preço interna`, () => {
      const arquivos = arquivosDe(join(RAIZ, rota))
      // Rota vazia seria o teste passando por não olhar nada — isso é falha.
      expect(arquivos.length).toBeGreaterThan(0)
      for (const arquivo of arquivos) {
        const conteudo = readFileSync(arquivo, 'utf8')
        for (const proibido of PROIBIDOS) {
          expect(proibido.test(conteudo), `${arquivo} menciona ${proibido}`).toBe(false)
        }
      }
    })
  }
})
