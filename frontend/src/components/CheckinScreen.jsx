import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import {
  ApiError,
  createHomeSafeCheckin,
  getPendingCheckins,
  respondToCheckin,
} from '../lib/api.js'
import { translate } from '../i18n/index.js'

export function CheckinScreen({ type }) {
  const navigate = useNavigate()
  const { language, refreshMe } = useAuth()
  const [checkin, setCheckin] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [dueInMinutes, setDueInMinutes] = useState('')
  const [message, setMessage] = useState('')
  const [errorText, setErrorText] = useState('')
  const t = (key) => translate(language, `checkin.${key}`)

  useEffect(() => {
    let active = true
    Promise.all([getPendingCheckins(), refreshMe()])
      .then(([pending]) => {
        if (!active) return
        setErrorText('')
        setMessage('')
        setCheckin(pending.find((item) => item.type === type) || null)
      })
      .catch((err) => {
        if (!active) return
        setMessage('loadError')
        if (err instanceof ApiError && err.message) setErrorText(err.message)
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [type, refreshMe])

  async function respond(response) {
    if (!checkin || saving) return
    setSaving(true)
    setMessage('')
    setErrorText('')
    try {
      await respondToCheckin(checkin.id, { response })
      if (response === 'help' || response === 'hard') {
        navigate('/chat', { state: { checkinType: type } })
      } else if (response === 'snooze') {
        setCheckin(null)
        setMessage('snoozed')
      } else {
        setCheckin(null)
        setMessage('saved')
      }
    } catch (err) {
      setMessage('saveError')
      if (err instanceof ApiError && err.message) setErrorText(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function scheduleHomeSafe(event) {
    event.preventDefault()
    if (!dueInMinutes || saving) return
    setSaving(true)
    setMessage('')
    setErrorText('')
    try {
      const created = await createHomeSafeCheckin({ dueInMinutes: Number(dueInMinutes) })
      setCheckin(created)
      setDueInMinutes('')
      setMessage('scheduled')
    } catch (err) {
      setMessage('createError')
      if (err instanceof ApiError && err.message) setErrorText(err.message)
    } finally {
      setSaving(false)
    }
  }

  const homeSafe = type === 'home-safe'
  const isSuccessMessage = ['saved', 'snoozed', 'scheduled'].includes(message)

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-5 bg-background px-4 py-8 text-text">
      <header className="grid gap-2 pr-28">
        <Button className="w-fit bg-background text-text" onClick={() => navigate('/app')}>{t('back')}</Button>
        <h1 className="text-2xl font-semibold">{homeSafe ? t('homeSafeTitle') : t('dailyTitle')}</h1>
      </header>
      {loading ? <p role="status">{t('loading')}</p> : null}
      {!loading && !checkin && !message ? <p>{t('none')}</p> : null}

      {checkin ? (
        <section className="grid gap-4 rounded-card border border-border bg-surface p-4" aria-label={homeSafe ? t('homeSafeTitle') : t('dailyTitle')}>
          <p>{homeSafe ? t('homeSafePrompt') : t('dailyPrompt')}</p>
          {checkin.dueAt ? (
            <p className="text-sm text-text-muted">
              {t('dueAt')}: {new Date(checkin.dueAt).toLocaleString()}
            </p>
          ) : null}
          <div className="grid gap-3">
            {homeSafe ? (
              <>
                <Button onClick={() => void respond('safe')} disabled={saving}>{t('yes')}</Button>
                <Button className="bg-background text-text" onClick={() => void respond('snooze')} disabled={saving}>{t('snooze')}</Button>
                <Button className="bg-background text-text" onClick={() => void respond('help')} disabled={saving}>{t('help')}</Button>
              </>
            ) : (
              <>
                <Button onClick={() => void respond('ok')} disabled={saving}>{t('okay')}</Button>
                <Button className="bg-background text-text" onClick={() => void respond('hard')} disabled={saving}>{t('hardDay')}</Button>
                <Button className="bg-background text-text" onClick={() => void respond('snooze')} disabled={saving}>{t('snooze')}</Button>
                <Button className="bg-background text-text" onClick={() => void respond('help')} disabled={saving}>{t('help')}</Button>
              </>
            )}
          </div>
        </section>
      ) : null}

      {!loading && homeSafe && !checkin ? (
        <form className="grid gap-3 rounded-card border border-border bg-surface p-4" onSubmit={(event) => void scheduleHomeSafe(event)}>
          <h2 className="text-lg font-semibold">{t('scheduleTitle')}</h2>
          <label className="grid gap-2 font-medium" htmlFor="home-safe-minutes">
            {translate(language, 'sosScreen.checkinPrompt')}
            <select
              id="home-safe-minutes"
              value={dueInMinutes}
              onChange={(event) => setDueInMinutes(event.target.value)}
              className="min-h-control rounded-control border border-border bg-background px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <option value="">{translate(language, 'sosScreen.chooseTime')}</option>
              <option value="30">{translate(language, 'sosScreen.thirtyMinutes')}</option>
              <option value="60">{translate(language, 'sosScreen.oneHour')}</option>
              <option value="120">{translate(language, 'sosScreen.twoHours')}</option>
            </select>
          </label>
          <Button type="submit" className="w-fit" disabled={saving || !dueInMinutes}>
            {translate(language, 'sosScreen.setCheckin')}
          </Button>
        </form>
      ) : null}

      {message ? (
        <p
          role={isSuccessMessage ? 'status' : 'alert'}
          aria-live="polite"
          className={isSuccessMessage ? 'text-text' : 'text-danger'}
        >
          {errorText || t(message)}
        </p>
      ) : null}
    </main>
  )
}
