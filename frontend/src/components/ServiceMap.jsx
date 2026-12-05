import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerIconRetina from 'leaflet/dist/images/marker-icon-2x.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'

L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIconRetina,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
})

export function ServiceMap({ services, onSelect, sampleLabel }) {
  const elementRef = useRef(null)
  const mapRef = useRef(null)
  const markersRef = useRef(null)
  const selectRef = useRef(onSelect)
  const initialServiceRef = useRef(services[0])

  useEffect(() => { selectRef.current = onSelect }, [onSelect])

  useEffect(() => {
    const first = initialServiceRef.current
    const map = L.map(elementRef.current, { scrollWheelZoom: false })
      .setView([first.lat, first.lng], 12)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map)
    mapRef.current = map
    markersRef.current = L.layerGroup().addTo(map)
    map.zoomControl.setPosition('topright')
    return () => {
      map.remove()
      mapRef.current = null
      markersRef.current = null
    }
  }, [])

  useEffect(() => {
    const layer = markersRef.current
    if (!layer) return
    layer.clearLayers()
    const bounds = []
    for (const service of services) {
      const marker = L.marker([service.lat, service.lng], {
        icon: L.icon({
          iconUrl: markerIcon,
          iconRetinaUrl: markerIconRetina,
          shadowUrl: markerShadow,
          iconSize: [48, 48],
          iconAnchor: [24, 48],
          popupAnchor: [0, -48],
        }),
        title: service.name,
        alt: service.name,
        keyboard: true,
      }).addTo(layer)
      const markerLabel = service.sample === true ? `${service.name} — ${sampleLabel}` : service.name
      marker.bindTooltip(escapeHtml(markerLabel))
      marker.on('click', () => selectRef.current?.(service.id))
      bounds.push([service.lat, service.lng])
    }
    if (bounds.length === 1) mapRef.current?.setView(bounds[0], 12)
    else if (bounds.length > 1) mapRef.current?.fitBounds(bounds, { padding: [24, 24] })
  }, [sampleLabel, services])

  return <div ref={elementRef} className="h-80 w-full rounded-card border border-border bg-surface-mint" role="region" aria-label="Map of services" />
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character])
}
