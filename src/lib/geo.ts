import 'server-only'

// Geocodificação e rota (server-only). PROVIDER ATUAL: OpenStreetMap — Nominatim
// (endereço → coordenada) e OSRM (otimização de rota). Grátis, sem chave. Para
// migrar pro Google depois, basta reimplementar estas funções mantendo a
// assinatura — as telas não mudam. Política Nominatim: User-Agent válido + ≤1 req/s.

const UA = 'ToledoOS/1.0 (ERP Toledo Metais; contato rtcompanybr@gmail.com)'

export interface Coordenada {
  lat: number
  lng: number
}

/** Endereço em texto → coordenada (1ª correspondência no Brasil). null se falhar. */
export async function geocodificar(enderecoTexto: string): Promise<Coordenada | null> {
  const q = enderecoTexto.trim()
  if (!q) return null
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`
    const res = await fetch(url, { headers: { 'User-Agent': UA }, cache: 'no-store' })
    if (!res.ok) return null
    const data = (await res.json()) as { lat: string; lon: string }[]
    const p = data[0]
    if (!p) return null
    const lat = Number(p.lat)
    const lng = Number(p.lon)
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null
  } catch {
    return null
  }
}

export interface ParadaRota {
  /** Ordem otimizada (0 = origem/fábrica). */
  ordem: number
  indiceEntrada: number
  coord: Coordenada
}
export interface RotaOtimizada {
  paradas: ParadaRota[]
  distanciaKm: number
  duracaoMin: number
  /** Geometria (lista de [lng,lat]) pra desenhar a linha no mapa. */
  geometria: [number, number][]
}

/**
 * Otimiza a ORDEM das paradas a partir de uma origem (a fábrica) usando o serviço
 * `trip` do OSRM (resolve o TSP — melhor sequência) com roundtrip=false. Retorna a
 * ordem, distância, tempo e a geometria pra desenhar. `pontos[0]` é a origem.
 */
export async function otimizarRota(pontos: Coordenada[]): Promise<RotaOtimizada | null> {
  if (pontos.length < 2) return null
  try {
    const coords = pontos.map((p) => `${p.lng},${p.lat}`).join(';')
    const url = `https://router.project-osrm.org/trip/v1/driving/${coords}?source=first&roundtrip=false&overview=full&geometries=geojson`
    const res = await fetch(url, { headers: { 'User-Agent': UA }, cache: 'no-store' })
    if (!res.ok) return null
    const data = (await res.json()) as {
      code: string
      trips?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[]
      waypoints?: { waypoint_index: number }[]
    }
    if (data.code !== 'Ok' || !data.trips?.[0] || !data.waypoints) return null
    const trip = data.trips[0]
    const paradas: ParadaRota[] = data.waypoints.map((w, i) => ({
      ordem: w.waypoint_index,
      indiceEntrada: i,
      coord: pontos[i],
    }))
    return {
      paradas: paradas.sort((a, b) => a.ordem - b.ordem),
      distanciaKm: Math.round((trip.distance / 1000) * 10) / 10,
      duracaoMin: Math.round(trip.duration / 60),
      geometria: trip.geometry.coordinates,
    }
  } catch {
    return null
  }
}
