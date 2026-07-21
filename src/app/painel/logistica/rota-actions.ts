'use server'

// Otimização de rota da carga (Fase 3 / Logística). Usa OSRM (grátis, via geo.ts):
// geocodifica o que faltar, calcula a MELHOR ordem das paradas, grava a ordem em
// toledo_romaneio_pedidos.ordem e o resumo (km/min) no romaneio. Sem pedágio/diesel
// (fora do escopo agora). Trocar por Google depois = só reescrever geo.ts.

import { revalidatePath } from 'next/cache'
import { AcessoNegado, auditar, db, exigirPapel } from '@/lib/data'
import { geocodificar, otimizarRota, type Coordenada } from '@/lib/geo'

interface EnderecoGeo {
  id: string
  lat: number | string | null
  lng: number | string | null
  logradouro: string | null
  numero: string | null
  bairro: string | null
  cidade: string | null
  uf: string | null
  cep: string | null
}

export async function otimizarRotaRomaneio(romaneioId: string): Promise<{ ok: boolean; msg: string }> {
  let userId: string
  try {
    userId = (await exigirPapel('logistica', 'pcp')).perfil.user_id
  } catch (e) {
    return { ok: false, msg: e instanceof AcessoNegado ? e.message : 'Sem permissão.' }
  }

  const { data: vinc } = await db()
    .from('toledo_romaneio_pedidos')
    .select('pedido_id, pedido:pedido_id(endereco:endereco_entrega_id(id, lat, lng, logradouro, numero, bairro, cidade, uf, cep))')
    .eq('romaneio_id', romaneioId)
    .order('ordem')
  const linhas = (vinc ?? []) as unknown as { pedido_id: string; pedido: { endereco: EnderecoGeo | null } | null }[]

  // Geocodifica na hora o que ainda não tem coordenada (e guarda no endereço).
  const pontos: { pedido_id: string; coord: Coordenada }[] = []
  for (const l of linhas) {
    const e = l.pedido?.endereco
    if (!e) continue
    let lat = e.lat != null ? Number(e.lat) : null
    let lng = e.lng != null ? Number(e.lng) : null
    if ((lat == null || lng == null) && e.cidade) {
      const q = [e.logradouro, e.numero, e.bairro, e.cidade, e.uf, e.cep].filter(Boolean).join(', ') + ', Brasil'
      const c = await geocodificar(q)
      if (c) {
        lat = c.lat
        lng = c.lng
        await db().from('toledo_enderecos').update({ lat, lng, geocode_em: new Date().toISOString() }).eq('id', e.id)
      }
    }
    if (lat != null && lng != null) pontos.push({ pedido_id: l.pedido_id, coord: { lat, lng } })
  }

  if (pontos.length < 2) {
    return { ok: false, msg: 'Precisa de ao menos 2 entregas com endereço localizado para otimizar a rota.' }
  }

  const rota = await otimizarRota(pontos.map((p) => p.coord))
  if (!rota) return { ok: false, msg: 'Não deu pra calcular a rota agora (serviço indisponível). Tente novamente.' }

  // rota.paradas vem ordenada; indiceEntrada aponta o ponto original → grava a ordem.
  for (let i = 0; i < rota.paradas.length; i++) {
    const pedidoId = pontos[rota.paradas[i].indiceEntrada].pedido_id
    await db().from('toledo_romaneio_pedidos').update({ ordem: i }).eq('romaneio_id', romaneioId).eq('pedido_id', pedidoId)
  }
  await db()
    .from('toledo_romaneios')
    .update({ rota_km: rota.distanciaKm, rota_min: rota.duracaoMin, rota_otimizada_em: new Date().toISOString() })
    .eq('id', romaneioId)

  await auditar({
    usuario_id: userId,
    acao: 'romaneio.otimizar_rota',
    entidade: 'romaneio',
    entidade_id: romaneioId,
    depois: { km: rota.distanciaKm, min: rota.duracaoMin, paradas: pontos.length },
  })
  revalidatePath(`/painel/logistica/romaneios/${romaneioId}`)
  return { ok: true, msg: `Rota otimizada: ${pontos.length} paradas · ${rota.distanciaKm} km · ~${rota.duracaoMin} min.` }
}
