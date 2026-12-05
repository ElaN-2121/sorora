import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { getConsents, getMe, getReferrals, getService, withdrawReferral } from '../lib/api.js'
import { translate } from '../i18n/index.js'

export function MyConsents() {
  const navigate = useNavigate()
  const [language, setLanguage] = useState('en')
  const [referrals, setReferrals] = useState([])
  const [consents, setConsents] = useState([])
  const [serviceNames, setServiceNames] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [withdrawing, setWithdrawing] = useState('')
  const [message, setMessage] = useState('')
  const t = (key) => translate(language, `consents.${key}`)

  async function load(isActive = () => true) {
    const [referralResult, consentResult, userResult] = await Promise.allSettled([getReferrals(), getConsents(), getMe()])
    if (!isActive()) return
    if (referralResult.status === 'fulfilled') setReferrals(referralResult.value)
    else setError(true)
    if (consentResult.status === 'fulfilled') setConsents(consentResult.value)
    else setError(true)
    if (userResult.status === 'fulfilled') setLanguage(userResult.value.language || 'en')

    if (referralResult.status === 'fulfilled') {
      const ids = [...new Set(referralResult.value.map((referral) => referral.serviceId))]
      const serviceResults = await Promise.allSettled(ids.map((id) => getService(id)))
      if (!isActive()) return
      const names = {}
      for (const result of serviceResults) {
        if (result.status === 'fulfilled') names[result.value.id] = result.value.name
      }
      setServiceNames(names)
    }
  }

  useEffect(() => {
    let active = true
    load(() => active).catch(() => { if (active) setError(true) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function withdraw(id) {
    setWithdrawing(id)
    setMessage('')
    try {
      const result = await withdrawReferral(id)
      setReferrals((current) => current.map((item) => item.id === id ? { ...item, status: result.status } : item))
      try {
        setConsents(await getConsents())
      } catch {
        setError(true)
      }
      setMessage(t('withdrawn'))
    } catch {
      setMessage(t('withdrawError'))
    } finally {
      setWithdrawing('')
    }
  }

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-2xl content-start gap-5 bg-background px-4 py-8 text-text">
      <Button className="w-fit bg-background text-text" onClick={() => navigate('/app')}>{t('back')}</Button>
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      {loading ? <p role="status">{t('loading')}</p> : null}
      {error ? <p role="alert" className="text-danger">{t('loadError')}</p> : null}
      {!loading && referrals.length === 0 && consents.length === 0 ? <p>{t('none')}</p> : null}

      {referrals.length > 0 ? (
        <section className="grid gap-3" aria-labelledby="referrals-heading">
          <h2 id="referrals-heading" className="text-xl font-semibold">{t('referrals')}</h2>
          {referrals.map((referral) => {
            const recipient = serviceNames[referral.serviceId]
            const consent = consents.find((item) => item.purpose === 'referral' && item.recipient === recipient)
            const isWithdrawn = referral.status === 'withdrawn' || Boolean(consent?.revokedAt)
            return (
              <article key={referral.id} className="grid gap-2 rounded-card border border-border bg-surface p-4">
                <h3 className="font-semibold">{recipient || t('service')}</h3>
                {consent?.grantedAt ? <p>{t('granted')}: {new Date(consent.grantedAt).toLocaleDateString()}</p> : null}
                <p>{t('status')}: {isWithdrawn ? t('withdrawn') : referral.status}</p>
                {!isWithdrawn ? (
                  <Button className="w-fit bg-background text-text" disabled={withdrawing === referral.id} onClick={() => void withdraw(referral.id)}>
                    {withdrawing === referral.id ? t('withdrawing') : t('withdraw')}
                  </Button>
                ) : null}
              </article>
            )
          })}
        </section>
      ) : null}

      {consents.length > 0 ? (
        <section className="grid gap-3" aria-labelledby="consent-records-heading">
          <h2 id="consent-records-heading" className="text-xl font-semibold">{t('records')}</h2>
          <ul className="grid gap-2">
            {consents.map((consent) => (
              <li key={consent.id} className="rounded-card border border-border p-3">
                <span className="font-medium">{consent.purpose}</span>
                {consent.recipient ? <span className="block">{t('recipient')}: {consent.recipient}</span> : null}
                {consent.grantedAt ? <span className="block">{t('granted')}: {new Date(consent.grantedAt).toLocaleDateString()}</span> : null}
                {consent.revokedAt ? <span className="block">{t('withdrawn')}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {message ? <p role="status" aria-live="polite">{message}</p> : null}
      <p className="rounded-card border border-border p-4">{t('providerNote')}</p>
    </main>
  )
}
