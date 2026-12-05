import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { ApiError, getReferralAnalytics } from '../lib/api.js'
import { translate } from '../i18n/index.js'

function percentage(value, language) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return '—'
  return new Intl.NumberFormat(language === 'am' ? 'am-ET' : 'en', {
    style: 'percent',
    maximumFractionDigits: 1,
  }).format(numeric)
}

function count(value, language) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric) || numeric < 0) return '—'
  return new Intl.NumberFormat(language === 'am' ? 'am-ET' : 'en', { maximumFractionDigits: 0 }).format(numeric)
}

export function ProviderDashboard() {
  const navigate = useNavigate()
  const { language, refreshMe } = useAuth()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const t = (key) => translate(language, `providerDashboard.${key}`)

  useEffect(() => {
    let active = true
    Promise.allSettled([getReferralAnalytics(), refreshMe()]).then(([analyticsResult]) => {
      if (!active) return
      if (analyticsResult.status === 'fulfilled') setData(analyticsResult.value)
      else {
        const err = analyticsResult.reason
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
        <p>{t('aggregateNote')}</p>
        {data?.sample === true ? <span className="w-fit rounded-control border border-warning px-3 py-2 text-sm font-semibold text-warning">{t('sampleData')}</span> : null}
      </header>

      {loading ? <p role="status">{t('loading')}</p> : null}
      {error ? <p role="alert" className="text-danger">{error === 'loadError' ? t('loadError') : error}</p> : null}
      {data?.suppressed === true ? (
        <section className="grid gap-2 rounded-card border border-border bg-surface p-4" role="status" aria-live="polite">
          <h2 className="text-lg font-semibold">{t('suppressedTitle')}</h2>
          <p>{t('suppressedMessage')}</p>
        </section>
      ) : null}
      {data && data.suppressed !== true ? (
        <>
          <section className="grid gap-3 sm:grid-cols-2" aria-label={t('rates')}>
            <article className="grid min-h-32 content-center gap-2 rounded-card border border-border bg-surface p-4">
              <h2 className="font-semibold">{t('completionRate')}</h2>
              <p className="text-3xl font-semibold" aria-label={`${t('completionRate')}: ${percentage(data.completionRate, language)}`}>
                {percentage(data.completionRate, language)}
              </p>
            </article>
            <article className="grid min-h-32 content-center gap-2 rounded-card border border-border bg-surface p-4">
              <h2 className="font-semibold">{t('alertDeliveryRate')}</h2>
              <p className="text-3xl font-semibold" aria-label={`${t('alertDeliveryRate')}: ${percentage(data.alertDeliveryRate, language)}`}>
                {percentage(data.alertDeliveryRate, language)}
              </p>
            </article>
          </section>

          <section className="grid gap-3" aria-labelledby="service-summary-heading">
            <h2 id="service-summary-heading" className="text-xl font-semibold">{t('serviceSummary')}</h2>
            {(data.byService || []).length === 0 ? <p>{t('none')}</p> : null}
            <ul className="grid gap-3 md:grid-cols-2">
              {(data.byService || []).map((service) => (
                <li key={service.serviceId} className="grid gap-3 rounded-card border border-border bg-surface p-4">
                  <h3 className="font-semibold">{service.name}</h3>
                  <dl className="grid grid-cols-2 gap-2">
                    <div className="rounded-control border border-border bg-background p-3">
                      <dt className="text-sm text-text-muted">{t('requested')}</dt>
                      <dd className="text-2xl font-semibold">{count(service.requested, language)}</dd>
                    </div>
                    <div className="rounded-control border border-border bg-background p-3">
                      <dt className="text-sm text-text-muted">{t('completed')}</dt>
                      <dd className="text-2xl font-semibold">{count(service.completed, language)}</dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : null}
    </main>
  )
}
