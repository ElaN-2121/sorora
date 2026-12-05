import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { ApiError, getConsents, getReferrals, getService, withdrawReferral } from '../lib/api.js'
import { translate } from '../i18n/index.js'

export function MyConsents() {
  const navigate = useNavigate()
  const { language, refreshMe } = useAuth()
  const [referrals, setReferrals] = useState([])
  const [consents, setConsents] = useState([])
  const [serviceNames, setServiceNames] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [withdrawing, setWithdrawing] = useState('')
  const [message, setMessage] = useState('')
  const [messageIsError, setMessageIsError] = useState(false)
  const t = (key) => translate(language, `consents.${key}`)

  useEffect(() => {
    let active = true
    async function load() {
      const [referralResult, consentResult] = await Promise.allSettled([
        getReferrals(),
        getConsents(),
        refreshMe(),
      ])
      if (!active) return
      if (referralResult.status === 'fulfilled') setReferrals(referralResult.value)
      else {
        const err = referralResult.reason
        setError(err instanceof ApiError && err.message ? err.message : 'loadError')
      }
      if (consentResult.status === 'fulfilled') setConsents(consentResult.value)
      else {
        const err = consentResult.reason
        setError((current) => current || (err instanceof ApiError && err.message ? err.message : 'loadError'))
      }

      if (referralResult.status === 'fulfilled') {
        const ids = [...new Set(referralResult.value.map((referral) => referral.serviceId))]
        const serviceResults = await Promise.allSettled(ids.map((id) => getService(id)))
        if (!active) return
        const names = {}
        for (const result of serviceResults) {
          if (result.status === 'fulfilled') names[result.value.id] = result.value.name
        }
        setServiceNames(names)
      }
    }
    load()
      .catch(() => { if (active) setError('loadError') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [refreshMe])

  async function withdraw(id) {
    setWithdrawing(id)
    setMessage('')
    setMessageIsError(false)
    try {
      const result = await withdrawReferral(id)
      setReferrals((current) => current.map((item) => (item.id === id ? { ...item, status: result.status } : item)))
      try {
        setConsents(await getConsents())
      } catch (err) {
        setError(err instanceof ApiError && err.message ? err.message : 'loadError')
      }
      setMessage(t('withdrawn'))
    } catch (err) {
      setMessageIsError(true)
      setMessage(err instanceof ApiError && err.message ? err.message : t('withdrawError'))
    } finally {
      setWithdrawing('')
    }
  }

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto grid min-h-dvh w-full max-w-md content-start gap-4 bg-background px-4 pb-28 pt-6 text-text focus:outline-none">
      <header className="grid gap-1 pr-24">
        <Button className="mb-1 w-fit rounded-full border-border bg-surface text-sm text-text" onClick={() => navigate('/me')}>
          ← {t('back')}
        </Button>
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-sm text-text-muted">{t('subtitle')}</p>
      </header>

      {loading ? <p role="status">{t('loading')}</p> : null}
      {error ? <p role="alert" className="text-danger">{error === 'loadError' ? t('loadError') : error}</p> : null}
      {!loading && !error && referrals.length === 0 && consents.length === 0 ? <p className="text-sm text-text-muted">{t('none')}</p> : null}

      {referrals.length > 0 ? (
        <section className="grid gap-3" aria-labelledby="referrals-heading">
          <h2 id="referrals-heading" className="sr-only">{t('referrals')}</h2>
          {referrals.map((referral) => {
            const recipient = serviceNames[referral.serviceId]
            const referralCreatedMs = referral.createdAt ? new Date(referral.createdAt).getTime() : null
            const matchingConsents = consents
              .filter((item) => (item.purpose === 'referral_share' || item.purpose === 'referral') && item.recipient === recipient)
              .sort((a, b) => {
                if (referralCreatedMs == null) return 0
                return Math.abs(new Date(a.grantedAt).getTime() - referralCreatedMs) -
                  Math.abs(new Date(b.grantedAt).getTime() - referralCreatedMs)
              })
            const consent = referral.status === 'withdrawn'
              ? matchingConsents.find((item) => Boolean(item.revokedAt)) || matchingConsents[0]
              : matchingConsents.find((item) => !item.revokedAt) || matchingConsents[0]
            const isWithdrawn = referral.status === 'withdrawn' || Boolean(consent?.revokedAt)

            if (isWithdrawn) {
              return (
                <article key={referral.id} className="flex items-start gap-3 rounded-card border border-border bg-surface p-4">
                  <span aria-hidden="true" className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-success-soft text-xs font-bold text-success">✓</span>
                  <div className="grid gap-0.5">
                    <h3 className="text-sm font-bold text-text">{t('sharingStopped')}</h3>
                    <p className="text-xs text-text-muted">
                      {recipient || t('service')} · {t('withdrawn')}
                    </p>
                  </div>
                </article>
              )
            }

            const shareText = (referral.consent?.shareFields || []).length > 0
              ? referral.consent.shareFields.join(', ')
              : t('anonymousLabel')

            return (
              <article key={referral.id} className="grid gap-2.5 rounded-card border border-border bg-surface p-4">
                <h3 className="text-base font-bold text-text">{recipient || t('service')}</h3>
                <div className="grid gap-0.5 text-xs text-text-muted">
                  <p>{t('sharingLabel')}: {shareText}</p>
                  <p>{t('contactLabel')}: {referral.contactChannel}</p>
                  {referral.caseCode ? (
                    <p>{translate(language, 'report.caseCode')}: <span className="font-semibold text-text">{referral.caseCode}</span></p>
                  ) : null}
                  {consent?.grantedAt ? (
                    <p>{t('granted')}: {new Date(consent.grantedAt).toLocaleDateString()}</p>
                  ) : null}
                </div>
                <Button
                  className="w-full rounded-full border-primary bg-surface text-primary"
                  disabled={withdrawing === referral.id}
                  onClick={() => void withdraw(referral.id)}
                >
                  {withdrawing === referral.id ? t('withdrawing') : t('withdraw')}
                </Button>
              </article>
            )
          })}
        </section>
      ) : null}

      {message ? (
        <p role={messageIsError ? 'alert' : 'status'} aria-live="polite" className={messageIsError ? 'text-sm text-danger' : 'text-sm font-medium text-success'}>
          {message}
        </p>
      ) : null}

      <p className="text-center text-xs text-text-muted">{t('providerNote')}</p>
    </main>
  )
}
