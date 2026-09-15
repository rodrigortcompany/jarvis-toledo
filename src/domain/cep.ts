/**
 * CEP → ENDEREÇO. Rodrigo, 15/09/2026: "PUXAR endereço automático ao digitar o
 * CEP no GANHO".
 *
 * Duas fontes públicas, a segunda só quando a primeira não responde: ViaCEP e
 * BrasilAPI. Aqui só a leitura das respostas (SEM I/O); quem busca é
 * `lib/buscar-cep`.
 *
 * ⚠️ "NÃO EXISTE" E "NÃO RESPONDEU" SÃO COISAS DIFERENTES. CEP que não existe
 * barra o Ganho com papel (a nota volta). Fonte fora do ar NÃO barra: a
 * vendedora digita o endereço à mão e a venda segue — internet ruim não pode
 * perder cliente.
 */

export interface EnderecoDoCep {
  logradouro: string
  bairro: string
  cidade: string
  uf: string
}

export type ResultadoCep = { ok: true; endereco: EnderecoDoCep } | { ok: false; motivo: 'NAO_EXISTE' | 'FORA_DO_AR' }

const txt = (v: unknown) => String(v ?? '').trim()

export function soDigitosDoCep(v: unknown): string {
  return txt(v).replace(/\D/g, '').slice(0, 8)
}

/** "13970000" → "13970-000", enquanto se digita. */
export function mascararCep(v: unknown): string {
  const d = soDigitosDoCep(v)
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d
}

/** Resposta do ViaCEP. `null` quando não dá para ler (conta como fora do ar). */
export function lerViaCep(json: unknown): ResultadoCep | null {
  if (!json || typeof json !== 'object') return null
  const j = json as Record<string, unknown>
  if (j.erro === true || j.erro === 'true') return { ok: false, motivo: 'NAO_EXISTE' }
  const uf = txt(j.uf).toUpperCase()
  const cidade = txt(j.localidade)
  if (!uf || !cidade) return null
  return { ok: true, endereco: { logradouro: txt(j.logradouro), bairro: txt(j.bairro), cidade, uf } }
}

/** Resposta da BrasilAPI (`/api/cep/v1`). */
export function lerBrasilApi(status: number, json: unknown): ResultadoCep | null {
  if (status === 404) return { ok: false, motivo: 'NAO_EXISTE' }
  if (status !== 200 || !json || typeof json !== 'object') return null
  const j = json as Record<string, unknown>
  const uf = txt(j.state).toUpperCase()
  const cidade = txt(j.city)
  if (!uf || !cidade) return null
  return { ok: true, endereco: { logradouro: txt(j.street), bairro: txt(j.neighborhood), cidade, uf } }
}
