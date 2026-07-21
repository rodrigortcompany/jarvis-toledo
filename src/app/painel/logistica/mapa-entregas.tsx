'use client'

// Mapa de entregas (Client Component). Leaflet + OpenStreetMap carregados via CDN
// (sem dependência npm — o app não está sob CSP de artifact). Renderiza um pino
// por entrega, colorido pelo caminhão/carga, com popup do pedido. Trocar por Google
// Maps depois = só reescrever este componente (a página não muda).

import { useEffect, useRef } from 'react'

export interface PinEntrega {
  lat: number
  lng: number
  cor: string
  titulo: string
  sub: string
}

const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
const LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'

/* eslint-disable @typescript-eslint/no-explicit-any */
// Leaflet vem de CDN (sem @types); tipamos como `any` só aqui, na fronteira.
function carregarLeaflet(): Promise<any> {
  return new Promise((resolve, reject) => {
    const w = window as any
    if (w.L) return resolve(w.L)
    if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = LEAFLET_CSS
      document.head.appendChild(link)
    }
    const existente = document.querySelector(`script[src="${LEAFLET_JS}"]`) as HTMLScriptElement | null
    if (existente) {
      existente.addEventListener('load', () => resolve(w.L))
      if (w.L) resolve(w.L)
      return
    }
    const s = document.createElement('script')
    s.src = LEAFLET_JS
    s.async = true
    s.onload = () => resolve(w.L)
    s.onerror = reject
    document.head.appendChild(s)
  })
}

export default function MapaEntregas({ pins }: { pins: PinEntrega[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const mapRef = useRef<any>(null)

  useEffect(() => {
    let cancelado = false
    carregarLeaflet()
      .then((L) => {
        if (cancelado || !ref.current || !L) return
        if (mapRef.current) {
          mapRef.current.remove()
          mapRef.current = null
        }
        const map = L.map(ref.current, { scrollWheelZoom: true }).setView([-19.75, -47.93], 7)
        mapRef.current = map
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '© OpenStreetMap',
          maxZoom: 19,
        }).addTo(map)

        const pontos: [number, number][] = []
        for (const p of pins) {
          L.circleMarker([p.lat, p.lng], {
            radius: 9,
            color: '#ffffff',
            weight: 2,
            fillColor: p.cor,
            fillOpacity: 1,
          })
            .addTo(map)
            .bindPopup(`<b>${p.titulo}</b><br>${p.sub}`)
          pontos.push([p.lat, p.lng])
        }
        if (pontos.length === 1) map.setView(pontos[0], 12)
        else if (pontos.length > 1) map.fitBounds(pontos, { padding: [40, 40], maxZoom: 12 })
      })
      .catch(() => {})

    return () => {
      cancelado = true
      if (mapRef.current) {
        mapRef.current.remove()
        mapRef.current = null
      }
    }
  }, [pins])

  return <div ref={ref} className="h-[68vh] w-full rounded-xl border border-gray-200 shadow-sm" />
}
