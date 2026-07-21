import { describe, it, expect } from 'vitest'
import { escolherMaquina, type MaquinaCapaz } from './kanban'

const M = (id: string, ativo: boolean, tipos: string[], status: string): MaquinaCapaz => ({
  id,
  ativo,
  tipos_produto: tipos,
  status_operacional: status,
})

describe('escolherMaquina (atribuição automática no PCP)', () => {
  it('escolhe a máquina ativa que cobre o tipo', () => {
    const maquinas = [M('a', true, ['TRAPEZIO_25', 'TRAPEZIO_40'], 'OPERANDO'), M('b', true, ['TRAPEZIO_100'], 'OPERANDO')]
    expect(escolherMaquina('TRAPEZIO_100', maquinas)?.id).toBe('b')
    expect(escolherMaquina('TRAPEZIO_40', maquinas)?.id).toBe('a')
  })

  it('retorna null quando nenhuma máquina cobre o tipo', () => {
    expect(escolherMaquina('FORRO', [M('a', true, ['TRAPEZIO_25'], 'OPERANDO')])).toBeNull()
  })

  it('ignora inativa e prefere a que está OPERANDO', () => {
    const maquinas = [M('a', false, ['FORRO'], 'OPERANDO'), M('b', true, ['FORRO'], 'QUEBRADA'), M('c', true, ['FORRO'], 'OPERANDO')]
    expect(escolherMaquina('FORRO', maquinas)?.id).toBe('c')
  })

  it('NÃO aloca em máquina não-operante — retorna null (PCP atribui na mão)', () => {
    expect(escolherMaquina('FORRO', [M('b', true, ['FORRO'], 'MANUTENCAO')])).toBeNull()
    expect(escolherMaquina('FORRO', [M('b', true, ['FORRO'], 'QUEBRADA')])).toBeNull()
  })
})
