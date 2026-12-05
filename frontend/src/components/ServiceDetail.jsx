import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from './Button.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { ApiError, getService } from '../lib/api.js'
import { translate } from '../i18n/index.js'

function directionsUrl(service) {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${service.lat},${service.lng}`)}`
}

function hasDirections(service) {
  return Number.isFinite(service.lat) && Number.isFinite(service.lng) && !(service.sample === true && service.lat === 0 && service.lng === 0)
}

export function ServiceDetail() {
  const { serviceId } = useParams()
  const navigate = useNavigate()
  const { language, refreshMe } = useAuth()
  const [service, setService] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const t = (key) => translate(language, `services.${key}`)

  useEffect(() => {
    let active = true
    Promise.allSettled([getService(serviceId), refreshMe()]).then(([serviceResult]) => {
      if (!active) return
      if (serviceResult.status === 'fulfilled') setService(serviceResult.value)
      else {
        const err = serviceResult.reason
        setError(err instanceof ApiError && err.message ? err.message : 'loadError')
      }
      setLoading(false)
    })
    return () => { active = false }
  }, [refreshMe, serviceId])

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-2xl content-start gap-4 bg-background px-4 py-6 text-text sm:py-8">
      <div className="pr-28">
        <Button className="w-fit border-border bg-surface text-text" onClick={() => navigate('/services')}>{t('back')}</Button>
      </div>
      {loading ? <p role="status" className="text-sm text-text-muted">{t('loading')}</p> : null}
      {error || (!loading && !service) ? <p role="alert" className="text-danger">{error && error !== 'loadError' ? error : t('loadError')}</p> : null}
      {service ? (
        <>
          <header className="grid gap-2 rounded-card border border-border bg-surface-lavender p-4 sm:p-5">
            <h1 className="text-2xl font-semibold text-text">{service.name}</h1>
            {service.nameAm ? <p className="text-text-muted">{service.nameAm}</p> : null}
            {service.sample === true ? (
              <span className="w-fit rounded-control border border-border bg-surface px-3 py-1 text-sm font-medium text-text">
                {t('sampleData')}
              </span>
            ) : null}
          </header>
          <dl className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:p-5">
            {service.type ? (
              <div className="grid gap-1 border-b border-border/30 pb-2 last:border-b-0 last:pb-0 sm:flex sm:items-baseline sm:justify-between sm:gap-4">
                <dt className="text-sm font-medium text-text-muted">{t('type')}</dt>
                <dd className="font-medium text-text">{service.type}</dd>
              </div>
            ) : null}
            {service.address ? (
              <div className="grid gap-1 border-b border-border/30 pb-2 last:border-b-0 last:pb-0 sm:flex sm:items-baseline sm:justify-between sm:gap-4">
                <dt className="text-sm font-medium text-text-muted">{t('address')}</dt>
                <dd className="font-medium text-text">{service.address}</dd>
              </div>
            ) : null}
            {service.hours ? (
              <div className="grid gap-1 border-b border-border/30 pb-2 last:border-b-0 last:pb-0 sm:flex sm:items-baseline sm:justify-between sm:gap-4">
                <dt className="text-sm font-medium text-text-muted">{t('hours')}</dt>
                <dd className="font-medium text-text">{service.hours}</dd>
              </div>
            ) : null}
            {service.phone && service.verified === true ? (
              <div className="grid gap-1 border-b border-border/30 pb-2 last:border-b-0 last:pb-0 sm:flex sm:items-center sm:justify-between sm:gap-4">
                <dt className="text-sm font-medium text-text-muted">{t('phone')}</dt>
                <dd>
                  <a
                    className="inline-flex min-h-control items-center font-medium text-text underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    href={`tel:${service.phone}`}
                  >
                    {service.phone}
                  </a>
                </dd>
              </div>
            ) : null}
          </dl>
          <div className="grid gap-3">
            <Button className="w-full" onClick={() => navigate(`/services/${encodeURIComponent(service.id)}/referral`)}>{t('requestReferral')}</Button>
            {hasDirections(service) ? (
              <a
                href={directionsUrl(service)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-control w-full items-center justify-center rounded-control border border-primary bg-surface px-control-x py-control-y text-center font-medium text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                {t('directions')}
              </a>
            ) : null}
            <Link
              to="/consents"
              className="inline-flex min-h-control w-fit items-center font-medium text-text underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {t('myConsents')}
            </Link>
          </div>
        </>
      ) : null}
    </main>
  )
}
