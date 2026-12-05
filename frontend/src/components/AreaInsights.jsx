import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { ApiError, getAreas } from '../lib/api.js'
import { translate } from '../i18n/index.js'

const AreaInsightMap = lazy(() => import('./AreaInsightMap.jsx').then((module) => ({ default: module.AreaInsightMap })))
const LEVELS = ['low', 'medium', 'high', 'insufficient']

const LEVEL_TILE = {
  insufficient: 'border-dashed border-border bg-surface text-text',
  low: 'border-border bg-surface-lavender text-text',
  medium: 'border-primary bg-primary/20 text-text',
  high: 'border-primary bg-primary text-primary-contrast',
}

const LEVEL_SWATCH = {
  insufficient: 'border-dashed border-border bg-surface',
  low: 'border-border bg-surface-lavender',
  medium: 'border-primary bg-primary/20',
  high: 'border-primary bg-primary',
}

const TOPIC_LABELS = {
  poor_lighting: 'Poor lighting',
  harassment: 'Harassment',
  unsafe_transport: 'Unsafe transport',
  stalking: 'Stalking',
}

function formatTopic(key) {
  if (TOPIC_LABELS[key]) return TOPIC_LABELS[key]
  return String(key || '')
    .replace(/_/g, ' ')
    .replace(/^\w/, (ch) => ch.toUpperCase())
}

function hasCenter(area) {
  return Number.isFinite(area.center?.lat) && Number.isFinite(area.center?.lng) &&
    area.center.lat >= -90 && area.center.lat <= 90 && area.center.lng >= -180 && area.center.lng <= 180 &&
    !(area.sample === true && area.center.lat === 0 && area.center.lng === 0)
}

