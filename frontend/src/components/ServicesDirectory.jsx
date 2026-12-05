import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { Input } from './Input.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { ApiError, clearSavedServices, getOfflineSaveEnabled, getServices } from '../lib/api.js'
import { translate } from '../i18n/index.js'

const ServiceMap = lazy(() => import('./ServiceMap.jsx').then((module) => ({ default: module.ServiceMap })))

function hasCoordinates(service) {
  return Number.isFinite(service.lat) && Number.isFinite(service.lng) && !(service.sample === true && service.lat === 0 && service.lng === 0)
}

function ServiceTypeIcon({ type }) {
  if (type === 'legal') {
    return (
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M12 3v18M5 8h14M6 8l-2 5h4l-2-5zm12 0l-2 5h4l-2-5zM8 21h8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  if (type === 'hospital') {
    return (
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="4" y="4" width="16" height="16" rx="3" />
        <path d="M12 8v8M8 12h8" strokeLinecap="round" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M8 9h8M8 13h8M8 17h5" strokeLinecap="round" />
    </svg>
  )
}

export function ServicesDirectory() {
  const navigate = useNavigate()
  const { language, user, refreshMe } = useAuth()
  const [services, setServices] = useState([])
  const [query, setQuery] = useState('')
  const [type, setType] = useState('')
  const [viewMode, setViewMode] = useState('list')
  const [selectedMapServiceId, setSelectedMapServiceId] = useState('')
  const [offlineSave, setOfflineSave] = useState(() => user?.offlineSave === true || getOfflineSaveEnabled())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [clearMessage, setClearMessage] = useState('')
  const t = (key) => translate(language, `directory.${key}`)

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const profile = await refreshMe()
        if (active) setOfflineSave(profile.offlineSave === true)
      } catch {
        // The list request can still use the opt-in cache stored for this session.
      }
      try {
        const entries = await getServices()
        if (active) {
          setServices(entries)
          setError('')
        }
      } catch (err) {
        if (active) setError(err instanceof ApiError && err.message ? err.message : 'loadError')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [refreshMe])

  const types = useMemo(() => [...new Set(services.map((service) => service.type).filter(Boolean))].sort(), [services])
  const filteredServices = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    return services.filter((service) => {
      if (type && service.type !== type) return false
      if (!needle) return true
      return [service.name, service.nameAm, service.type, service.address]
        .filter(Boolean)
        .some((value) => String(value).toLocaleLowerCase().includes(needle))
    })
  }, [services, query, type])
  const mappedServices = useMemo(() => filteredServices.filter(hasCoordinates), [filteredServices])

  const activeMapService = useMemo(
    () => mappedServices.find((item) => item.id === selectedMapServiceId) || mappedServices[0] || null,
    [mappedServices, selectedMapServiceId],
  )

  async function clearData() {
    const cleared = await clearSavedServices()
    setClearMessage(cleared ? t('savedDataCleared') : t('noSavedData'))
  }

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto grid min-h-dvh w-full max-w-md content-start gap-4 bg-background px-4 pb-28 pt-5 text-text focus:outline-none">
      <header className="grid gap-3 pt-1">
        <div className="flex items-start justify-between gap-2 pr-24">
          <div className="grid gap-0.5">
            <p className="text-xs font-medium text-text-muted">{t('supportForYou')}</p>
            <h1 className="text-2xl font-bold">{t('servicesNearYou')}</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label={t('viewMode')} className="inline-flex rounded-full border border-border bg-surface p-1">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-pressed={viewMode === 'list'}
              className={`min-h-control cursor-pointer rounded-full px-4 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                viewMode === 'list' ? 'bg-primary text-primary-contrast' : 'text-text'
              }`}
            >
              {t('listLabel')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              aria-pressed={viewMode === 'map'}
              className={`min-h-control cursor-pointer rounded-full px-4 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                viewMode === 'map' ? 'bg-primary text-primary-contrast' : 'text-text'
              }`}
            >
              {t('map')}
            </button>
          </div>
          <Button className="rounded-full border-border bg-surface text-xs text-text" onClick={() => void clearData()}>
            {t('clearSavedData')}
          </Button>
        </div>
        <p className="text-xs text-text-muted">{offlineSave ? t('offlineEnabled') : t('offlineDisabled')}</p>
        {clearMessage ? <p role="status" className="text-sm text-success">{clearMessage}</p> : null}
      </header>

      <section className="grid gap-3" aria-label={t('searchAndFilter')}>
        <Input
          id="service-search"
          type="search"
          label={t('search')}
          placeholder={t('searchPlaceholder')}
          className="rounded-full bg-surface"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('typeFilter')}>
          <button
            type="button"
            onClick={() => setType('')}
            aria-pressed={type === ''}
            className={`min-h-control cursor-pointer rounded-full border px-4 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
              type === '' ? 'border-primary bg-primary text-primary-contrast' : 'border-border bg-surface text-text'
            }`}
          >
            {t('allTypes')}
          </button>
          {types.map((serviceType) => {
            const active = type === serviceType
            return (
              <button
                key={serviceType}
                type="button"
                onClick={() => setType(serviceType)}
                aria-pressed={active}
                className={`min-h-control cursor-pointer rounded-full border px-4 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                  active ? 'border-primary bg-primary text-primary-contrast' : 'border-border bg-surface text-text'
                }`}
              >
                {serviceType}
              </button>
            )
          })}
        </div>
      </section>

      {loading ? <p role="status" className="text-sm text-text-muted">{t('loading')}</p> : null}
      {error ? <p role="alert" className="text-danger">{error === 'loadError' ? t('loadError') : error}</p> : null}
      {!loading && !error && filteredServices.length === 0 ? <p>{t('none')}</p> : null}

      {!loading && viewMode === 'map' ? (
        <section className="grid gap-3" aria-labelledby="map-heading">
          <h2 id="map-heading" className="sr-only">{t('map')}</h2>
          {mappedServices.length > 0 ? (
            <>
              <div className="relative overflow-hidden rounded-card border border-border bg-map-bg">
                <Suspense fallback={<p role="status" className="p-4">{t('mapLoading')}</p>}>
                  <ServiceMap
                    services={mappedServices}
                    sampleLabel={t('sampleData')}
                    onSelect={(id) => setSelectedMapServiceId(id)}
                  />
                </Suspense>
              </div>
              <p className="text-xs text-text-muted">© OpenStreetMap contributors</p>
              {activeMapService ? (
                <article className="grid gap-3 rounded-card border border-border bg-surface p-4 shadow-sm">
                  <div className="grid gap-1">
                    <h3 className="text-base font-bold text-text">{activeMapService.name}</h3>
                    {activeMapService.nameAm ? <p className="text-sm text-text-muted">{activeMapService.nameAm}</p> : null}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {activeMapService.sample === true ? (
                        <span className="rounded-full bg-surface-warm px-2.5 py-0.5 text-xs font-medium text-warning">{t('sampleData')}</span>
                      ) : null}
                      {activeMapService.verified === true ? (
                        <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-medium text-success">{t('verifiedBadge')}</span>
                      ) : null}
                      {activeMapService.hours ? (
                        <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-medium text-success">{activeMapService.hours}</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      className="rounded-full border-primary bg-surface text-primary"
                      onClick={() => navigate(`/services/${encodeURIComponent(activeMapService.id)}`)}
                    >
                      {t('details')}
                    </Button>
                    <Button
                      className="rounded-full"
                      onClick={() => navigate(`/services/${encodeURIComponent(activeMapService.id)}/referral`)}
                    >
                      {t('requestSupport')}
                    </Button>
                  </div>
                </article>
              ) : null}
            </>
          ) : (
            <p>{t('noMappedLocations')}</p>
          )}
        </section>
      ) : null}

      {!loading && viewMode === 'list' ? (
        <ul className="grid gap-4">
          {filteredServices.map((service) => (
            <li key={service.id} className="overflow-hidden rounded-card border border-border bg-surface">
              <div className="flex items-center justify-between gap-2 bg-surface-tint px-4 py-3 text-primary">
                <span className="inline-flex size-9 items-center justify-center rounded-control bg-surface text-primary">
                  <ServiceTypeIcon type={service.type} />
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {service.hours ? (
                    <span className="rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success">
                      {service.hours}
                    </span>
                  ) : null}
                  {service.verified === true ? (
                    <span className="rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success">
                      {t('verifiedBadge')}
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="grid gap-2.5 p-4">
                <button
                  type="button"
                  onClick={() => navigate(`/services/${encodeURIComponent(service.id)}`)}
                  className="grid cursor-pointer gap-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <span className="text-base font-bold text-text underline-offset-2 hover:underline">{service.name}</span>
                  {service.nameAm ? <span className="text-sm text-text-muted">{service.nameAm}</span> : null}
                  {service.address ? <span className="text-sm text-text-muted">{service.address}</span> : null}
                </button>
                <div className="flex flex-wrap gap-1.5">
                  {service.type ? (
                    <span className="rounded-full bg-surface-warm px-2.5 py-0.5 text-xs font-medium text-text-muted">{service.type}</span>
                  ) : null}
                  {service.sample === true ? (
                    <span className="rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning">{t('sampleData')}</span>
                  ) : null}
                </div>
                <Button
                  className="w-full rounded-full"
                  onClick={() => navigate(`/services/${encodeURIComponent(service.id)}/referral`)}
                >
                  {t('requestSupport')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  )
}
