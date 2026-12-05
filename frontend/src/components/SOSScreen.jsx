import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { ApiError, createAlert, createHomeSafeCheckin, getContacts, getMe } from '../lib/api.js'
import { translate } from '../i18n/index.js'
import { vibrate } from '../lib/vibrate.js'
import { useShake } from '../hooks/useShake.js'

const COUNTDOWN_SECONDS = 5
const selectedKey = (id) => String(id)

function getLocation() {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Location is unavailable'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      () => reject(new Error('Location could not be read')),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    )
  })
}

function smsLink(phone, location) {
  let body = 'I may need support. Please check on me.'
  if (location) {
    const map = `https://maps.google.com/?q=${location.lat},${location.lng}`
    body += ` Location: ${map}`
  }
  const agent = typeof navigator === 'undefined' ? '' : `${navigator.userAgent} ${navigator.platform}`
  const isIos = /iPhone|iPad|iPod/i.test(agent) || (
    typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
  )
  const separator = isIos ? '&body=' : '?body='
  return `sms:${phone}${separator}${encodeURIComponent(body)}`
}

export function SOSScreen() {
  const navigate = useNavigate()
  const [stage, setStage] = useState('ready')
  const [countdown, setCountdown] = useState(null)
  const [contacts, setContacts] = useState([])
  const [selectedIds, setSelectedIds] = useState([])
  const [includeResponder, setIncludeResponder] = useState(false)
  const [offlineSmsFallback, setOfflineSmsFallback] = useState(false)
  const [location, setLocation] = useState(null)
  const [alertResult, setAlertResult] = useState(null)
  const [message, setMessage] = useState('')
  const [checkinOpen, setCheckinOpen] = useState(false)
  const [checkinMinutes, setCheckinMinutes] = useState('')
  const [checkinSaved, setCheckinSaved] = useState(false)
  const [loading, setLoading] = useState(true)
  const [language, setLanguage] = useState('en')
  const requestId = useRef(0)
  const t = (key) => translate(language, `sosScreen.${key}`)

  useEffect(() => {
    let active = true
    Promise.allSettled([getContacts(), getMe()]).then(([contactsResult, profileResult]) => {
      if (!active) return
      if (contactsResult.status === 'fulfilled') {
        setContacts(contactsResult.value.filter((contact) => contact.status === 'accepted'))
      } else {
        setMessage('contactsError')
      }
      if (profileResult.status === 'fulfilled') {
        setOfflineSmsFallback(profileResult.value.offlineSmsFallback === true)
        setLanguage(profileResult.value.language || 'en')
      }
      setLoading(false)
    })
    return () => { active = false }
  }, [])

  function beginCountdown() {
    setMessage('')
    setAlertResult(null)
    setLocation(null)
    setSelectedIds([])
    setIncludeResponder(false)
    setCountdown(COUNTDOWN_SECONDS)
    setStage('countdown')
    vibrate([140, 100, 140])
  }

  const shake = useShake(() => {
    if (stage === 'ready') beginCountdown()
  })

  useEffect(() => {
    if (countdown == null || stage !== 'countdown') return undefined
    if (countdown === 0) {
      setCountdown(null)
      setStage('locating')
      const currentRequest = ++requestId.current
      getLocation().then((position) => {
        if (currentRequest !== requestId.current) return
        setLocation(position)
        setStage('choose')
      }).catch(() => {
        if (currentRequest !== requestId.current) return
        setMessage('locationError')
        setStage('location-error')
      })
      return undefined
    }
    const timer = window.setTimeout(() => setCountdown((value) => value == null ? null : value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [countdown, stage])

  function cancelCountdown() {
    requestId.current += 1
    setCountdown(null)
    setStage('ready')
    setMessage('')
    vibrate(0)
  }

  function toggleRecipient(id) {
    const key = selectedKey(id)
    setSelectedIds((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key])
  }

  async function sendAlert() {
    if (!location || (selectedIds.length === 0 && !includeResponder)) return
    setStage('sending')
    setMessage('')
    try {
      const result = await createAlert({
        location,
        recipientIds: selectedIds,
        includeResponder,
      })
      setAlertResult(result)
      setStage('result')
      vibrate(result.status === 'failed' ? [300, 100, 300] : [80, 50, 80])
    } catch (error) {
      const networkFailure = error instanceof ApiError
        ? error.code === 'NETWORK' || error.status === 0
        : error?.name === 'AbortError' || error?.name === 'TimeoutError'
      if (networkFailure && offlineSmsFallback) {
        setStage('sms-fallback')
      } else {
        setMessage('alertFailure')
        setStage('failed')
      }
      vibrate([300, 100, 300])
    }
  }

  async function setCheckin() {
    if (!checkinMinutes) return
    setMessage('')
    try {
      await createHomeSafeCheckin({ dueInMinutes: Number(checkinMinutes) })
      setCheckinSaved(true)
      setCheckinOpen(false)
    } catch {
      setMessage('checkinError')
    }
  }

  const eligibleForSms = contacts.filter((contact) => selectedIds.includes(selectedKey(contact.id)))
  const shakeStatus = shake.permission === 'denied'
    ? t('shakeDenied')
    : shake.permission === 'unsupported'
      ? t('shakeUnsupported')
      : ''

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-5 bg-background px-4 py-8 text-text">
      <header className="flex items-center justify-between gap-3 pr-36">
        <Button className="bg-background text-text" onClick={() => navigate('/app')} aria-label={t('back')}>{t('back')}</Button>
        <h1 className="text-2xl font-semibold">SOS</h1>
      </header>

      {stage === 'ready' ? (
        <section className="grid gap-5" aria-labelledby="sos-help-heading">
          <h2 id="sos-help-heading" className="text-xl font-semibold">{t('heading')}</h2>
          <Button
            className="min-h-32 w-full rounded-card bg-danger text-4xl font-semibold text-primary-contrast"
            onClick={beginCountdown}
            aria-label={t('start')}
          >
            {t('start')}
          </Button>
          {shake.enabled ? (
            <Button className="bg-background text-text" onClick={shake.disable}>{t('shakeDisable')}</Button>
          ) : (
            <Button className="bg-background text-text" onClick={() => void shake.enable()} disabled={!shake.supported}>
              {t('shakeEnable')}
            </Button>
          )}
          {shakeStatus ? <p role="status">{shakeStatus}</p> : null}
          {loading ? <p role="status">{t('contactsLoading')}</p> : null}
          {message ? <p role="alert" className="text-danger">{t(message === 'contactsError' ? 'contactsError' : 'alertFailure')}</p> : null}
        </section>
      ) : null}

      {stage === 'countdown' ? (
        <section className="grid flex-1 content-center justify-items-center gap-6" aria-live="assertive">
          <p className="text-center text-xl">{t('countdown')}</p>
          <p className="text-8xl font-semibold tabular-nums" aria-label={t('seconds').replace('{count}', String(countdown))}>{countdown}</p>
          <Button className="min-h-24 w-full max-w-md bg-danger text-2xl text-primary-contrast" onClick={cancelCountdown}>{t('cancel')}</Button>
        </section>
      ) : null}

      {stage === 'locating' ? (
        <section className="grid justify-items-center gap-4">
          <p role="status" aria-live="polite" className="text-center text-xl">{t('locating')}</p>
          <Button className="bg-background text-text" onClick={cancelCountdown}>{t('cancel')}</Button>
        </section>
      ) : null}

      {stage === 'location-error' ? (
        <section className="grid gap-4" aria-live="polite">
          <p role="alert">{t('locationError')}</p>
          <Button onClick={beginCountdown}>{t('retry')}</Button>
          <Button className="bg-background text-text" onClick={cancelCountdown}>{t('cancel')}</Button>
        </section>
      ) : null}

      {stage === 'choose' ? (
        <section className="grid gap-4" aria-labelledby="recipient-heading">
          <h2 id="recipient-heading" className="text-xl font-semibold">{t('chooseHeading')}</h2>
          <p>{t('locationReady')}</p>
          {loading ? <p role="status">{t('contactsLoading')}</p> : null}
          {contacts.length === 0 ? <p>{t('noContacts')}</p> : null}
          <fieldset className="grid gap-2">
            <legend className="font-medium">{t('safeContacts')}</legend>
            {contacts.map((contact) => (
              <label key={contact.id} className="flex min-h-control items-center gap-3 rounded-control border border-border bg-surface p-3">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(selectedKey(contact.id))}
                  onChange={() => toggleRecipient(contact.id)}
                  className="size-6 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  aria-label={t('includeContact').replace('{name}', contact.name)}
                />
                <span>{contact.name}</span>
              </label>
            ))}
          </fieldset>
          <label className="flex min-h-control items-center gap-3 rounded-control border border-border bg-surface p-3">
            <input
              type="checkbox"
              checked={includeResponder}
              onChange={(event) => setIncludeResponder(event.target.checked)}
              className="size-6 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              aria-label={`${t('responder')} (${t('simulated')})`}
            />
            <span className="flex flex-wrap items-center gap-2">
              <span>{t('responder')}</span>
              <span className="rounded-control border border-warning px-2 py-1 text-sm font-medium text-warning">{t('simulated')}</span>
            </span>
          </label>
          {message ? <p role="alert" className="text-danger">{message === 'contactsError' ? t('contactsError') : message}</p> : null}
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => void sendAlert()} disabled={selectedIds.length === 0 && !includeResponder}>{t('sendAlert')}</Button>
            <Button className="bg-background text-text" onClick={cancelCountdown}>{t('cancel')}</Button>
          </div>
        </section>
      ) : null}

      {stage === 'sending' ? <p role="status" aria-live="polite" className="text-center text-xl">{t('sending')}</p> : null}

      {stage === 'result' && alertResult ? (
        <section className="grid gap-4" aria-labelledby="result-heading" aria-live="polite">
          <h2 id="result-heading" className="text-xl font-semibold">{t('resultHeading')}</h2>
          <ul className="grid gap-2">
            {alertResult.recipients.map((recipient) => {
              const contact = contacts.find((item) => selectedKey(item.id) === selectedKey(recipient.contactId))
              const sent = recipient.state === 'sent' && recipient.simulated === true
              return (
                <li key={recipient.contactId} className="rounded-control border border-border bg-surface p-3">
                  <span className="font-medium">{contact?.name || t('safeContact')}: </span>
                  <span>{sent ? t('sentSimulation') : t('couldNotSend')}</span>
                </li>
              )
            })}
            {alertResult.responder ? (
              <li className="rounded-control border border-border bg-surface p-3">
                <span className="font-medium">{t('responderResult')}: </span>
                <span>{alertResult.responder.state === 'sent' && alertResult.responder.simulated === true ? t('sentSimulation') : t('couldNotSend')}</span>
              </li>
            ) : null}
          </ul>
          {alertResult.status === 'failed' ? <p className="text-danger">{t('couldNotSend')}</p> : null}
          {checkinSaved ? <p role="status">{t('checkinSet')}</p> : null}
          {checkinOpen && !checkinSaved ? (
            <label className="grid max-w-sm gap-2 font-medium" htmlFor="checkin-delay">
              {t('checkinPrompt')}
              <select
                id="checkin-delay"
                value={checkinMinutes}
                onChange={(event) => setCheckinMinutes(event.target.value)}
                className="min-h-control rounded-control border border-border bg-surface px-field-x focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                <option value="">{t('chooseTime')}</option>
                <option value="30">{t('thirtyMinutes')}</option>
                <option value="60">{t('oneHour')}</option>
                <option value="120">{t('twoHours')}</option>
              </select>
            </label>
          ) : null}
          {message ? <p role="alert" className="text-danger">{t('checkinError')}</p> : null}
          <div className="flex flex-wrap gap-3">
            {!checkinSaved ? (
              <Button onClick={() => checkinOpen ? void setCheckin() : setCheckinOpen(true)} disabled={checkinOpen && !checkinMinutes}>
                {checkinOpen ? t('setCheckin') : t('checkinLater')}
              </Button>
            ) : null}
            <Button className="bg-background text-text" onClick={() => { setStage('ready'); setAlertResult(null) }}>{t('done')}</Button>
          </div>
        </section>
      ) : null}

      {stage === 'sms-fallback' ? (
        <section className="grid gap-4" aria-labelledby="sms-heading">
          <h2 id="sms-heading" className="text-xl font-semibold">{t('smsHeading')}</h2>
          <p>{t('smsInfo')}</p>
          {location ? <p>{t('mapIncluded')}</p> : null}
          <ul className="grid gap-3">
            {eligibleForSms.map((contact) => (
              <li key={contact.id}>
                <p className="mb-1">{t('smsContact').replace('{name}', contact.name)}</p>
                <Button className="w-full" onClick={() => { window.location.href = smsLink(contact.phone, location) }}>
                  {t('openMessages')}
                </Button>
              </li>
            ))}
          </ul>
          {eligibleForSms.length === 0 ? <p>{t('noSmsContact')}</p> : null}
          <Button className="bg-background text-text" onClick={() => { setStage('ready'); setMessage('') }}>{t('return')}</Button>
        </section>
      ) : null}

      {stage === 'failed' ? (
        <section className="grid gap-4" aria-live="polite">
          <p role="alert" className="text-danger">{t('alertFailure')}</p>
          <Button onClick={() => setStage('choose')}>{t('retryAlert')}</Button>
          <Button className="bg-background text-text" onClick={() => { setStage('ready'); setMessage('') }}>{t('return')}</Button>
        </section>
      ) : null}
    </main>
  )
}
