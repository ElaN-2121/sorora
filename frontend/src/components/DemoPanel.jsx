import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { Toggle } from './Toggle.jsx'
import { ApiError, devFastForward, devSeed, getForceSendFailure, getMe, setForceSendFailure } from '../lib/api.js'
import { translate } from '../i18n/index.js'

export function DemoPanel() {
  const navigate = useNavigate()
  const [language, setLanguage] = useState('en')
  const [minutes, setMinutes] = useState('60')
  const [forceFailure, setForceFailure] = useState(getForceSendFailure)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [shiftedCount, setShiftedCount] = useState(null)
  const t = (key) => translate(language, `demo.${key}`)

  useEffect(() => {
    let active = true
    getMe().then((user) => {
      if (active) setLanguage(user.language === 'am' ? 'am' : (user.language === 'om' || user.language === 'ti' ? user.language : 'en'))
    }).catch(() => { if (active) setError('loadError') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function fastForward() {
    setBusy(true)
    setError('')
    setMessage('')
    setShiftedCount(null)
    try {
      const res = await devFastForward({ minutes: Number(minutes) })
      setShiftedCount(typeof res?.shiftedCount === 'number' ? res.shiftedCount : null)
      setMessage('fastForwardDone')
    } catch (err) {
      setError(err instanceof ApiError && err.message ? err.message : t('actionError'))
    } finally {
      setBusy(false)
    }
  }

  async function resetSeed() {
    setBusy(true)
    setError('')
    setMessage('')
    setShiftedCount(null)
    try {
      await devSeed()
      setMessage('seedDone')
    } catch (err) {
      setError(err instanceof ApiError && err.message ? err.message : t('actionError'))
    } finally {
      setBusy(false)
    }
  }

  function toggleFailure(event) {
    const enabled = event.target.checked
    setForceFailure(enabled)
    setForceSendFailure(enabled)
    setMessage(enabled ? 'failureOn' : 'failureOff')
    setShiftedCount(null)
    setError('')
  }

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-2xl content-start gap-5 bg-background px-4 py-8 text-text">
      <Button className="w-fit bg-background text-text" onClick={() => navigate('/app')}>{t('back')}</Button>
      <header className="grid gap-2 pr-28">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{t('title')}</h1>
          <span className="rounded-control border border-warning px-3 py-2 text-sm font-bold text-warning">{t('simulation')}</span>
        </div>
        <p>{t('description')}</p>
      </header>

      {loading ? <p role="status">{t('loading')}</p> : null}
      {error ? <p role="alert" className="text-danger">{['loadError', 'actionError'].includes(error) ? t(error) : error}</p> : null}

      <section className="grid gap-4 rounded-card border border-border bg-surface p-4" aria-labelledby="time-heading">
        <h2 id="time-heading" className="text-xl font-semibold">{t('timeTitle')}</h2>
        <label className="grid max-w-xs gap-2 font-medium" htmlFor="fast-forward-minutes">{t('minutes')}
          <input
            id="fast-forward-minutes"
            type="number"
            min="1"
            max="10080"
            step="1"
            required
            value={minutes}
            onChange={(event) => setMinutes(event.target.value)}
            className="min-h-control rounded-control border border-border bg-background px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          />
        </label>
        <Button className="w-fit" onClick={() => void fastForward()} disabled={loading || busy || !minutes || Number(minutes) < 1 || Number(minutes) > 10080}>
          {busy ? t('working') : t('fastForward')}
        </Button>
      </section>

      <section className="grid gap-3 rounded-card border border-border bg-surface p-4" aria-labelledby="failure-heading">
        <h2 id="failure-heading" className="text-xl font-semibold">{t('failureTitle')}</h2>
        <Toggle id="force-failure" label={t('forceFailure')} checked={forceFailure} onChange={toggleFailure} onText={t('on')} offText={t('off')} />
        <p>{t('failureHelp')}</p>
      </section>

      <section className="grid gap-3 rounded-card border border-border bg-surface p-4" aria-labelledby="seed-heading">
        <h2 id="seed-heading" className="text-xl font-semibold">{t('seedTitle')}</h2>
        <p>{t('seedHelp')}</p>
        <Button className="w-fit bg-background text-text" onClick={() => void resetSeed()} disabled={loading || busy}>
          {busy ? t('working') : t('resetSeed')}
        </Button>
      </section>

      {message ? (
        <p role="status" aria-live="polite">
          {t(message)}
          {message === 'fastForwardDone' && shiftedCount != null ? ` (${t('shiftedCount').replace('{count}', String(shiftedCount))})` : ''}
        </p>
      ) : null}
    </main>
  )
}