export function AreaInsights() {
  const navigate = useNavigate()
  const { language, refreshMe } = useAuth()
  const [areas, setAreas] = useState([])
  const [selectedZoneId, setSelectedZoneId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const t = useCallback((key) => translate(language, `areaInsights.${key}`), [language])
  const label = useCallback((key) => t(`levels.${key}`), [t])
  const mappedAreas = useMemo(() => areas.filter(hasCenter), [areas])
  const selectedArea = useMemo(
    () => areas.find((area) => area.zoneId === selectedZoneId) || areas[0] || null,
    [areas, selectedZoneId],
  )
  const selectedTopics = useMemo(() => {
    if (!selectedArea || selectedArea.level === 'insufficient' || !selectedArea.types) return []
    return Object.entries(selectedArea.types).filter(([, count]) => Number.isFinite(count) && count > 0)
  }, [selectedArea])
  const maxTopicCount = useMemo(
    () => selectedTopics.reduce((max, [, count]) => Math.max(max, count), 0),
    [selectedTopics],
  )

  useEffect(() => {
    let active = true
    Promise.allSettled([getAreas(), refreshMe()]).then(([areaResult]) => {
      if (!active) return
      if (areaResult.status === 'fulfilled') setAreas(areaResult.value)
      else {
        const err = areaResult.reason
        setError(err instanceof ApiError && err.message ? err.message : 'loadError')
      }
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [refreshMe])

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-3xl content-start gap-5 bg-background px-4 py-6 text-text sm:py-8">
      <div className="pr-28">
        <Button className="w-fit border-border bg-surface text-text" onClick={() => navigate('/app')}>{t('back')}</Button>
      </div>

      <header className="grid gap-3 rounded-card border border-border bg-surface-lavender p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold text-text">{t('title')}</h1>
          {areas.some((area) => area.sample === true) ? (
            <span className="w-fit rounded-control border border-border bg-surface px-3 py-1 text-sm font-medium text-text">
              {t('sampleData')}
            </span>
          ) : null}
        </div>
        <p className="text-sm text-text-muted">{t('privacyNote')}</p>
      </header>

      {loading ? <p role="status" className="text-sm text-text-muted">{t('loading')}</p> : null}
      {error ? <p role="alert" className="text-danger">{error === 'loadError' ? t('loadError') : error}</p> : null}
      {!loading && !error && areas.length === 0 ? <p className="text-text-muted">{t('none')}</p> : null}

      {!loading && mappedAreas.length > 0 ? (
        <section className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:p-5" aria-labelledby="area-map-heading">
          <h2 id="area-map-heading" className="text-xl font-semibold text-text">{t('map')}</h2>
          <Suspense fallback={<p role="status">{t('mapLoading')}</p>}>
            <AreaInsightMap areas={mappedAreas} label={label} />
          </Suspense>
          <p className="text-sm text-text-muted">© OpenStreetMap contributors</p>
        </section>
      ) : null}

      {!loading && areas.length > 0 ? (
        <section className="grid gap-4 rounded-card border border-border bg-surface-mint p-4 sm:p-5" aria-labelledby="zone-list-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="zone-list-heading" className="text-xl font-semibold text-text">{t('zones')}</h2>
            {areas.some((area) => area.sample === true) ? (
              <span className="w-fit rounded-control border border-border bg-surface px-3 py-1 text-sm font-medium text-text">
                {t('sampleData')}
              </span>
            ) : null}
          </div>
          {mappedAreas.length === 0 ? <p className="text-sm text-text-muted">{t('noMapCenters')}</p> : null}

          <div className="grid grid-cols-2 gap-3" role="group" aria-label={t('zones')}>
            {areas.map((area) => {
              const isSelected = selectedArea?.zoneId === area.zoneId
              return (
                <button
                  key={area.zoneId}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedZoneId(area.zoneId)}
                  className={`flex min-h-24 w-full flex-col items-center justify-center gap-1 rounded-card border p-3 text-center transition-shadow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                    LEVEL_TILE[area.level] || LEVEL_TILE.insufficient
                  } ${isSelected ? 'ring-2 ring-focus ring-offset-2' : ''}`}
                >
                  <span className="font-semibold leading-snug">{area.name}</span>
                  <span className="text-sm leading-snug opacity-90">{label(area.level)}</span>
                </button>
              )
            })}
          </div>
        </section>
      ) : null}

      {selectedArea ? (
        <section className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:p-5" aria-labelledby="selected-zone-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="selected-zone-heading" className="text-lg font-semibold text-text">
              {selectedArea.name} · {label(selectedArea.level)}
            </h2>
            {selectedArea.sample === true ? (
              <span className="w-fit rounded-control border border-border bg-surface-mint px-3 py-1 text-sm font-medium text-text">
                {t('sampleData')}
              </span>
            ) : null}
          </div>

          {selectedArea.level === 'insufficient' ? (
            <p className="text-sm text-text-muted">{label('insufficient')}</p>
          ) : (
            <div className="grid gap-3">
              {Number.isFinite(selectedArea.reportCount) && selectedArea.reportCount > 0 ? (
                <p className="text-sm text-text-muted">
                  {selectedArea.reportCount}
                  {selectedArea.windowDays ? ` · ${selectedArea.windowDays}d` : ''}
                </p>
              ) : null}
              {selectedTopics.length > 0 ? (
                <ul className="grid gap-2">
                  {selectedTopics.map(([topic, count]) => (
                    <li key={topic} className="grid gap-1">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-medium text-text">{formatTopic(topic)}</span>
                        <span className="font-semibold text-text">{count}</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-control bg-surface-lavender" aria-hidden="true">
                        <div
                          className="h-full rounded-control bg-primary"
                          style={{ width: `${maxTopicCount > 0 ? Math.round((count / maxTopicCount) * 100) : 0}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )}

          <p className="text-sm font-medium text-text-muted">{t('insufficientNote')}</p>
        </section>
      ) : null}

      <section className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:p-5" aria-labelledby="area-legend-heading">
        <h2 id="area-legend-heading" className="text-lg font-semibold text-text">{t('legend')}</h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {LEVELS.map((level) => (
            <li key={level} className="flex min-h-control items-center gap-3 rounded-control border border-border bg-background px-3 py-2">
              <span aria-hidden="true" className={`size-5 shrink-0 rounded-control border-2 ${LEVEL_SWATCH[level] || LEVEL_SWATCH.insufficient}`} />
              <span className="text-sm font-medium text-text">{label(level)}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-text-muted">{t('insufficientNote')}</p>
      </section>
    </main>
  )
}
