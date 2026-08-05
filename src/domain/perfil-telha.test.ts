import { describe, it, expect } from 'vitest'
import { imagemDoPerfil, nomeComModelo, modeloPorExtenso } from './perfil-telha'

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

describe('modelo na frente do tipo do produto', () => {
  // PEDIDO (Rodrigo, 05/08/2026): "precisa ficar o MODELO da telha, na frente
  // do tipo do produto."
  it('junta nome e modelo como no material oficial', () => {
    expect(nomeComModelo('Telha Semi Termo', 'TM25/1020')).toBe('Telha Semi Termo — TM 25/1020')
    expect(nomeComModelo('Telha Termo', 'TM40/980')).toBe('Telha Termo — TM 40/980')
  })

  it('o modelo sai com espaço, como no desenho e no catálogo', () => {
    // No banco é chave de junção (sem espaço); no papel é o que o cliente lê.
    expect(modeloPorExtenso('TM100/952')).toBe('TM 100/952')
    expect(modeloPorExtenso('tm17/980')).toBe('TM 17/980')
  })

  it('não repete o modelo quando o cadastro antigo já o traz no nome', () => {
    expect(nomeComModelo('Telha Trapézio Galvalume - TM 25/1020', 'TM25/1020')).toBe(
      'Telha Trapézio Galvalume - TM 25/1020',
    )
  })

  it('sem máquina devolve só o nome — nada de travessão solto no papel', () => {
    expect(nomeComModelo('Item avulso', null)).toBe('Item avulso')
    expect(nomeComModelo('Item avulso', '  ')).toBe('Item avulso')
  })

  it('sem nome não deixa a linha vazia', () => {
    expect(nomeComModelo(null, 'TM25/1020')).toBe('TM 25/1020')
    expect(nomeComModelo(null, null)).toBe('Produto')
  })
})
