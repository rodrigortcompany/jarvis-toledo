// Testes do importador PONTE (PLANO §3.8) contra os goldens transcritos em
// docs/specs/golden-pedidos.md. A transcrição dos pedidos de venda 13268/13348
// está incompleta ([NÃO VISÍVEL NOS PRINTS]) — cobertos com o que há (endereço
// 13268) + 2 exemplos SINTÉTICOS no formato do ERP (13348-style e multi-produto
// com FILME/ELETROSTÁTICA), como manda o plano.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { numBR, normalizarTexto, parsearEndereco, parsearPedidoVenda } from './importador'

// ── GOLDEN 13315 — pedido de venda completo (golden-pedidos.md §B) ──────────

const VENDA_13315 = `
Telhas Prime LTDA
30.701.307/0001-80
(34) 90000-0001
Avenida Morum Bernardino, 1275
Presidente Roosevelt, Uberlândia - MG
38401-098

Pedido de Venda Nº 13315

Cliente: Bruno Martins da Silva — 111.444.777-35
Endereço: Rua Sebastião José Sobrinho, Nº 280. Bairro: Segismundo Pereira. 38408-280 - Uberlândia, MG
Contato: Celular: (34) 9237-0766
Vendedor(a): Maycon
Número do pedido: 13315
Data: 15/07/2026
Data prevista: 24/07/2026

Item SKU GTIN NCM Qtd Un Preço un Total
Telha forro Aço Amadeirado ESCURO 3D (TAM+EPS+FAM) 30 mm NCM: 7314.41.00 29,10 metro 121,00 3.521,10

Número de itens: 1
Soma das quantidades: 29,10
Total de produtos 3.521,10
Frete 100,00
Despesas 213,00
Total do pedido 3.834,10

Dias Data vencimento Forma de Pagamento Valor Observação
0 15/07/2026 Cartão de crédito 3.834,10 4X VIA LINK

Observações
CONDIÇÕES DE VALIDADE E ACEITE

Este Pedido de Venda integra o Contrato de Compra e Venda da TELHAS PRIME
LTDA, formando um único instrumento jurídico.

O CLIENTE declara que:

conferiu e aprovou todas as medidas, quantidades, especificações técnicas,
preços e prazos;

Observações técnicas:

Produto fabricado sob medida conforme especificações aprovadas pelo cliente.
Conferir atentamente todas as medidas antes da aprovação:

Produto 1
Tipo de telha: Telha Forro Aço Amadeirado Escuro 3D
EPS: 30
Medidas:
- 06 x 4,85 - sem Pingadeira
Total: 29,10
`

describe('golden 13315 — venda completa', () => {
  const r = parsearPedidoVenda(VENDA_13315)

  it('cabeçalho: número, cliente, CPF, vendedor, datas', () => {
    expect(r.numero_erp).toBe('13315')
    expect(r.cliente.nome).toBe('Bruno Martins da Silva')
    expect(r.cliente.cpf_cnpj).toBe('111.444.777-35')
    expect(r.vendedor).toBe('Maycon')
    expect(r.data_venda).toBe('15/07/2026')
    expect(r.data_prevista).toBe('24/07/2026')
    expect(r.telefone).toBe('(34) 9237-0766')
    expect(r.cliente_retira).toBe(false)
  })

  it('endereço de cadastro vira o endereço do pedido (sem endereço de entrega)', () => {
    expect(r.endereco_entrega).toBeNull()
    expect(r.endereco).not.toBeNull()
    expect(r.endereco!.logradouro).toBe('Rua Sebastião José Sobrinho')
    expect(r.endereco!.numero).toBe('280')
    expect(r.endereco!.bairro).toBe('Segismundo Pereira')
    expect(r.endereco!.cep).toBe('38408-280')
    expect(r.endereco!.cidade).toBe('Uberlândia')
    expect(r.endereco!.uf).toBe('MG')
  })

  it('REGRA DE OURO: medidas vêm do bloco Observações técnicas', () => {
    expect(r.itens).toHaveLength(1)
    const item = r.itens[0]
    expect(item.produto_nome).toBe('Telha Forro Aço Amadeirado Escuro 3D')
    expect(item.isolante).toEqual({ tipo: 'EPS', espessura_mm: 30 })
    expect(item.medidas).toEqual([{ quantidade: 6, comprimento_m: 4.85, largura_especial_cm: null, pingadeira: false }])
    expect(item.total_m2_informado).toBe(29.1)
    expect(item.com_filme).toBe(false)
    expect(item.pintura).toBeNull()
  })

  it('golden de área: 06 × 4,85 = 29,10 — sem aviso de divergência', () => {
    expect(r.avisos).toEqual([])
    const soma = r.itens[0].medidas.reduce((a, m) => a + m.quantidade * m.comprimento_m, 0)
    expect(soma).toBeCloseTo(29.1, 2)
  })

  it('linha da tabela em metro NÃO vira complemento', () => {
    expect(r.complementos).toEqual([])
  })
})

