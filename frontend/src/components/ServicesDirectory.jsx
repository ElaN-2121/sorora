import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { Input } from './Input.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { ApiError, clearSavedServices, getOfflineSaveEnabled, getServices } from '../lib/api.js'
import { translate } from '../i18n/index.js'

const ServiceMap = lazy(() => import('./ServiceMap.jsx').then((module) => ({ default: module.ServiceMap })))

function hasCoordinates(service) {
  return Number.isFinite(service.lat) && Number.isFinite(service.lng) && !(service.sample === true && service.lat === 0 && service.lng === 0)
}

export function ServicesDirectory() {
  const navigate = useNavigate()
  const { language, user, refreshMe } = useAuth()
  const [services, setServices] = useState([])
  const [query, setQuery] = useState('')
  const [type, setType] = useState('')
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

  async function clearData() {
    const cleared = await clearSavedServices()
    setClearMessage(cleared ? t('savedDataCleared') : t('noSavedData'))
  }

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-5xl content-start gap-5 bg-background px-4 py-8 text-text">
      <header className="grid gap-3">
        <Button className="w-fit bg-background text-text" onClick={() => navigate('/app')}>{t('back')}</Button>
        <h1 className="text-2xl font-semibold">{t('services')}</h1>
        <p>{offlineSave ? t('offlineEnabled') : t('offlineDisabled')}</p>
        <Button className="w-fit bg-background text-text" onClick={() => void clearData()}>{t('clearSavedData')}</Button>
        {clearMessage ? <p role="status">{clearMessage}</p> : null}
      </header>

      <section className="grid gap-4 sm:grid-cols-2" aria-label={t('searchAndFilter')}>
        <Input
          id="service-search"
          type="search"
          label={t('search')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <label className="grid gap-2 font-medium" htmlFor="service-type">{t('typeFilter')}
          <select
            id="service-type"
            value={type}
            onChange={(event) => setType(event.target.value)}
            className="min-h-control w-full max-w-full rounded-control border border-border bg-surface px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <option value="">{t('allTypes')}</option>
            {types.map((serviceType) => <option key={serviceType} value={serviceType}>{serviceType}</option>)}
          </select>
        </label>
      </section>

      {loading ? <p role="status">{t('loading')}</p> : null}
      {error ? <p role="alert" className="text-danger">{error === 'loadError' ? t('loadError') : error}</p> : null}
      {!loading && !error && filteredServices.length === 0 ? <p>{t('none')}</p> : null}

      {!loading && mappedServices.length > 0 ? (
        <section className="grid gap-2" aria-labelledby="map-heading">
          <h2 id="map-heading" className="text-xl font-semibold">{t('map')}</h2>
          <Suspense fallback={<p role="status">{t('mapLoading')}</p>}>
            <ServiceMap
              services={mappedServices}
              sampleLabel={t('sampleData')}
              onSelect={(id) => navigate(`/services/${encodeURIComponent(id)}`)}
            />
          </Suspense>
          <p className="text-sm text-text-muted">© OpenStreetMap contributors</p>
        </section>
      ) : null}
      {!loading && filteredServices.length > 0 && mappedServices.length === 0 ? <p>{t('noMappedLocations')}</p> : null}

      <ul className="grid gap-3 md:grid-cols-2">
        {filteredServices.map((service) => (
          <li key={service.id}>
            <Link to={`/services/${encodeURIComponent(service.id)}`} className="grid min-h-32 gap-1 rounded-card border border-border bg-surface p-4 text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
              <span className="font-semibold">{service.name}</span>
              {service.nameAm ? <span>{service.nameAm}</span> : null}
              {service.type ? <span>{service.type}</span> : null}
              {service.address ? <span>{service.address}</span> : null}
              {service.hours ? <span>{service.hours}</span> : null}
              {service.sample === true ? <span className="w-fit rounded-control border border-warning px-2 py-1 text-sm font-medium text-warning">{t('sampleData')}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
