import 'server-only'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { tituloDoMarkdown } from '@/domain/markdown'

/**
 * Documentação viva: os .md de `docs/` lidos direto do disco.
 *
 * Por que ler do arquivo em vez de duplicar o texto em TypeScript: o documento
 * precisa ser o MESMO objeto que está no repositório. Duplicar significa que um
 * dia o que está na tela e o que está no git divergem — e aí a documentação
 * vira decoração.
 *
 * Os arquivos entram no bundle da Vercel via `outputFileTracingIncludes`
 * (next.config.ts). Sem isso, funciona no Mac e some em produção.
 */

/** Pastas publicadas. Só estas — `docs/` tem outras coisas que não são para a tela. */
export const SECOES = [
  { slug: 'areas', dir: 'docs/areas', titulo: 'Áreas da empresa', sub: 'O que cada área faz e onde vive no sistema' },
  { slug: 'fiscal', dir: 'docs/fiscal', titulo: 'Módulo Fiscal', sub: 'Arquitetura, motor tributário e pendências' },
] as const

export type SlugSecao = (typeof SECOES)[number]['slug']

export interface DocItem {
  arquivo: string
  titulo: string
}

function dirDaSecao(slug: string): string | null {
  const s = SECOES.find((x) => x.slug === slug)
  return s ? path.join(process.cwd(), s.dir) : null
}

/**
 * ⚠️ Nome de arquivo é validado contra uma lista branca de caracteres, e o
 * caminho final é conferido contra o diretório da seção. Sem isso,
 * `../../.env` viraria leitura de segredo pela URL.
 */
function nomeSeguro(arquivo: string): boolean {
  return /^[a-z0-9._-]+\.md$/i.test(arquivo) && !arquivo.includes('..')
}

export async function listarDocs(slug: string): Promise<DocItem[]> {
  const dir = dirDaSecao(slug)
  if (!dir) return []
  let nomes: string[] = []
  try {
    nomes = (await fs.readdir(dir)).filter((n) => n.endsWith('.md'))
  } catch {
    return []
  }
  // README primeiro; o resto em ordem alfabética.
  nomes.sort((a, b) => (a === 'README.md' ? -1 : b === 'README.md' ? 1 : a.localeCompare(b, 'pt-BR')))

  const itens: DocItem[] = []
  for (const nome of nomes) {
    try {
      const md = await fs.readFile(path.join(dir, nome), 'utf-8')
      itens.push({ arquivo: nome, titulo: tituloDoMarkdown(md, nome.replace(/\.md$/, '')) })
    } catch {
      // arquivo ilegível não derruba o índice inteiro
    }
  }
  return itens
}

export async function lerDoc(slug: string, arquivo: string): Promise<string | null> {
  const dir = dirDaSecao(slug)
  if (!dir || !nomeSeguro(arquivo)) return null
  const alvo = path.join(dir, arquivo)
  if (!alvo.startsWith(dir + path.sep)) return null // trava de travessia
  try {
    return await fs.readFile(alvo, 'utf-8')
  } catch {
    return null
  }
}