// ── GOLDEN 13338 — venda completa, SEM bloco técnico visível nos prints ─────

const VENDA_13338 = `
Pedido de Venda Nº 13338

Cliente: Juvenal Pereira da Rocha — 222.555.888-46, IE: 000000000.00-00
Endereço: Rua José Elias, Nº 50, AP 2902. Bairro: Jardim Karaíba. 38.411-201 - Uberlândia, MG
Endereço de entrega: Fazenda Vitória – Zona Rural, Nº s/n. Bairro: zora rural. 38420-000 - Monte Alegre de Minas, MG — Fone: (34) 9000-0004
Contato: Fone: (34) 90000-0003 · Celular: (34) 9000-0004
Vendedor(a): Maycon
Número do pedido: 13338
Situação: Aprovado
Data: 16/07/2026
Data prevista: 20/07/2026

Item SKU GTIN NCM Qtd Un Preço un Total
Telha Sanduiche Tradicional (TN+EPS +TN) 30mm 7314.41.00 215,40 metro 89,00 19.170,60
Parafuso Aço 4" (T. Sanduiche 30mm) 7415.33.00 186,00 unidad 1,00 186,00

Número de itens: 2
Soma das quantidades: 401,40
Total de produtos 19.356,60
Frete 750,00
Total do pedido 20.106,60
`

describe('golden 13338 — endereço de entrega + complemento (parafuso)', () => {
  const r = parsearPedidoVenda(VENDA_13338)

  it('cliente com IE: nome limpo + CPF', () => {
    expect(r.numero_erp).toBe('13338')
    expect(r.cliente.nome).toBe('Juvenal Pereira da Rocha')
    expect(r.cliente.cpf_cnpj).toBe('222.555.888-46')
    expect(r.data_venda).toBe('16/07/2026')
    expect(r.data_prevista).toBe('20/07/2026')
  })

  it('golden crítico: endereço de ENTREGA (fazenda) manda, com o fone dele', () => {
    expect(r.endereco_entrega).not.toBeNull()
    expect(r.endereco).toBe(r.endereco_entrega)
    expect(r.endereco!.logradouro).toBe('Fazenda Vitória – Zona Rural')
    expect(r.endereco!.numero).toBe('s/n')
    expect(r.endereco!.bairro).toBe('zora rural')
    expect(r.endereco!.cep).toBe('38420-000')
    expect(r.endereco!.cidade).toBe('Monte Alegre de Minas')
    expect(r.endereco!.uf).toBe('MG')
    expect(r.telefone).toBe('(34) 9000-0004')
    // Cadastro (apartamento em Uberlândia) fica disponível, mas não é o efetivo
    expect(r.endereco_cadastro!.cidade).toBe('Uberlândia')
    expect(r.endereco_cadastro!.numero).toBe('50, AP 2902')
  })

  it('parafuso (unidade ≠ metro) vira COMPLEMENTO, não item de telha', () => {
    expect(r.complementos).toEqual([{ nome: 'Parafuso Aço 4" (T. Sanduiche 30mm)', quantidade: 186, unidade: 'unidad' }])
  })

  it('sem bloco técnico: telha vem da tabela SEM medidas + aviso para preencher', () => {
    expect(r.itens).toHaveLength(1)
    const item = r.itens[0]
    expect(item.produto_nome).toContain('Telha Sanduiche Tradicional')
    expect(item.isolante).toEqual({ tipo: 'EPS', espessura_mm: 30 })
    expect(item.medidas).toEqual([])
    expect(item.total_m2_informado).toBe(215.4)
    expect(r.avisos.some((a) => a.includes('SEM medidas'))).toBe(true)
  })
})

// ── GOLDEN 13268 — só o topo do PDF de produção é visível; a venda não.
//    Cobrimos o que há: o endereço com "Nº 525 , casa 479" [sic]. ─────────────

