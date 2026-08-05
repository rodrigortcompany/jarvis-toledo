import { describe, it, expect } from 'vitest'
import { imagemDoPerfil } from './perfil-telha'

describe('imagem do perfil vem da máquina', () => {
  // Rodrigo (05/08/2026) mandou os desenhos com cotas e norma NBR: "use
  // exatamente como estou mandando" — o SVG aproximado não tem cota nenhuma.
  it('monta o caminho a partir do nome da máquina', () => {
    expect(imagemDoPerfil('TM25/1020')).toBe('/perfis/tm25-1020.png')
    expect(imagemDoPerfil('TM17/980')).toBe('/perfis/tm17-980.png')
    expect(imagemDoPerfil('TM100/952')).toBe('/perfis/tm100-952.png')
  })

  it('espaço e caixa não mudam o arquivo — o cadastro varia, o arquivo não', () => {
    expect(imagemDoPerfil('  tm40/980  ')).toBe('/perfis/tm40-980.png')
    expect(imagemDoPerfil('TM 40/1020')).toBe('/perfis/tm40-1020.png')
  })

  it('sem máquina não aponta para lugar nenhum', () => {
    expect(imagemDoPerfil(null)).toBeNull()
    expect(imagemDoPerfil('')).toBeNull()
    expect(imagemDoPerfil('   ')).toBeNull()
  })

  it('nome malicioso não escapa da pasta /perfis', () => {
    // O nome da máquina vem do cadastro, que é editável — então o caminho
    // precisa ser seguro por construção, não por confiança. Ponto e barra
    // caem no filtro e o arquivo continua dentro de /perfis/.
    const r = imagemDoPerfil('../../etc/passwd')!
    expect(r.startsWith('/perfis/')).toBe(true)
    expect(r).not.toContain('..')
    expect(r.slice('/perfis/'.length)).toMatch(/^[a-z0-9-]+\.png$/)
  })
})
