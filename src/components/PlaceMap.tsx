/** 갈만한 곳 지도 보기: 저장한 장소를 지도에 한 번에 표시 (Leaflet + OpenStreetMap, 키 필요 없음) */
import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { CAT_ICON, type Place } from '../lib/places'

export default function PlaceMap({ places, onPick }: { places: Place[]; onPick: (p: Place) => void }) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)
  const pick = useRef(onPick)
  useEffect(() => { pick.current = onPick }, [onPick])

  useEffect(() => {
    if (!el.current) return
    const m = L.map(el.current, { zoomControl: true, attributionControl: true }).setView([36.4, 127.8], 7)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; OpenStreetMap',
    }).addTo(m)
    map.current = m
    layer.current = L.layerGroup().addTo(m)
    return () => { m.remove(); map.current = null }
  }, [])

  useEffect(() => {
    const m = map.current, g = layer.current
    if (!m || !g) return
    g.clearLayers()
    const pts: L.LatLngExpression[] = []
    for (const p of places) {
      if (p.lat == null || p.lng == null) continue
      const icon = L.divIcon({
        className: 'pmap-pin',
        html: `<span class="pmap-dot${p.status === 'visited' ? ' visited' : ''}">${CAT_ICON[p.category] ?? '📍'}</span>`,
        iconSize: [34, 34], iconAnchor: [17, 17],
      })
      const mk = L.marker([p.lat, p.lng], { icon, title: p.name }).addTo(g)
      mk.bindTooltip(p.name, { direction: 'top', offset: [0, -16] })
      mk.on('click', () => pick.current(p))
      pts.push([p.lat, p.lng])
    }
    if (pts.length === 1) m.setView(pts[0], 15)
    else if (pts.length > 1) m.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 15 })
  }, [places])

  return <div ref={el} className="pmap" />
}