describe('golden 13268 — endereço com espaço antes da vírgula [sic]', () => {
  it('parseia "Nº 525 , casa 479" mantendo o complemento no número', () => {
    const e = parsearEndereco('Avenida dos Ferreiras, Nº 525 , casa 479. Bairro: Aclimação. 38.406-136 - Uberlândia, MG')
    expect(e).not.toBeNull()
    expect(e!.logradouro).toBe('Avenida dos Ferreiras')
    expect(e!.numero).toBe('525 , casa 479')
    expect(e!.bairro).toBe('Aclimação')
    expect(e!.cep).toBe('38.406-136')
    expect(e!.cidade).toBe('Uberlândia')
    expect(e!.uf).toBe('MG')
  })
})

// ── SINTÉTICO 1 — formato do ERP, estilo 13348 (venda real não visível):
//    PINTURA SUPERIOR CERÂMICA + "de 5 cm" + com Pingadeira + CLIENTE RETIRA ──

const VENDA_SINTETICA_13348 = `
Pedido de Venda Nº 13348

Cliente: Fabio Guimarães de Melo — 111.222.333-44
Endereço: Rua Antônio Crescêncio, Nº 1025, Apto 3. Bairro: Bom Jesus. 38.400-636 - Uberlândia, MG
Contato: Celular: (34) 90000-0005
Vendedor(a): Diego Amorim
Número do pedido: 13348
Data: 16/07/2026
Data prevista: 20/07/2026

Observações
CLIENTE RETIRA

Observações técnicas:

Produto 1
Tipo de telha: Telha Sanduiche Tradicional PINTURA SUPERIOR CERÂMICA
EPS: 30
Medidas:
- 02 x 1,20 - de 5 cm - com Pingadeira
Total: 2,40
`

describe('sintético 1 (estilo 13348) — pintura, largura especial e retira', () => {
  const r = parsearPedidoVenda(VENDA_SINTETICA_13348)

  it('palavra-chave PINTURA SUPERIOR <cor> vira estrutura e sai do nome', () => {
    expect(r.itens).toHaveLength(1)
    const item = r.itens[0]
    expect(item.pintura).toEqual({ face: 'SUPERIOR', cor: 'CERAMICA' })
    expect(item.produto_nome).toBe('Telha Sanduiche Tradicional')
    expect(item.isolante).toEqual({ tipo: 'EPS', espessura_mm: 30 })
  })

  it('medida com "de 5 cm" → largura_especial_cm=5, COM pingadeira', () => {
    expect(r.itens[0].medidas).toEqual([
      { quantidade: 2, comprimento_m: 1.2, largura_especial_cm: 5, pingadeira: true },
    ])
  })

  it('golden de área 02 × 1,20 = 2,40 (Total do ERP conta q×c, sem o "de 5 cm")', () => {
    expect(r.itens[0].total_m2_informado).toBe(2.4)
    expect(r.avisos).toEqual([])
  })

  it('CLIENTE RETIRA detectado nas observações', () => {
    expect(r.cliente_retira).toBe(true)
    expect(r.endereco!.numero).toBe('1025, Apto 3')
  })
})

// ── SINTÉTICO 2 — multi-produto: FILME + PINTURA ELETROSTÁTICA + CNPJ ───────

const VENDA_SINTETICA_MULTI = `
Pedido de Venda Nº 13400

Cliente: Indústria XYZ Ltda — 12.345.678/0001-90
Endereço: Rodovia BR-050, Nº km 12. Bairro: Distrito Industrial. 38400-000 - Uberlândia, MG
Contato: Celular: (34) 99999-0000
Vendedor(a): Agnez
Número do pedido: 13400
Data: 18/07/2026
Data prevista: 25/07/2026

Observações técnicas:

Produto 1
Tipo de telha: Telha Trapézio 40 PINTURA ELETROSTÁTICA BRANCA COM FILME
Medidas:
- 10 x 6,00 - sem Pingadeira
- 04 x 3,50 - com Pingadeira
Total: 74,00

Produto 2
Tipo de telha: Telha Forro Natural
EPS: 50
Medidas:
- 08 x 2,50 - sem Pingadeira
Total: 20,00
`

