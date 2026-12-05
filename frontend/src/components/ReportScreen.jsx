import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { Input } from './Input.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { ApiError, createHomeSafeCheckin, createReport, getAreas, getReport, getServices } from '../lib/api.js'
import { translate } from '../i18n/index.js'
import { quickExit } from '../lib/quickExit.js'

const CATEGORIES = ['physical', 'sexual', 'emotional', 'economic', 'online', 'other']

export function ReportScreen() {
  const navigate = useNavigate()
  const { language, refreshMe } = useAuth()
  const [areas, setAreas] = useState([])
  const [services, setServices] = useState([])
  const [category, setCategory] = useState('')
  const [description, setDescription] = useState('')
  const [zoneId, setZoneId] = useState('')
  const [shareEnabled, setShareEnabled] = useState(false)
  const [shareWithServiceId, setShareWithServiceId] = useState('')
  const [contactChannel, setContactChannel] = useState('none')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [errorText, setErrorText] = useState('')
  const [result, setResult] = useState(null)
  const [lookupCode, setLookupCode] = useState('')
  const [lookup, setLookup] = useState(null)
  const [lookupError, setLookupError] = useState('')
  const [checkinOpen, setCheckinOpen] = useState(false)
  const [checkinMinutes, setCheckinMinutes] = useState('')
  const [checkinSaved, setCheckinSaved] = useState(false)
  const [checkinError, setCheckinError] = useState('')
  const t = (key) => translate(language, `report.${key}`)

  useEffect(() => {
    let active = true
    Promise.allSettled([refreshMe(), getAreas(), getServices()]).then(([, areasResult, servicesResult]) => {
      if (!active) return
      if (areasResult.status === 'fulfilled') setAreas(areasResult.value)
      else setLoadError(true)
      if (servicesResult.status === 'fulfilled') setServices(servicesResult.value)
      else setLoadError(true)
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [refreshMe])

  async function submit(event) {
    event.preventDefault()
    setError('')
    setErrorText('')
    if (!category || (shareEnabled && !shareWithServiceId)) {
      setError('chooseRequired')
      return
    }
    if (contactChannel === 'sms' && !shareEnabled) {
      setError('smsNeedsShare')
      return
    }
    setSubmitting(true)
    try {
      const report = await createReport({
        category,
        ...(description.trim() ? { description: description.trim().slice(0, 500) } : {}),
        ...(zoneId ? { zoneId } : {}),
        ...(shareEnabled ? { shareWithServiceId } : {}),
        contactChannel,
      })
      setResult(report)
    } catch (err) {
      setError('submitError')
      if (err instanceof ApiError && err.message) setErrorText(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  async function lookupStatus(event) {
    event.preventDefault()
    setLookup(null)
    setLookupError('')
    try {
      setLookup(await getReport(lookupCode.trim()))
    } catch (err) {
      setLookupError(err instanceof ApiError && err.message ? err.message : 'lookupError')
    }
  }

  async function saveCheckin() {
    setCheckinError('')
    try {
      await createHomeSafeCheckin({ dueInMinutes: Number(checkinMinutes) })
      setCheckinSaved(true)
      setCheckinOpen(false)
    } catch (err) {
      setCheckinError(err instanceof ApiError && err.message ? err.message : 'checkinError')
    }
  }

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-2xl content-start gap-5 bg-background px-4 py-8 text-text">
      <Button className="w-fit bg-background text-text" onClick={() => navigate('/app')}>{t('back')}</Button>
      {!result ? (
        <>
          <header className="grid gap-2 pr-28">
            <h1 className="text-2xl font-semibold">{t('title')}</h1>
            <p>{t('opening')}</p>
          </header>
          {loadError ? <p role="status">{t('optionalDataUnavailable')}</p> : null}
          {loading ? <p role="status">{t('loading')}</p> : null}
          <form className="grid gap-5" onSubmit={submit}>
            <label className="grid gap-2 font-medium" htmlFor="report-category">{t('category')}
              <select id="report-category" required value={category} onChange={(event) => setCategory(event.target.value)} className="min-h-control w-full max-w-full rounded-control border border-border bg-surface px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
                <option value="">{t('chooseCategory')}</option>
                {CATEGORIES.map((item) => <option key={item} value={item}>{t(`categories.${item}`)}</option>)}
              </select>
            </label>

            <div className="grid gap-stack">
              <label className="font-medium" htmlFor="report-description">{t('description')}</label>
              <textarea id="report-description" value={description} maxLength={500} onChange={(event) => setDescription(event.target.value)} className="min-h-32 rounded-control border border-border bg-surface p-3 text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus" aria-describedby="report-description-help" />
              <p id="report-description-help" className="text-sm text-text-muted">{t('descriptionHelp')}</p>
            </div>

            <label className="grid gap-2 font-medium" htmlFor="report-zone">{t('zoneOptional')}
              <select id="report-zone" value={zoneId} onChange={(event) => setZoneId(event.target.value)} className="min-h-control w-full max-w-full rounded-control border border-border bg-surface px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
                <option value="">{t('noZone')}</option>
                {areas.map((area) => <option key={area.zoneId} value={area.zoneId}>{area.name}{area.sample === true ? ` — ${t('sampleData')}` : ''}</option>)}
              </select>
            </label>

            <fieldset className="grid gap-3 rounded-card border border-border p-4">
              <legend className="px-2 font-semibold">{t('shareTitle')}</legend>
              <label className="flex min-h-control items-start gap-3 rounded-control border border-border bg-surface p-3">
                <input type="checkbox" checked={shareEnabled} onChange={(event) => { setShareEnabled(event.target.checked); if (!event.target.checked) setShareWithServiceId('') }} className="mt-1 size-6 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus" />
                <span>{t('shareConsent')}</span>
              </label>
              {shareEnabled ? (
                <label className="grid gap-2 font-medium" htmlFor="report-service">{t('chooseService')}
                  <select id="report-service" required value={shareWithServiceId} onChange={(event) => setShareWithServiceId(event.target.value)} className="min-h-control w-full max-w-full rounded-control border border-border bg-surface px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
                    <option value="">{t('chooseServicePlaceholder')}</option>
                    {services.map((service) => <option key={service.id} value={service.id}>{service.name}{service.sample === true ? ` — ${t('sampleData')}` : ''}</option>)}
                  </select>
                </label>
              ) : null}
              <p>{t('shareExplanation')}</p>
              <p className="text-sm text-text-muted">{t('sharedContents')}</p>
            </fieldset>

            <fieldset className="grid gap-3 rounded-card border border-border p-4">
              <legend className="px-2 font-semibold">{t('contactTitle')}</legend>
              <p>{t('contactDefault')}</p>
              {[['none', 'noContact'], ['sms', 'smsContact']].map(([value, key]) => (
                <label key={value} className="flex min-h-control items-start gap-3 rounded-control border border-border bg-surface p-3">
                  <input type="radio" name="report-contact" checked={contactChannel === value} onChange={() => setContactChannel(value)} className="mt-1 size-5 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus" />
                  <span>{t(key)}</span>
                </label>
              ))}
            </fieldset>
            {error ? <p role="alert" className="text-danger">{errorText || t(error)}</p> : null}
            <Button type="submit" disabled={submitting || loading}>{submitting ? t('submitting') : t('submit')}</Button>
          </form>
          <section className="grid gap-3 border-t border-border pt-5" aria-labelledby="lookup-heading">
            <h2 id="lookup-heading" className="text-xl font-semibold">{t('lookupTitle')}</h2>
            <p>{t('lookupHelp')}</p>
            <form className="grid gap-3" onSubmit={lookupStatus}>
              <Input id="case-code" label={t('caseCode')} value={lookupCode} onChange={(event) => setLookupCode(event.target.value)} required autoComplete="off" />
              <Button type="submit" className="w-fit">{t('lookup')}</Button>
            </form>
            {lookupError ? <p role="alert" className="text-danger">{lookupError === 'lookupError' ? t('lookupError') : lookupError}</p> : null}
            {lookup ? (
              <p role="status" aria-live="polite">
                {t('status')}: {lookup.status}
                {lookup.forwardedTo?.name ? ` · ${lookup.forwardedTo.name}` : ''}
                {lookup.forwardedTo?.simulated === true ? ` · ${t('simulated')}` : ''}
              </p>
            ) : null}
          </section>
        </>
      ) : (
        <section className="grid gap-4 rounded-card border border-border bg-surface p-4" aria-live="polite">
          <h1 className="text-2xl font-semibold">{t('submitted')}</h1>
          <p>{t('caseCode')}: <strong className="select-all">{result.caseCode}</strong></p>
          <p>{t('keepCode')}</p>
          <Button className="w-fit bg-background text-text" onClick={() => void quickExit()}>{t('hideScreen')}</Button>
          {checkinSaved ? <p role="status">{t('checkinSaved')}</p> : null}
          {checkinError ? <p role="alert" className="text-danger">{checkinError === 'checkinError' ? t('checkinError') : checkinError}</p> : null}
          {!checkinSaved ? (
            <div className="grid gap-3">
              {checkinOpen ? (
                <label className="grid max-w-sm gap-2 font-medium" htmlFor="report-checkin-delay">{t('checkinWhen')}
                  <select id="report-checkin-delay" value={checkinMinutes} onChange={(event) => setCheckinMinutes(event.target.value)} className="min-h-control rounded-control border border-border bg-surface px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
                    <option value="">{t('chooseTime')}</option>
                    {[30, 60, 120].map((minutes) => <option key={minutes} value={minutes}>{t(`minutes.${minutes}`)}</option>)}
                  </select>
                </label>
              ) : null}
              <Button className="w-fit" onClick={() => checkinOpen ? void saveCheckin() : setCheckinOpen(true)} disabled={checkinOpen && !checkinMinutes}>
                {checkinOpen ? t('setCheckin') : t('checkinLater')}
              </Button>
            </div>
          ) : null}
          <Button className="w-fit bg-background text-text" onClick={() => navigate('/app')}>{t('back')}</Button>
        </section>
      )}
    </main>
  )
}
