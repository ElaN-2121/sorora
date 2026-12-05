import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const LEVEL_COLORS = {
  insufficient: 'text-muted',
  low: 'primary',
  medium: 'warning',
  high: 'danger',
}

function tokenColor(token) {
  if (typeof window === 'undefined') return ''
  return getComputedStyle(document.documentElement).getPropertyValue(`--color-${token}`).trim()
}

function validCenter(center) {
  return Number.isFinite(center?.lat) && Number.isFinite(center?.lng) &&
    center.lat >= -90 && center.lat <= 90 && center.lng >= -180 && center.lng <= 180
}

function hasRenderableCenter(area) {
  return validCenter(area.center) && !(area.sample === true && area.center.lat === 0 && area.center.lng === 0)
}

export function AreaInsightMap({ areas, label }) {
  const mapElement = useRef(null)
  const mapInstance = useRef(null)
  const layerInstance = useRef(null)

  useEffect(() => {
    const firstArea = areas.find(hasRenderableCenter)
    const map = L.map(mapElement.current, {
      scrollWheelZoom: false,
      maxZoom: 11,
      minZoom: 2,
    })
    if (firstArea) map.setView([firstArea.center.lat, firstArea.center.lng], 7)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 11,
    }).addTo(map)
    map.zoomControl.setPosition('topright')
    mapInstance.current = map
    layerInstance.current = L.layerGroup().addTo(map)
    return () => {
      map.remove()
      mapInstance.current = null
      layerInstance.current = null
    }
  }, [areas])

  useEffect(() => {
    const layer = layerInstance.current
    if (!layer) return
    layer.clearLayers()
    const bounds = []
    for (const area of areas) {
      if (!hasRenderableCenter(area)) continue
      const color = tokenColor(LEVEL_COLORS[area.level])
      const circle = L.circle(area.center, {
        radius: 2200,
        color,
        fillColor: color,
        fillOpacity: 0.32,
        weight: 2,
        interactive: false,
      }).addTo(layer)
      circle.bindTooltip(`${area.name} — ${label(area.level)}${area.sample === true ? ` — ${label('sampleData')}` : ''}`)
      bounds.push([area.center.lat, area.center.lng])
    }
    if (bounds.length === 1) mapInstance.current?.setView(bounds[0], 7)
    if (bounds.length > 1) mapInstance.current?.fitBounds(bounds, { padding: [32, 32], maxZoom: 7 })
  }, [areas, label])

  return <div ref={mapElement} className="h-80 w-full rounded-card border border-border" role="region" aria-label={label('map')} />
}