describe('sintético 2 — multi-produto com FILME e PINTURA ELETROSTÁTICA', () => {
  const r = parsearPedidoVenda(VENDA_SINTETICA_MULTI)

  it('CNPJ e vendedor', () => {
    expect(r.cliente.nome).toBe('Indústria XYZ Ltda')
    expect(r.cliente.cpf_cnpj).toBe('12.345.678/0001-90')
    expect(r.vendedor).toBe('Agnez')
  })

  it('produto 1: FILME → com_filme; ELETROSTÁTICA não troca bobina mas registra a cor', () => {
    expect(r.itens).toHaveLength(2)
    const p1 = r.itens[0]
    expect(p1.com_filme).toBe(true)
    expect(p1.pintura).toEqual({ face: 'ELETROSTATICA', cor: 'BRANCA' })
    expect(p1.produto_nome).toBe('Telha Trapézio 40')
    expect(p1.isolante).toBeNull()
    expect(p1.medidas).toHaveLength(2)
    expect(p1.medidas[0]).toEqual({ quantidade: 10, comprimento_m: 6, largura_especial_cm: null, pingadeira: false })
    expect(p1.medidas[1]).toEqual({ quantidade: 4, comprimento_m: 3.5, largura_especial_cm: null, pingadeira: true })
    expect(p1.total_m2_informado).toBe(74)
  })

  it('produto 2: EPS 50 (espessura ≠ 30 prova que não é hardcoded)', () => {
    const p2 = r.itens[1]
    expect(p2.produto_nome).toBe('Telha Forro Natural')
    expect(p2.isolante).toEqual({ tipo: 'EPS', espessura_mm: 50 })
    expect(p2.com_filme).toBe(false)
    expect(p2.medidas).toEqual([{ quantidade: 8, comprimento_m: 2.5, largura_especial_cm: null, pingadeira: false }])
  })

  it('totais batem — sem avisos de divergência', () => {
    expect(r.avisos).toEqual([])
  })
})

// ── Conferência cruzada: total divergente gera AVISO (nunca bloqueio) ───────

describe('conferência cruzada do Total (regra de ouro do importador)', () => {
  it('total informado ≠ soma das medidas → aviso em português', () => {
    const r = parsearPedidoVenda(`
Pedido de Venda Nº 99999
Cliente: Teste da Silva — 000.000.000-00
Observações técnicas:
Produto 1
Tipo de telha: Telha Forro Teste
EPS: 30
Medidas:
- 06 x 4,85 - sem Pingadeira
Total: 30,00
`)
    expect(r.itens[0].medidas).toHaveLength(1)
    expect(r.avisos.some((a) => a.includes('difere da soma das medidas'))).toBe(true)
  })
})

// ── Helpers ─────────────────────────────────────────────────────────────────

describe('helpers puros', () => {
  it('numBR: vírgula decimal e milhar pt-BR', () => {
    expect(numBR('4,85')).toBe(4.85)
    expect(numBR('19.170,60')).toBe(19170.6)
    expect(numBR('30')).toBe(30)
    expect(numBR('')).toBeNull()
    expect(numBR('abc')).toBeNull()
  })

  it('normalizarTexto: caixa alta sem acento', () => {
    expect(normalizarTexto('Cerâmica')).toBe('CERAMICA')
    expect(normalizarTexto('Eletrostática')).toBe('ELETROSTATICA')
  })

  it('texto vazio → sem itens, com aviso', () => {
    const r = parsearPedidoVenda('')
    expect(r.itens).toEqual([])
    expect(r.avisos.length).toBeGreaterThan(0)
  })
})

/**
 * 🔴 DADO PESSOAL AQUI É FICTÍCIO, E TEM QUE CONTINUAR SENDO.
 *
 * Auditoria de segurança de 17/08/2026, a pedido do Rodrigo: "não pode vazar
 * NADA". Este arquivo e `docs/specs/golden-pedidos.md` nasceram da transcrição
 * literal de pedidos reais e carregavam, desde o commit inicial, o CPF, o nome,
 * o telefone e o endereço de clientes de verdade da Toledo — versionados, e
 * desde ontem também no GitHub.
 *
 * Os CPFs de exemplo agora são sintéticos com dígito verificador VÁLIDO, para o
 * teste continuar exercitando a validação de formato de verdade.
 *
 * ⚠️ Ao acrescentar um caso novo, use dado pessoal inventado. A tentação é
 * colar o PDF do pedido real inteiro, que é exatamente como o problema entrou.
 */
describe('nenhum CPF real entra no repositório', () => {
  it('os CPFs de exemplo são os sintéticos conhecidos', () => {
    const src: string = readFileSync(new URL(import.meta.url), 'utf8')
    const cpfs = [...new Set(src.match(/\d{3}\.\d{3}\.\d{3}-\d{2}/g) ?? [])]
    // Sintéticos conhecidos. `000.000.000-00` é a IE fictícia do golden 2.
    const PERMITIDOS = ['111.444.777-35', '222.555.888-46', '111.222.333-44', '123.456.789-00', '000.000.000-00']
    expect(cpfs.filter((c) => !PERMITIDOS.includes(c))).toEqual([])
  })
})
