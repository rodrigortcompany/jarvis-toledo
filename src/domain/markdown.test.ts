import { describe, it, expect } from 'vitest'
import { markdownParaHtml, tituloDoMarkdown } from './markdown'

describe('markdownParaHtml — segurança primeiro', () => {
  it('HTML no markdown NÃO vira HTML na tela', () => {
    const h = markdownParaHtml('<script>alert(1)</script>')
    expect(h).not.toContain('<script>')
    expect(h).toContain('&lt;script&gt;')
  })

  it('link javascript: não vira link', () => {
    const h = markdownParaHtml('[clique](javascript:alert(1))')
    expect(h).not.toContain('href="javascript')
    expect(h).toContain('clique')
  })

  it('link http e caminho interno passam', () => {
    expect(markdownParaHtml('[a](https://x.com)')).toContain('href="https://x.com"')
    expect(markdownParaHtml('[b](./outro.md)')).toContain('href="./outro.md"')
    expect(markdownParaHtml('[c](/painel)')).toContain('href="/painel"')
  })
})

describe('markdownParaHtml — o que os documentos usam', () => {
  it('títulos de 1 a 6', () => {
    expect(markdownParaHtml('# a')).toBe('<h1>a</h1>')
    expect(markdownParaHtml('### c')).toBe('<h3>c</h3>')
  })

  it('negrito e código inline', () => {
    const h = markdownParaHtml('isto é **forte** e isto é `código`')
    expect(h).toContain('<strong>forte</strong>')
    expect(h).toContain('<code>código</code>')
  })

  it('asterisco DENTRO de código não vira negrito', () => {
    const h = markdownParaHtml('use `**assim**` no texto')
    expect(h).toContain('<code>**assim**</code>')
    expect(h).not.toContain('<strong>')
  })

  it('tabela vira table com cabeçalho', () => {
    const h = markdownParaHtml('| a | b |\n|---|---|\n| 1 | 2 |')
    expect(h).toContain('<th>a</th>')
    expect(h).toContain('<td>1</td>')
    expect(h).toContain('tabela-rolavel') // tabela larga não estoura a página
  })

  it('bloco de código preserva o conteúdo', () => {
    const h = markdownParaHtml('```\nconst x = 1 < 2\n```')
    expect(h).toContain('<pre><code>')
    expect(h).toContain('const x = 1 &lt; 2')
  })

  it('mermaid vira pre próprio, não erro', () => {
    const h = markdownParaHtml('```mermaid\nflowchart LR\n  A --> B\n```')
    expect(h).toContain('class="mermaid"')
    expect(h).toContain('A --&gt; B')
  })

  it('lista com e sem número', () => {
    expect(markdownParaHtml('- um\n- dois')).toBe('<ul><li>um</li><li>dois</li></ul>')
    expect(markdownParaHtml('1. um\n2. dois')).toContain('<ol>')
  })

  it('checkbox do plano vira caixinha legível', () => {
    const h = markdownParaHtml('- [ ] pendente\n- [x] feito')
    expect(h).toContain('☐ pendente')
    expect(h).toContain('☑ feito')
  })

  it('citação de várias linhas vira um blockquote só', () => {
    const h = markdownParaHtml('> linha um\n> linha dois')
    expect(h.match(/<blockquote>/g)?.length).toBe(1)
    expect(h).toContain('linha um')
    expect(h).toContain('linha dois')
  })

  it('parágrafo junta linhas seguidas', () => {
    expect(markdownParaHtml('uma frase\nquebrada aqui')).toBe('<p>uma frase quebrada aqui</p>')
  })

  it('documento vazio não quebra', () => {
    expect(markdownParaHtml('')).toBe('')
  })
})

describe('tituloDoMarkdown', () => {
  it('usa o primeiro h1', () => {
    expect(tituloDoMarkdown('# Comercial\n\ntexto', 'x')).toBe('Comercial')
  })

  it('sem h1, usa o padrão (nome do arquivo)', () => {
    expect(tituloDoMarkdown('## só h2', 'comercial.md')).toBe('comercial.md')
  })
})
