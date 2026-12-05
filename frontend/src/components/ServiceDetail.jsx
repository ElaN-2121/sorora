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
    <main className="mx-auto grid min-h-dvh w-full max-w-2xl content-start gap-4 bg-background px-4 py-8 text-text">
      <Button className="w-fit bg-background text-text" onClick={() => navigate('/services')}>{t('back')}</Button>
      {loading ? <p role="status">{t('loading')}</p> : null}
      {error || (!loading && !service) ? <p role="alert" className="text-danger">{error && error !== 'loadError' ? error : t('loadError')}</p> : null}
      {service ? (
        <>
          <header className="grid gap-2 rounded-card border border-border bg-surface p-4">
            <h1 className="text-2xl font-semibold">{service.name}</h1>
            {service.nameAm ? <p>{service.nameAm}</p> : null}
            {service.sample === true ? <span className="w-fit rounded-control border border-warning px-2 py-1 text-sm font-medium text-warning">{t('sampleData')}</span> : null}
          </header>
          <dl className="grid gap-3 rounded-card border border-border p-4">
            {service.type ? <><dt className="font-medium">{t('type')}</dt><dd>{service.type}</dd></> : null}
            {service.address ? <><dt className="font-medium">{t('address')}</dt><dd>{service.address}</dd></> : null}
            {service.hours ? <><dt className="font-medium">{t('hours')}</dt><dd>{service.hours}</dd></> : null}
            {service.phone && service.verified === true ? <><dt className="font-medium">{t('phone')}</dt><dd><a className="inline-flex min-h-control items-center underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus" href={`tel:${service.phone}`}>{service.phone}</a></dd></> : null}
          </dl>
          {hasDirections(service) ? (
            <a
              href={directionsUrl(service)}
              target="_blank"
              rel="noreferrer"
              className="min-h-control content-center rounded-control border border-primary bg-primary px-control-x py-control-y text-center font-medium text-primary-contrast focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              {t('directions')}
            </a>
          ) : null}
          <Button onClick={() => navigate(`/services/${encodeURIComponent(service.id)}/referral`)}>{t('requestReferral')}</Button>
          <Link to="/consents" className="min-h-control content-center underline">{t('myConsents')}</Link>
        </>
      ) : null}
    </main>
  )
}
