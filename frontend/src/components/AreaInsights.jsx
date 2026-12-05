import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import areaSeed from '../config/area_insight_seed.json'
import { ApiError, getAreas } from '../lib/api.js'
import { translate } from '../i18n/index.js'

const AreaInsightMap = lazy(() => import('./AreaInsightMap.jsx').then((module) => ({ default: module.AreaInsightMap })))

const LEVELS = ['insufficient', 'low', 'medium', 'high']

function bandToLevel(band) {
  if (band === 'few') return 'low'
  if (band === 'some') return 'medium'
  if (band === 'many') return 'high'
  return 'insufficient'
}

function bandShortLabel(level, t) {
  if (level === 'low') return t('bands.few')
  if (level === 'medium') return t('bands.some')
  if (level === 'high') return t('bands.many')
  return t('bands.insufficient')
}

function hasCenter(area) {
  return Number.isFinite(area.center?.lat) && Number.isFinite(area.center?.lng) &&
    area.center.lat >= -90 && area.center.lat <= 90 && area.center.lng >= -180 && area.center.lng <= 180 &&
    !(area.sample === true && area.center.lat === 0 && area.center.lng === 0)
}

function bubbleToneClass(level) {
  if (level === 'high') return 'bg-primary text-primary-contrast border-primary'
  if (level === 'medium') return 'bg-primary/35 text-text border-primary'
  if (level === 'low') return 'bg-surface-tint text-text border-border'
  return 'pattern-stripes text-text border-border'
}

