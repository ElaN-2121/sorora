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
  const [step, setStep] = useState('choose')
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
    setShareFields((current) => (current.includes(field)
      ? current.filter((item) => item !== field)
      : [...current, field]))
  }

  function chooseAnonymity(value) {
    setAnonymousChoice(value)
    if (value === 'anonymous') {
      setShareFields((current) => current.filter((field) => field !== 'phone'))
    }
  }

  const requiresPhone = reachChoice === 'sms'
  const readyToReview = Boolean(
    anonymousChoice &&
      reachChoice &&
      (!requiresPhone || (phone && anonymousChoice === 'identified' && shareFields.includes('phone'))),
  )

  function openReview(event) {
    event.preventDefault()
    if (!readyToReview) {
      setError(requiresPhone && !phone ? 'phoneUnavailableError' : 'chooseOptions')
      return
    }
    setError('')
    setErrorText('')
    setStep('review')
  }

  async function submitReferral() {
    if (!service || !readyToReview || submitting) return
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
      setStep('sent')
    } catch (err) {
      setError('submitError')
      if (err instanceof ApiError && err.message) setErrorText(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const sharedItems = [
    ...(shareFields.includes('anonymousCode') ? [t('anonymousCodeField')] : []),
    ...(shareFields.includes('language') ? [`${translate(language, 'language')}: ${translate(language, `languages.${language}`)}`] : []),
    ...(shareFields.includes('phone') ? [`${t('phoneField')}: ${phone}`] : []),
    ...(anonymousChoice === 'anonymous' ? [t('anonymousSummary')] : []),
  ]

  const unsharedItems = [
    ...(!shareFields.includes('anonymousCode') ? [t('anonymousCodeField')] : []),
    ...(!shareFields.includes('language') ? [translate(language, 'language')] : []),
    ...(!shareFields.includes('phone') ? [t('phoneField')] : []),
  ]

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto grid min-h-dvh w-full max-w-md content-start gap-4 bg-background px-4 pb-28 pt-6 text-text focus:outline-none">
      {loading ? <p role="status">{t('loading')}</p> : null}
      {!loading && !service ? (
        <div className="grid gap-3">
          <Button className="w-fit rounded-full border-border bg-surface text-text" onClick={() => navigate('/services')}>{t('backToServices')}</Button>
          <p role="alert" className="text-danger">{errorText || t('loadError')}</p>
        </div>
      ) : null}

      {service && step === 'choose' ? (
        <>
          <header className="grid gap-1 pr-24">
            <p className="text-xs font-medium text-text-muted">{t('requestSupportFrom')}</p>
            <h1 className="text-2xl font-bold">{service.name}</h1>
            {service.sample === true ? (
              <span className="mt-1 w-fit rounded-full bg-warning-soft px-3 py-1 text-xs font-semibold text-warning">{t('sampleData')}</span>
            ) : null}
          </header>

          <form className="grid gap-4" onSubmit={openReview}>
            <fieldset className="grid gap-2.5 rounded-card border border-border bg-surface p-4">
              <legend className="px-1 text-sm font-bold text-text">{t('whatMayTheySee')}</legend>
              <p className="text-xs text-text-muted">{t('nothingSelectedNote')}</p>

              <label className="flex min-h-control cursor-pointer items-center gap-3 rounded-control px-1">
                <input
                  type="checkbox"
                  checked={shareFields.includes('anonymousCode')}
                  onChange={() => toggleField('anonymousCode')}
                  className="size-5 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                />
                <span className="text-sm">{t('anonymousCodeField')}</span>
              </label>

              <label className="flex min-h-control cursor-pointer items-center gap-3 rounded-control px-1">
                <input
                  type="checkbox"
                  checked={shareFields.includes('language')}
                  onChange={() => toggleField('language')}
                  className="size-5 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                />
                <span className="text-sm">{translate(language, 'language')}</span>
              </label>

              <label className="flex min-h-control cursor-pointer items-start gap-3 rounded-control px-1">
                <input
                  type="checkbox"
                  checked={shareFields.includes('phone')}
                  onChange={() => toggleField('phone')}
                  disabled={!phone || anonymousChoice === 'anonymous'}
                  className="mt-1 size-5 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                />
                <span className="grid gap-0.5 text-sm">
                  <span>{phone ? `${t('phoneField')}: ${phone}` : t('phoneUnavailable')}</span>
                  <span className="text-xs text-text-muted">{t('phoneShareNote')}</span>
                </span>
              </label>

              <div className="grid gap-2 border-t border-border pt-2">
                <span className="text-xs font-semibold text-text-muted">{t('anonymity')}</span>
                <label className="flex min-h-control cursor-pointer items-center gap-3 rounded-control px-1">
                  <input
                    type="radio"
                    name="anonymity"
                    checked={anonymousChoice === 'anonymous'}
                    onChange={() => chooseAnonymity('anonymous')}
                    className="size-5 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  />
                  <span className="text-sm">{t('anonymous')}</span>
                </label>
                <label className="flex min-h-control cursor-pointer items-center gap-3 rounded-control px-1">
                  <input
                    type="radio"
                    name="anonymity"
                    checked={anonymousChoice === 'identified'}
                    onChange={() => chooseAnonymity('identified')}
                    className="size-5 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  />
                  <span className="text-sm">{t('identified')}</span>
                </label>
              </div>
            </fieldset>

            <fieldset className="grid gap-2 rounded-card border border-border bg-surface p-4">
              <legend className="px-1 text-sm font-bold text-text">{t('reachTitle')}</legend>
              {['none', 'self', 'sms'].map((choice) => (
                <label key={choice} className="flex min-h-control cursor-pointer items-center gap-3 rounded-control px-1">
                  <input
                    type="radio"
                    name="reach"
                    checked={reachChoice === choice}
                    onChange={() => setReachChoice(choice)}
                    className="size-5 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  />
                  <span className="text-sm">{t(`reach.${choice}`)}</span>
                </label>
              ))}
              {requiresPhone && (!phone || anonymousChoice === 'anonymous' || !shareFields.includes('phone')) ? (
                <p className="text-xs text-warning">{t('smsNeedsPhone')}</p>
              ) : null}
            </fieldset>

            {error ? <p role="alert" className="text-sm text-danger">{errorText || t(error)}</p> : null}

            <Button type="submit" className="w-full rounded-full" disabled={!readyToReview}>
              {t('reviewRequest')}
            </Button>
            <Button
              type="button"
              className="w-full rounded-full border-primary bg-surface text-primary"
              onClick={() => navigate(`/services/${encodeURIComponent(serviceId)}`)}
            >
              {t('dontShareBack')}
            </Button>
          </form>
        </>
      ) : null}

      {service && step === 'review' ? (
        <section className="grid gap-4" aria-labelledby="review-heading">
          <header className="grid gap-1 pr-24">
            <h1 id="review-heading" className="text-2xl font-bold">{t('reviewHeading')}</h1>
            <p className="text-sm text-text-muted">{t('reviewSubtitle').replace('{service}', service.name)}</p>
          </header>

          <div className="grid gap-2 rounded-card border border-border bg-surface p-4">
            <h2 className="text-sm font-bold text-text">{t('willBeShared')}</h2>
            <ul className="grid gap-2 text-sm">
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-success-soft text-xs font-bold text-success">✓</span>
                <span>{t('serviceRequest')} ({service.name})</span>
              </li>
              {sharedItems.map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <span aria-hidden="true" className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-success-soft text-xs font-bold text-success">✓</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="grid gap-2 rounded-card border border-border bg-surface p-4">
            <h2 className="text-sm font-bold text-text">{t('willNotBeShared')}</h2>
            {unsharedItems.length === 0 ? (
              <p className="text-sm text-text-muted">{t('noneExcluded')}</p>
            ) : (
              <ul className="grid gap-2 text-sm text-text-muted">
                {unsharedItems.map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <span aria-hidden="true" className="inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-border text-xs">−</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 rounded-card border border-border bg-surface p-4 text-sm">
            <span className="text-text-muted">{t('contactLabel')}</span>
            <span className="font-bold text-text">{t(`reach.${reachChoice}`)}</span>
          </div>

          <p className="text-center text-xs text-text-muted">{t('withdrawAnytimeNote')}</p>
          {error ? <p role="alert" className="text-sm text-danger">{errorText || t(error)}</p> : null}

          <Button className="w-full rounded-full" disabled={submitting} onClick={() => void submitReferral()}>
            {submitting ? t('submitting') : t('sendRequest')}
          </Button>
          <Button
            className="w-full rounded-full border-primary bg-surface text-primary"
            disabled={submitting}
            onClick={() => setStep('choose')}
          >
            {t('change')}
          </Button>
        </section>
      ) : null}

      {service && step === 'sent' && result ? (
        <section className="grid gap-4" aria-live="polite" aria-labelledby="sent-heading">
          <header className="grid gap-1 pr-24">
            <h1 id="sent-heading" className="text-2xl font-bold">{t('created')}</h1>
            <p className="text-sm text-text-muted">{t('serviceHasRequest').replace('{service}', service.name)}</p>
          </header>

          <div className="grid gap-1.5 rounded-card border border-border bg-surface p-4">
            <p className="text-xs font-medium text-text-muted">{t('caseCodeResult')}</p>
            <p className="select-all text-2xl font-bold tracking-wide text-primary">{result.caseCode}</p>
            <p className="text-xs text-text-muted">{t('saveCodeNote')}</p>
          </div>

          <div className="grid gap-3 rounded-card border border-border bg-surface p-4">
            <h2 className="text-sm font-bold text-text">{t('statusTitle')}</h2>
            <ol className="grid gap-2.5 text-sm">
              <li className="flex items-center gap-2.5 font-medium text-text">
                <span aria-hidden="true" className="inline-flex size-5 items-center justify-center rounded-full bg-success-soft text-xs font-bold text-success">✓</span>
                <span>{t('timeline.requested')}</span>
              </li>
              <li className="flex items-center gap-2.5 font-semibold text-text">
                <span aria-hidden="true" className="inline-flex size-5 items-center justify-center rounded-full border border-primary bg-surface-tint text-xs text-primary">●</span>
                <span>{t('timeline.awaiting')}</span>
              </li>
              <li className="flex items-center gap-2.5 text-text-muted">
                <span aria-hidden="true" className="inline-flex size-5 items-center justify-center rounded-full border border-border text-xs">○</span>
                <span>{t('timeline.accepted')}</span>
              </li>
              <li className="flex items-center gap-2.5 text-text-muted">
                <span aria-hidden="true" className="inline-flex size-5 items-center justify-center rounded-full border border-border text-xs">○</span>
                <span>{t('timeline.completed')}</span>
              </li>
            </ol>
          </div>

          <Button className="w-full rounded-full border-primary bg-surface text-primary" onClick={() => navigate('/consents')}>
            {t('goToConsents')}
          </Button>
          <Button className="w-full rounded-full" onClick={() => navigate('/services')}>
            {t('done')}
          </Button>
        </section>
      ) : null}
    </main>
  )
}
