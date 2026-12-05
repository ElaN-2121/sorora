import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button } from './Button.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { ApiError, createReferral, getService } from '../lib/api.js'
import { translate } from '../i18n/index.js'

const PHONE_KEY = 'account'

function accountPhone() {
  try {
    return typeof localStorage === 'undefined' ? '' : localStorage.getItem(PHONE_KEY) || ''
  } catch {
    return ''
  }
}

export function ReferralFlow() {
  const { serviceId } = useParams()
  const navigate = useNavigate()
  const { language, refreshMe } = useAuth()
  const [service, setService] = useState(null)
  const [phone, setPhone] = useState('')
  const [shareFields, setShareFields] = useState([])
  const [anonymousChoice, setAnonymousChoice] = useState('')
  const [reachChoice, setReachChoice] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [errorText, setErrorText] = useState('')
  const [result, setResult] = useState(null)
  const t = (key) => translate(language, `referral.${key}`)

  useEffect(() => {
    let active = true
    Promise.allSettled([getService(serviceId), refreshMe()]).then(([serviceResult]) => {
      if (!active) return
      if (serviceResult.status === 'fulfilled') setService(serviceResult.value)
      else {
        const err = serviceResult.reason
        setError('loadError')
        if (err instanceof ApiError && err.message) setErrorText(err.message)
      }
      setPhone(accountPhone())
      setLoading(false)
    })
    return () => { active = false }
  }, [refreshMe, serviceId])

  function toggleField(field) {
    setShareFields((current) => current.includes(field)
      ? current.filter((item) => item !== field)
      : [...current, field])
  }

  function chooseAnonymity(value) {
    setAnonymousChoice(value)
    if (value === 'anonymous') setShareFields((current) => current.filter((field) => field !== 'phone'))
  }

  const requiresPhone = reachChoice === 'sms'
  const readyToSubmit = Boolean(anonymousChoice && reachChoice && (!requiresPhone || (phone && anonymousChoice === 'identified' && shareFields.includes('phone'))))

  async function submit(event) {
    event.preventDefault()
    if (!service || !readyToSubmit) {
      setError(requiresPhone && !phone ? 'phoneUnavailableError' : 'chooseOptions')
      return
    }
    setError('')
    setErrorText('')
    setSubmitting(true)
    try {
      const created = await createReferral({
        serviceId: service.id,
        consent: { shareFields, anonymous: anonymousChoice === 'anonymous' },
        contactChannel: reachChoice === 'sms' ? 'sms' : 'none',
      })
      setResult({ ...created, reachChoice })
    } catch (err) {
      setError('submitError')
      if (err instanceof ApiError && err.message) setErrorText(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-2xl content-start gap-5 bg-background px-4 py-6 text-text sm:py-8">
      <div className="pr-28">
        <Button className="w-fit border-border bg-surface text-text" onClick={() => navigate(`/services/${encodeURIComponent(serviceId)}`)}>{t('back')}</Button>
      </div>
      {loading ? <p role="status" className="text-sm text-text-muted">{t('loading')}</p> : null}
      {!loading && !service ? <p role="alert" className="text-danger">{errorText || t('loadError')}</p> : null}
      {service && !result ? (
        <>
          <header className="grid gap-2 rounded-card border border-border bg-surface-lavender p-4 sm:p-5">
            <h1 className="text-2xl font-semibold text-text">{t('title')}</h1>
            <p className="font-medium text-text">{service.name}</p>
            {service.sample === true ? (
              <span className="w-fit rounded-control border border-border bg-surface px-3 py-1 text-sm font-medium text-text">
                {t('sampleData')}
              </span>
            ) : null}
          </header>
          <section className="grid gap-2 rounded-card border border-border bg-surface-mint p-4 sm:p-5" aria-labelledby="shared-summary">
            <h2 id="shared-summary" className="font-semibold text-text">{t('exactlyShared')}</h2>
            <ul className="grid gap-1 text-sm text-text">
              <li>{t('serviceRequest')}: {service.name}</li>
              {shareFields.includes('anonymousCode') ? <li>{t('anonymousCodeField')}</li> : null}
              {shareFields.includes('language') ? <li>{translate(language, 'language')}: {translate(language, `languages.${language}`)}</li> : null}
              {shareFields.includes('phone') ? <li>{t('phoneField')}: {phone}</li> : null}
              <li className="text-text-muted">{anonymousChoice ? (anonymousChoice === 'anonymous' ? t('anonymousSummary') : t('identifiedSummary')) : t('chooseAnonymity')}</li>
              <li className="text-text-muted">{reachChoice ? t(`reach.${reachChoice}`) : t('chooseReach')}</li>
            </ul>
          </section>

          <form className="grid gap-5" onSubmit={submit}>
            <fieldset className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:p-5">
              <legend className="px-2 font-semibold text-text">{t('shareFields')}</legend>
              <label className={`flex min-h-control items-start gap-3 rounded-control border p-3 ${shareFields.includes('anonymousCode') ? 'border-primary bg-surface-lavender' : 'border-border bg-background'}`}>
                <input type="checkbox" checked={shareFields.includes('anonymousCode')} onChange={() => toggleField('anonymousCode')} className="mt-1 size-6 shrink-0 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus" />
                <span>{t('anonymousCodeField')}</span>
              </label>
              <label className={`flex min-h-control items-start gap-3 rounded-control border p-3 ${shareFields.includes('language') ? 'border-primary bg-surface-lavender' : 'border-border bg-background'}`}>
                <input type="checkbox" checked={shareFields.includes('language')} onChange={() => toggleField('language')} className="mt-1 size-6 shrink-0 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus" />
                <span>{translate(language, 'language')}</span>
              </label>
              <label className={`flex min-h-control items-start gap-3 rounded-control border p-3 ${shareFields.includes('phone') ? 'border-primary bg-surface-lavender' : 'border-border bg-background'}`}>
                <input
                  type="checkbox"
                  checked={shareFields.includes('phone')}
                  onChange={() => toggleField('phone')}
                  disabled={!phone || anonymousChoice === 'anonymous'}
                  className="mt-1 size-6 shrink-0 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                />
                <span className="grid gap-1">
                  <span>{phone ? `${t('phoneField')}: ${phone}` : t('phoneUnavailable')}</span>
                  <span className="text-sm text-text-muted">{t('phoneShareNote')}</span>
                </span>
              </label>
            </fieldset>

            <fieldset className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:p-5">
              <legend className="px-2 font-semibold text-text">{t('anonymity')}</legend>
              <label className={`flex min-h-control items-start gap-3 rounded-control border p-3 ${anonymousChoice === 'anonymous' ? 'border-primary bg-surface-lavender' : 'border-border bg-background'}`}>
                <input type="radio" name="anonymity" checked={anonymousChoice === 'anonymous'} onChange={() => chooseAnonymity('anonymous')} className="mt-1 size-5 shrink-0 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus" />
                <span>{t('anonymous')}</span>
              </label>
              <label className={`flex min-h-control items-start gap-3 rounded-control border p-3 ${anonymousChoice === 'identified' ? 'border-primary bg-surface-lavender' : 'border-border bg-background'}`}>
                <input type="radio" name="anonymity" checked={anonymousChoice === 'identified'} onChange={() => chooseAnonymity('identified')} className="mt-1 size-5 shrink-0 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus" />
                <span>{t('identified')}</span>
              </label>
              {shareFields.includes('phone') ? <p className="text-sm text-text-muted">{t('phoneMeansNotAnonymous')}</p> : null}
            </fieldset>

            <fieldset className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:p-5">
              <legend className="px-2 font-semibold text-text">{t('reachTitle')}</legend>
              {['none', 'self', 'sms'].map((choice) => (
                <label key={choice} className={`flex min-h-control items-start gap-3 rounded-control border p-3 ${reachChoice === choice ? 'border-primary bg-surface-lavender' : 'border-border bg-background'}`}>
                  <input type="radio" name="reach" checked={reachChoice === choice} onChange={() => setReachChoice(choice)} className="mt-1 size-5 shrink-0 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus" />
                  <span>{t(`reach.${choice}`)}</span>
                </label>
              ))}
              {requiresPhone && (!phone || anonymousChoice === 'anonymous' || !shareFields.includes('phone')) ? <p className="text-sm text-text-muted">{t('smsNeedsPhone')}</p> : null}
            </fieldset>

            {error ? <p role="alert" className="text-danger">{errorText || t(error)}</p> : null}
            <Button type="submit" className="w-full" disabled={submitting || !readyToSubmit}>
              {submitting ? t('submitting') : t('submit')}
            </Button>
          </form>
        </>
      ) : null}

      {result ? (
        <section className="grid gap-4 rounded-card border border-border bg-surface p-4 sm:p-5" aria-live="polite">
          <h1 className="text-2xl font-semibold text-text">{t('created')}</h1>
          <div className="grid gap-1 rounded-card border border-border bg-surface-lavender p-4">
            <span className="text-sm font-medium text-text-muted">{t('caseCodeResult')}</span>
            <strong className="select-all text-2xl font-semibold tracking-wider text-text">{result.caseCode}</strong>
          </div>
          {result.reachChoice === 'self' ? <p className="text-text-muted">{t('selfContactNote')}</p> : null}
          {result.reachChoice === 'none' ? <p className="text-text-muted">{t('noContactNote')}</p> : null}
          {result.reachChoice === 'sms' ? <p className="text-text-muted">{t('smsContactNote')}</p> : null}
          {service.sample === true ? (
            <span className="w-fit rounded-control border border-border bg-surface-mint px-3 py-1 text-sm font-medium text-text">
              {t('sampleData')}
            </span>
          ) : null}
          <Button className="w-full" onClick={() => navigate('/consents')}>{t('myConsents')}</Button>
          <Button className="w-full border-border bg-background text-text" onClick={() => navigate('/services')}>{t('backToServices')}</Button>
        </section>
      ) : null}
    </main>
  )
}