export function AreaInsights() {
  const navigate = useNavigate()
  const { language, refreshMe } = useAuth()
  const [apiAreas, setApiAreas] = useState([])
  const [stage, setStage] = useState('permission')
  const [mapMode, setMapMode] = useState('zones')
  const [selectedZoneId, setSelectedZoneId] = useState('')
  const [detectedOnPhone, setDetectedOnPhone] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const t = useCallback((key) => translate(language, `areaInsights.${key}`), [language])
  const label = useCallback((key) => t(`levels.${key}`), [t])

  useEffect(() => {
    let active = true
    Promise.allSettled([getAreas(), refreshMe()]).then(([areaResult]) => {
      if (!active) return
      if (areaResult.status === 'fulfilled') setApiAreas(areaResult.value || [])
      else {
        const err = areaResult.reason
        setError(err instanceof ApiError && err.message ? err.message : 'loadError')
      }
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [refreshMe])

  const seedZones = useMemo(() => {
    return (areaSeed.zones || []).map((z) => ({
      zoneId: z.id,
      name: z.name,
      reportCount: z.reports,
      level: bandToLevel(z.band),
      types: z.types || {},
      sample: true,
    }))
  }, [])

  const displayZones = useMemo(() => {
    if (seedZones.length > 0) return seedZones
    return apiAreas.map((a) => ({ ...a, types: {} }))
  }, [apiAreas, seedZones])

  const activeZone = useMemo(() => {
    return displayZones.find((z) => z.zoneId === selectedZoneId) || displayZones[0] || null
  }, [displayZones, selectedZoneId])

  const mappedApiAreas = useMemo(() => apiAreas.filter(hasCenter), [apiAreas])

  function detectAreaLocally() {
    // Runs on-device using coarse sample zones without sending GPS coordinates to the server.
    const bole = displayZones.find((z) => z.zoneId === 'bole') || displayZones[0]
    if (bole) setSelectedZoneId(bole.zoneId)
    setDetectedOnPhone(true)
    setStage('detected')
  }

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto grid min-h-dvh w-full max-w-md content-start gap-4 bg-background px-4 pb-28 pt-6 text-text focus:outline-none">
      {stage === 'permission' ? (
        <section className="grid gap-4" aria-labelledby="area-perm-heading">
          <header className="grid gap-1.5 pr-24">
            <h1 id="area-perm-heading" className="text-2xl font-bold">{t('checkThisArea')}</h1>
            <p className="text-sm text-text-muted">{t('permissionIntro')}</p>
          </header>

          <div className="grid gap-2.5 rounded-card border border-border bg-surface p-4">
            <h2 className="text-sm font-bold text-text">{t('howItWorks')}</h2>
            <ul className="grid gap-2 text-sm">
              {['findsOnce', 'neverTracks', 'onlyNameLeaves'].map((key) => (
                <li key={key} className="flex items-start gap-2.5">
                  <span aria-hidden="true" className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-success-soft text-xs font-bold text-success">✓</span>
                  <span>{t(`howPoints.${key}`)}</span>
                </li>
              ))}
            </ul>
          </div>

          <Button className="w-full rounded-full" onClick={detectAreaLocally}>
            {t('useLocationOnce')}
          </Button>
          <Button
            className="w-full rounded-full border-primary bg-surface text-primary"
            onClick={() => {
              setDetectedOnPhone(false)
              setStage('map')
            }}
          >
            {t('notNow')}
          </Button>

          <p className="text-xs text-text-muted">{t('orChooseByName')}</p>
          <Button
            className="w-fit rounded-full border-border bg-surface text-sm text-text"
            onClick={() => {
              setDetectedOnPhone(false)
              setStage('map')
            }}
          >
            {t('chooseAnArea')}
          </Button>
        </section>
      ) : null}

      {stage === 'detected' && activeZone ? (
        <section className="grid gap-4" aria-labelledby="area-detected-heading">
          <header className="grid gap-1.5 pr-24">
            <h1 id="area-detected-heading" className="text-2xl font-bold">{t('foundYourArea')}</h1>
            <p className="text-sm text-text-muted">{t('foundSubtitle')}</p>
          </header>

          <div className="grid justify-items-center gap-1.5 rounded-card border border-border bg-surface p-5 text-center">
            <p className="text-xs text-text-muted">{t('detectedOnPhone')}</p>
            <p className="text-2xl font-bold text-text">{activeZone.name}</p>
            <p className="text-xs text-text-muted">{t('subCityLabel')}</p>
            <span className="mt-1 rounded-control border border-border bg-surface-warm px-2.5 py-0.5 text-xs font-medium text-text-muted">
              {t('simulatedDetection')}
            </span>
          </div>

          <p className="text-xs text-text-muted">{t('accuracyNote')}</p>

          <Button className="w-full rounded-full" onClick={() => setStage('detail')}>
            {t('yesShowArea')}
          </Button>
          <Button
            className="w-full rounded-full border-primary bg-surface text-primary"
            onClick={() => setStage('map')}
          >
            {t('notRightChange')}
          </Button>
        </section>
      ) : null}

      {stage === 'map' ? (
        <section className="grid gap-4" aria-labelledby="area-map-heading">
          <header className="flex flex-wrap items-center justify-between gap-2 pr-24">
            <div className="grid gap-1">
              <h1 id="area-map-heading" className="rounded-card border border-border bg-surface px-3 py-1.5 text-base font-bold">
                {t('areaInsightTitle')}
              </h1>
              <span className="w-fit rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning">
                {t('sampleData')}
              </span>
            </div>
            {mappedApiAreas.length > 0 ? (
              <Button
                className="rounded-full border-border bg-surface text-xs text-text"
                onClick={() => setMapMode((current) => (current === 'zones' ? 'leaflet' : 'zones'))}
              >
                {mapMode === 'zones' ? t('geographicMap') : t('zoneBubbles')}
              </Button>
            ) : null}
          </header>

          {loading ? <p role="status">{t('loading')}</p> : null}
          {error && displayZones.length === 0 ? <p role="alert" className="text-danger">{t('loadError')}</p> : null}

          {mapMode === 'zones' ? (
            <div className="grid grid-cols-2 gap-3 rounded-card border border-border bg-map-bg p-4">
              {displayZones.map((zone) => {
                const selected = activeZone?.zoneId === zone.zoneId
                return (
                  <button
                    key={zone.zoneId}
                    type="button"
                    onClick={() => setSelectedZoneId(zone.zoneId)}
                    aria-pressed={selected}
                    className={`grid min-h-24 cursor-pointer content-center justify-items-center gap-0.5 rounded-3xl border-2 p-3 text-center transition-transform focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${bubbleToneClass(zone.level)} ${selected ? 'ring-2 ring-focus ring-offset-2' : ''}`}
                  >
                    <span className="text-sm font-bold">{zone.name}</span>
                    <span className="text-xs opacity-90">{bandShortLabel(zone.level, t)}</span>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="grid gap-2">
              <Suspense fallback={<p role="status">{t('mapLoading')}</p>}>
                <AreaInsightMap areas={mappedApiAreas} label={label} />
              </Suspense>
              <p className="text-xs text-text-muted">© OpenStreetMap contributors</p>
            </div>
          )}

          {activeZone ? (
            <article className="grid gap-3 rounded-card border border-border bg-surface p-4">
              <div className="grid gap-0.5">
                <h2 className="text-base font-bold text-text">
                  {activeZone.name} · {label(activeZone.level)}
                </h2>
                <p className="text-xs text-text-muted">
                  {activeZone.reportCount} {t('reportsWord')} · {t('lastWindow').replace('{days}', String(areaSeed.windowDays || 90))} · {t('notVerified')}
                </p>
              </div>
              <ul className="flex flex-wrap gap-2 text-xs" aria-label={t('legend')}>
                {LEVELS.map((level) => (
                  <li key={level} className="flex items-center gap-1.5">
                    <span aria-hidden="true" className={`size-4 rounded-sm border ${bubbleToneClass(level)}`} />
                    <span>{bandShortLabel(level, t)}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-text-muted">{t('insufficientNote')}</p>
              <Button className="w-full rounded-full" onClick={() => setStage('detail')}>
                {t('viewZoneDetails')}
              </Button>
            </article>
          ) : null}
        </section>
      ) : null}

      {stage === 'detail' && activeZone ? (
        <section className="grid gap-4" aria-labelledby="area-detail-heading">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-24">
            <span className="text-xs text-text-muted">
              {detectedOnPhone ? t('detectedOnPhone') : t('selectedZoneLabel')}
            </span>
            <Button
              className="rounded-full border-border bg-surface px-3 text-xs text-text"
              onClick={() => setStage('map')}
            >
              {t('notRightChange')}
            </Button>
          </div>

          <header className="grid gap-2">
            <h1 id="area-detail-heading" className="text-2xl font-bold">{activeZone.name}</h1>
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-warning-soft px-3 py-1 text-xs font-semibold text-warning">{t('sampleData')}</span>
              <span className="rounded-full bg-success-soft px-3 py-1 text-xs font-semibold text-success">
                {t('lastWindow').replace('{days}', String(areaSeed.windowDays || 90))}
              </span>
            </div>
          </header>

          {activeZone.level === 'insufficient' ? (
            <>
              <div className="grid gap-1.5 rounded-card border border-border bg-surface p-4">
                <h2 className="text-base font-bold text-text">{t('levels.insufficient')}</h2>
                <p className="text-sm text-text-muted">{t('hiddenReason')}</p>
              </div>
              <p className="text-xs text-text-muted">{t('disclaimer')}</p>
              <Button className="w-full rounded-full" onClick={() => navigate('/report')}>
                {t('reportAnonymously')}
              </Button>
              <Button className="w-full rounded-full border-primary bg-surface text-primary" onClick={() => setStage('map')}>
                {t('pickAnotherArea')}
              </Button>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 rounded-card border border-border bg-surface p-4">
                <div className="grid gap-0.5">
                  <h2 className="text-base font-bold text-text">{label(activeZone.level)}</h2>
                  <p className="text-xs text-text-muted">
                    {t('basedOnReports').replace('{count}', String(activeZone.reportCount))}
                  </p>
                </div>
                <div className="flex gap-1" aria-hidden="true">
                  {[1, 2, 3].map((bar) => {
                    const filled =
                      (activeZone.level === 'low' && bar === 1) ||
                      (activeZone.level === 'medium' && bar <= 2) ||
                      activeZone.level === 'high'
                    return (
                      <span
                        key={bar}
                        className={`h-6 w-2.5 rounded-sm ${filled ? 'bg-primary' : 'bg-surface-tint'}`}
                      />
                    )
                  })}
                </div>
              </div>

              {Object.keys(activeZone.types || {}).length > 0 ? (
                <div className="grid gap-3 rounded-card border border-border bg-surface p-4">
                  <h2 className="text-sm font-bold text-text">{t('whatMentioned')}</h2>
                  <ul className="grid gap-2.5">
                    {Object.entries(activeZone.types).map(([key, count]) => {
                      const pct = Math.min(100, Math.round((Number(count) / Math.max(1, activeZone.reportCount)) * 100))
                      return (
                        <li key={key} className="grid gap-1 text-xs">
                          <div className="flex justify-between font-medium">
                            <span>{t(`mentionTypes.${key}`)}</span>
                            <span className="font-bold">{count}</span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-tint">
                            <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ) : null}

              <p className="text-xs text-text-muted">{t('disclaimer')}</p>
              <Button className="w-full rounded-full" onClick={() => navigate('/services')}>
                {t('seeServicesNearby')}
              </Button>
              <Button className="w-full rounded-full border-primary bg-surface text-primary" onClick={() => navigate('/report')}>
                {t('reportAnonymously')}
              </Button>
            </>
          )}
        </section>
      ) : null}
    </main>
  )
}
