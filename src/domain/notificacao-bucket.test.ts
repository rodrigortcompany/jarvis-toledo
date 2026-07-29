import { describe, expect, it } from 'vitest'
import { caminhoNoBucket } from './notificacao'

// O "remover anexo" dizia que tinha removido e deixava o arquivo no bucket
// PÚBLICO respondendo 200 pra sempre. Pra apagar de verdade é preciso descobrir
// o caminho dentro do bucket — inclusive dos anexos antigos, que foram salvos
// sem o campo `path`.

const BUCKET = 'toledo-notif'
const BASE = 'https://awudvnsmgnhuzdwksnhi.supabase.co/storage/v1/object/public'

describe('caminhoNoBucket', () => {
  it('extrai o caminho de uma URL pública do Storage', () => {
    expect(caminhoNoBucket(`${BASE}/${BUCKET}/ENTREGUE/abc-123-foto.jpg`, BUCKET)).toBe('ENTREGUE/abc-123-foto.jpg')
  })

  it('desfaz o percent-encoding — nome com espaço tem que casar no bucket', () => {
    expect(caminhoNoBucket(`${BASE}/${BUCKET}/ROTA/uuid-tabela%20de%20precos.pdf`, BUCKET)).toBe(
      'ROTA/uuid-tabela de precos.pdf',
    )
  })

  it('ignora query string (?t=... que o Storage às vezes anexa)', () => {
    expect(caminhoNoBucket(`${BASE}/${BUCKET}/PRODUCAO/x.png?t=123`, BUCKET)).toBe('PRODUCAO/x.png')
  })

  it('devolve null para URL de OUTRO bucket — nunca apagar às cegas', () => {
    expect(caminhoNoBucket(`${BASE}/outro-bucket/PRODUCAO/x.png`, BUCKET)).toBeNull()
  })

  it('devolve null para URL que não é do Storage', () => {
    expect(caminhoNoBucket('https://exemplo.com/foto.jpg', BUCKET)).toBeNull()
    expect(caminhoNoBucket('', BUCKET)).toBeNull()
  })

  it('devolve null quando não sobra caminho depois do bucket', () => {
    expect(caminhoNoBucket(`${BASE}/${BUCKET}/`, BUCKET)).toBeNull()
  })
})
