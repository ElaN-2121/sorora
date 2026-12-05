import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { ApiError, getAreas } from '../lib/api.js'
import { translate } from '../i18n/index.js'

const AreaInsightMap = lazy(() => import('./AreaInsightMap.jsx').then((module) => ({ default: module.AreaInsightMap })))
const LEVELS = ['insufficient', 'low', 'medium', 'high']

const LEVEL_MARKER = {
  insufficient: 'border-text-muted bg-text-muted/30',
  low: 'border-primary bg-primary/30',
  medium: 'border-warning bg-warning/30',
  high: 'border-danger bg-danger/30',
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
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const t = useCallback((key) => translate(language, `areaInsights.${key}`), [language])
  const label = useCallback((key) => t(`levels.${key}`), [t])
  const mappedAreas = useMemo(() => areas.filter(hasCenter), [areas])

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
    <main className="mx-auto grid min-h-dvh w-full max-w-5xl content-start gap-5 bg-background px-4 py-8 text-text">
      <Button className="w-fit bg-background text-text" onClick={() => navigate('/app')}>{t('back')}</Button>
      <header className="grid gap-2 pr-28">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p>{t('privacyNote')}</p>
        {areas.some((area) => area.sample === true) ? <span className="w-fit rounded-control border border-warning px-3 py-2 text-sm font-semibold text-warning">{t('sampleData')}</span> : null}
      </header>

      <section className="grid gap-3" aria-labelledby="area-map-heading">
        <h2 id="area-map-heading" className="text-xl font-semibold">{t('map')}</h2>
        {loading ? <p role="status">{t('loading')}</p> : null}
        {error ? <p role="alert" className="text-danger">{error === 'loadError' ? t('loadError') : error}</p> : null}
        {!loading && !error && areas.length === 0 ? <p>{t('none')}</p> : null}
        {!loading && mappedAreas.length > 0 ? (
          <Suspense fallback={<p role="status">{t('mapLoading')}</p>}>
            <AreaInsightMap areas={mappedAreas} label={label} />
          </Suspense>
        ) : null}
        {!loading && areas.length > 0 && mappedAreas.length === 0 ? <p>{t('noMapCenters')}</p> : null}
        <p className="text-sm text-text-muted">© OpenStreetMap contributors</p>
      </section>

      <section className="grid gap-3" aria-labelledby="area-legend-heading">
        <h2 id="area-legend-heading" className="text-xl font-semibold">{t('legend')}</h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {LEVELS.map((level) => (
            <li key={level} className="flex min-h-control items-start gap-3 rounded-card border border-border bg-surface p-3">
              <span aria-hidden="true" className={`mt-1 size-5 shrink-0 rounded-full border-2 ${LEVEL_MARKER[level] || LEVEL_MARKER.insufficient}`} />
              <span className="grid gap-1">
                <span className="font-semibold">{label(level)}</span>
                {level === 'insufficient' ? <span>{t('insufficientNote')}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-3" aria-labelledby="zone-list-heading">
        <h2 id="zone-list-heading" className="text-xl font-semibold">{t('zones')}</h2>
        <ul className="grid gap-3 md:grid-cols-2">
          {areas.map((area) => (
            <li key={area.zoneId} className="grid min-h-24 gap-1 rounded-card border border-border bg-surface p-4">
              <span className="font-semibold">{area.name}</span>
              <span>{t('level')}: {label(area.level)}</span>
              {area.level === 'insufficient' ? <span>{t('insufficientNote')}</span> : null}
              {area.sample === true ? <span className="w-fit rounded-control border border-warning px-2 py-1 text-sm font-medium text-warning">{t('sampleData')}</span> : null}
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
