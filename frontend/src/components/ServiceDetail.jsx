import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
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
    <main id="main-content" tabIndex={-1} className="mx-auto grid min-h-dvh w-full max-w-md content-start gap-4 bg-background pb-28 text-text focus:outline-none">
      <div className="rounded-b-card bg-surface-tint px-4 pb-6 pt-5">
        <Button
          className="rounded-full border-border bg-surface px-4 text-sm text-text"
          onClick={() => navigate('/services')}
        >
          ← {t('back')}
        </Button>
      </div>

      <div className="grid gap-4 px-4">
        {loading ? <p role="status">{t('loading')}</p> : null}
        {error || (!loading && !service) ? (
          <p role="alert" className="text-danger">{error && error !== 'loadError' ? error : t('loadError')}</p>
        ) : null}

        {service ? (
          <>
            <header className="grid gap-1.5">
              <h1 className="text-2xl font-bold text-text">{service.name}</h1>
              {service.nameAm ? <p className="text-sm text-text-muted">{service.nameAm}</p> : null}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {service.sample === true ? (
                  <span className="rounded-full bg-warning-soft px-3 py-1 text-xs font-semibold text-warning">
                    {t('sampleData')}
                  </span>
                ) : null}
                {service.verified === true ? (
                  <span className="rounded-full bg-success-soft px-3 py-1 text-xs font-semibold text-success">
                    {translate(language, 'directory.verifiedBadge')}
                  </span>
                ) : null}
              </div>
            </header>

            <dl className="grid gap-3 rounded-card border border-border bg-surface p-4 text-sm">
              {service.type ? (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-text-muted">{t('type')}</dt>
                  <dd className="font-semibold text-text">{service.type}</dd>
                </div>
              ) : null}
              {service.address ? (
                <div className="flex items-start justify-between gap-3 border-t border-border pt-3">
                  <dt className="text-text-muted">{t('address')}</dt>
                  <dd className="text-right font-semibold text-text">{service.address}</dd>
                </div>
              ) : null}
              {service.hours ? (
                <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
                  <dt className="text-text-muted">{t('hours')}</dt>
                  <dd className="font-semibold text-text">{service.hours}</dd>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
                <dt className="text-text-muted">{t('phone')}</dt>
                <dd>
                  {service.phone && service.verified === true ? (
                    <a
                      className="inline-flex min-h-control items-center font-semibold underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                      href={`tel:${service.phone}`}
                    >
                      {service.phone}
                    </a>
                  ) : (
                    <span className="rounded-control border border-border bg-surface-warm px-2.5 py-1 text-xs font-medium text-text-muted">
                      {t('pendingVerification')}
                    </span>
                  )}
                </dd>
              </div>
            </dl>

            <div className="grid grid-cols-2 gap-3 pt-1">
              {hasDirections(service) ? (
                <a
                  href={directionsUrl(service)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-control items-center justify-center rounded-full border border-primary bg-surface px-control-x py-control-y text-center text-sm font-semibold text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  {t('directions')}
                </a>
              ) : null}
              <Button
                className={`rounded-full text-sm ${hasDirections(service) ? '' : 'col-span-2'}`}
                onClick={() => navigate(`/services/${encodeURIComponent(service.id)}/referral`)}
              >
                {t('requestReferral')}
              </Button>
            </div>
            {hasDirections(service) ? <p className="text-xs text-text-muted">{t('externalMapsNote')}</p> : null}
          </>
        ) : null}
      </div>
    </main>
  )
}
