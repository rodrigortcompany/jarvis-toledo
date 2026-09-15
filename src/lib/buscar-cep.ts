// Busca o endereço do CEP no navegador: ViaCEP e, se não responder, BrasilAPI.
// As duas aceitam chamada direta do navegador (CORS aberto), e a CSP do app só
// restringe `frame-ancestors`. Regras e leitura das respostas: `domain/cep`.

import { lerBrasilApi, lerViaCep, soDigitosDoCep, type ResultadoCep } from '@/domain/cep'

const TEMPO_MAXIMO_MS = 5000

async function comTempo(url: string): Promise<Response | null> {
  const controle = new AbortController()
  const relogio = setTimeout(() => controle.abort(), TEMPO_MAXIMO_MS)
  try {
    return await fetch(url, { signal: controle.signal, headers: { Accept: 'application/json' } })
  } catch {
    return null
  } finally {
    clearTimeout(relogio)
  }
}

export async function buscarCep(cep: string): Promise<ResultadoCep> {
  const d = soDigitosDoCep(cep)
  if (d.length !== 8) return { ok: false, motivo: 'NAO_EXISTE' }

  const via = await comTempo(`https://viacep.com.br/ws/${d}/json/`)
  if (via?.ok) {
    const lido = lerViaCep(await via.json().catch(() => null))
    if (lido) return lido
  }
  const brasil = await comTempo(`https://brasilapi.com.br/api/cep/v1/${d}`)
  if (brasil) {
    const lido = lerBrasilApi(brasil.status, await brasil.json().catch(() => null))
    if (lido) return lido
  }
  return { ok: false, motivo: 'FORA_DO_AR' }
}
