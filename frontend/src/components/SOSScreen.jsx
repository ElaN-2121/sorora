import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import {
  ApiError,
  cancelAlert,
  createAlert,
  createHomeSafeCheckin,
  getAlerts,
  getContacts,
} from '../lib/api.js'
import { translate } from '../i18n/index.js'
import { vibrate } from '../lib/vibrate.js'
import { useShake } from '../hooks/useShake.js'

const COUNTDOWN_SECONDS = 5
const selectedKey = (id) => String(id)

function formatAlertDate(value, language) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(language === 'am' ? 'am-ET' : 'en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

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
  const { language, user, refreshMe } = useAuth()
  const [stage, setStage] = useState('ready')
  const [countdown, setCountdown] = useState(null)
  const [contacts, setContacts] = useState([])
  const [alertHistory, setAlertHistory] = useState([])
  const [historyLoading, setHistoryLoading] = useState(true)
  const [historyError, setHistoryError] = useState('')
  const [selectedIds, setSelectedIds] = useState([])
  const [includeResponder, setIncludeResponder] = useState(false)
  const [location, setLocation] = useState(null)
  const [alertResult, setAlertResult] = useState(null)
  const [cancelling, setCancelling] = useState(false)
  const [message, setMessage] = useState('')
  const [errorDetail, setErrorDetail] = useState('')
  const [checkinOpen, setCheckinOpen] = useState(false)
  const [checkinMinutes, setCheckinMinutes] = useState('')
  const [checkinSaved, setCheckinSaved] = useState(false)
  const [loading, setLoading] = useState(true)
  const requestId = useRef(0)
  const t = (key) => translate(language, `sosScreen.${key}`)
  const offlineSmsFallback = user?.offlineSmsFallback === true

  useEffect(() => {
    let active = true
    Promise.allSettled([getContacts(), refreshMe()]).then(([contactsResult]) => {
      if (!active) return
      if (contactsResult.status === 'fulfilled') {
        setContacts(
          contactsResult.value.filter(
            (contact) => contact.status === 'accepted' && contact.muted !== true,
          ),
        )
      } else {
        const err = contactsResult.reason
        setMessage('contactsError')
        if (err instanceof ApiError && err.message) setErrorDetail(err.message)
      }
      setLoading(false)
    })
    return () => { active = false }
  }, [refreshMe])

  useEffect(() => {
    let active = true
    getAlerts()
      .then((alerts) => {
        if (active) {
          setAlertHistory(alerts)
          setHistoryError('')
        }
      })
      .catch(() => {
        if (active) setHistoryError(translate(language, 'sosScreen.historyError'))
      })
      .finally(() => {
        if (active) setHistoryLoading(false)
      })
    return () => { active = false }
  }, [language])

  async function refreshAlertHistory() {
    setHistoryLoading(true)
    setHistoryError('')
    try {
      setAlertHistory(await getAlerts())
    } catch (error) {
      setHistoryError(error instanceof ApiError && error.message ? error.message : t('historyError'))
    } finally {
      setHistoryLoading(false)
    }
  }

  function keepAlertInHistory(alert) {
    if (!alert?.id) return
    setAlertHistory((current) => [alert, ...current.filter((item) => item.id !== alert.id)].slice(0, 20))
  }

  function startLocating() {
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
  }

  function beginCountdown() {
    setMessage('')
    setErrorDetail('')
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
    const timer = window.setTimeout(() => {
      if (countdown <= 1) {
        startLocating()
      } else {
        setCountdown((value) => (value == null ? null : value - 1))
      }
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [countdown, stage])

  function cancelCountdown() {
    requestId.current += 1
    setCountdown(null)
    setStage('ready')
    setMessage('')
    setErrorDetail('')
    vibrate(0)
  }

  function continueWithoutLocation() {
    setLocation(null)
    setMessage('')
    setErrorDetail('')
    setStage('choose')
  }

  function toggleRecipient(id) {
    const key = selectedKey(id)
    setSelectedIds((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key])
  }

  async function sendAlert() {
    if (selectedIds.length === 0 && !includeResponder) return
    setStage('sending')
    setMessage('')
    setErrorDetail('')
    try {
      const result = await createAlert({
        location,
        recipientIds: selectedIds,
        includeResponder,
      })
      setAlertResult(result)
      keepAlertInHistory(result)
      setStage('result')
      vibrate(result.status === 'sent' ? [80, 50, 80] : [300, 100, 300])
    } catch (error) {
      const networkFailure = error instanceof ApiError
        ? error.isConnectionError || error.code === 'NETWORK' || error.status === 0
        : error?.name === 'AbortError' || error?.name === 'TimeoutError'
      if (error instanceof ApiError && error.message) setErrorDetail(error.message)
      if (networkFailure && offlineSmsFallback) {
        setStage('sms-fallback')
      } else {
        setMessage('alertFailure')
        setStage('failed')
      }
      vibrate([300, 100, 300])
    }
  }

  async function handleCancelAlert() {
    if (!alertResult?.id || cancelling) return
    setCancelling(true)
    setMessage('')
    setErrorDetail('')
    try {
      const updated = await cancelAlert(alertResult.id)
      setAlertResult(updated)
      keepAlertInHistory(updated)
    } catch (error) {
      setMessage('cancelAlertError')
      if (error instanceof ApiError && error.message) setErrorDetail(error.message)
    } finally {
      setCancelling(false)
    }
  }

  async function setCheckin() {
    if (!checkinMinutes) return
    setMessage('')
    setErrorDetail('')
    try {
      await createHomeSafeCheckin({ dueInMinutes: Number(checkinMinutes) })
      setCheckinSaved(true)
      setCheckinOpen(false)
    } catch (error) {
      setMessage('checkinError')
      if (error instanceof ApiError && error.message) setErrorDetail(error.message)
    }
  }

  const eligibleForSms = contacts.filter((contact) => selectedIds.includes(selectedKey(contact.id)))
  const failedOrAllSmsContacts = alertResult?.status === 'partial'
    ? eligibleForSms.filter((contact) => {
        const entry = (alertResult.recipients || []).find(
          (recipient) => selectedKey(recipient.contactId) === selectedKey(contact.id),
        )
        return !entry || entry.state !== 'sent'
      })
    : eligibleForSms
  const smsFallbackContacts = failedOrAllSmsContacts.length > 0 ? failedOrAllSmsContacts : eligibleForSms

  const shakeStatus = shake.permission === 'denied'
    ? t('shakeDenied')
    : shake.permission === 'unsupported'
      ? t('shakeUnsupported')
      : ''

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-4 bg-background px-4 py-5 text-text sm:px-6 sm:py-8">
      <header className="flex flex-wrap items-center gap-3 pr-32 sm:pr-36 lg:pr-0">
        <Button className="w-fit shrink-0 bg-background text-text" onClick={() => navigate('/app')} aria-label={t('back')}>{t('back')}</Button>
        <div className="grid min-w-0 gap-0.5">
          <p className="text-sm font-medium text-text-muted">{t('heading')}</p>
          <h1 className="text-2xl font-semibold">SOS</h1>
        </div>
      </header>

      {stage === 'ready' ? (
        <section className="grid gap-4" aria-labelledby="sos-help-heading">
          <p id="sos-help-heading" className="text-base text-text-muted">{t('readyHint')}</p>
          <Button
            className="min-h-24 w-full rounded-card bg-danger text-2xl font-semibold text-primary-contrast"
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
          {message ? <p role="alert" className="text-danger">{errorDetail || t(message === 'contactsError' ? 'contactsError' : 'alertFailure')}</p> : null}
        </section>
      ) : null}

      {stage === 'ready' ? (
        <section className="grid gap-3 rounded-card border border-border bg-surface p-4" aria-labelledby="sos-history-heading">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="sos-history-heading" className="text-lg font-semibold">{t('historyTitle')}</h2>
            <Button className="bg-background text-text" onClick={() => void refreshAlertHistory()} disabled={historyLoading}>
              {historyLoading ? t('historyLoading') : t('refreshHistory')}
            </Button>
          </div>
          <p className="text-sm text-text-muted">{t('historyHelp')}</p>
          <p className="text-sm text-warning">{t('historySimulationNote')}</p>
          <Button className="w-fit bg-background text-text" onClick={() => navigate('/phone')}>
            {t('trySimulatedReply')}
          </Button>
          {historyError ? <p role="alert" className="text-danger">{historyError}</p> : null}
          {!historyLoading && alertHistory.length === 0 ? <p>{t('historyEmpty')}</p> : null}
          <ul className="grid gap-3">
            {alertHistory.map((alert) => (
              <li key={alert.id} className="grid gap-2 rounded-control border border-border bg-background p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold">{t(`historyStatus.${alert.status}`)}</span>
                  {alert.createdAt ? <time className="text-sm text-text-muted" dateTime={alert.createdAt}>{formatAlertDate(alert.createdAt, language)}</time> : null}
                </div>
                {alert.recipients?.length ? (
                  <ul className="grid gap-2">
                    {alert.recipients.map((recipient) => {
                      const contact = contacts.find((item) => selectedKey(item.id) === selectedKey(recipient.contactId))
                      const replyStatus = recipient.state !== 'sent'
                        ? t('replyUnavailable')
                        : recipient.replyState === 'answered'
                          ? recipient.replySimulated === true ? t('replyReceivedSimulation') : t('replyReceived')
                          : t('replyWaiting')
                      return (
                        <li key={recipient.contactId} className="grid gap-1 border-t border-border pt-2">
                          <span className="font-medium">{contact?.name || t('safeContact')}</span>
                          <span className={recipient.state === 'sent' ? 'text-text' : 'text-danger'}>
                            {recipient.state === 'sent' && recipient.simulated === true ? t('sentSimulation') : t('couldNotSend')}
                          </span>
                          <span className="text-sm text-text-muted">{replyStatus}</span>
                        </li>
                      )
                    })}
                  </ul>
                ) : null}
                {alert.responder ? (
                  <div className="grid gap-1 border-t border-border pt-2">
                    <span className="font-medium">{t('responder')}</span>
                    <span className={alert.responder.state === 'sent' ? 'text-text' : 'text-danger'}>
                      {alert.responder.state === 'sent' && alert.responder.simulated === true ? t('sentSimulation') : t('couldNotSend')}
                    </span>
                    <span className="text-sm text-text-muted">{t('responderNoReply')}</span>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {stage === 'countdown' ? (
        <section className="mx-auto grid w-full max-w-xl content-start justify-items-center gap-5 rounded-card border border-border bg-surface p-4 sm:gap-6 sm:p-6 lg:p-8" aria-labelledby="sos-countdown-heading">
          <p id="sos-countdown-heading" className="text-center text-lg font-medium">{t('countdown')}</p>
          <div className="grid size-36 place-items-center rounded-full border-4 border-danger bg-background sm:size-40">
            <p
              role="timer"
              aria-live="polite"
              aria-atomic="true"
              className="text-6xl font-semibold tabular-nums text-text sm:text-7xl"
              aria-label={t('seconds').replace('{count}', String(countdown))}
            >
              {countdown}
            </p>
          </div>
          <Button className="min-h-16 w-full bg-danger text-lg text-primary-contrast sm:text-xl" onClick={cancelCountdown}>
            {t('cancel')}
          </Button>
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
          <Button className="bg-background text-text" onClick={continueWithoutLocation}>{t('continueWithoutLocation')}</Button>
          <Button className="bg-background text-text" onClick={cancelCountdown}>{t('cancel')}</Button>
        </section>
      ) : null}

      {stage === 'choose' ? (
        <section className="grid gap-4" aria-labelledby="recipient-heading">
          <h2 id="recipient-heading" className="text-xl font-semibold">{t('chooseHeading')}</h2>
          <p>{location ? t('locationReady') : t('locationOmitted')}</p>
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
          {message ? <p role="alert" className="text-danger">{errorDetail || (message === 'contactsError' ? t('contactsError') : message)}</p> : null}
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

          {alertResult.status === 'sent' ? (
            <p role="status" className="rounded-control border border-warning bg-surface p-3 font-medium">
              {t('sentSimulation')}
            </p>
          ) : null}

          {alertResult.status === 'cancelled' ? (
            <p role="status" className="rounded-control border border-border bg-surface p-3 font-medium">
              {t('alertCancelled')}
            </p>
          ) : null}

          {alertResult.status === 'partial' || alertResult.status === 'failed' ? (
            <p role="alert" className="rounded-control border border-danger bg-surface p-3 font-medium text-danger">
              {t('couldNotSend')} — {alertResult.status === 'partial' ? t('partialNotice') : t('failedNotice')}
            </p>
          ) : null}

          <ul className="grid gap-2">
            {(alertResult.recipients || []).map((recipient) => {
              const contact = contacts.find((item) => selectedKey(item.id) === selectedKey(recipient.contactId))
              const sent = recipient.state === 'sent' && recipient.simulated === true && alertResult.status !== 'cancelled'
              return (
                <li key={recipient.contactId} className="rounded-control border border-border bg-surface p-3">
                  <span className="font-medium">{contact?.name || t('safeContact')}: </span>
                  <span className={sent ? 'text-text' : 'text-danger'}>
                    {sent ? t('sentSimulation') : t('couldNotSend')}
                  </span>
                </li>
              )
            })}
            {alertResult.responder ? (
              <li className="rounded-control border border-border bg-surface p-3">
                <span className="font-medium">{t('responderResult')}: </span>
                <span className={alertResult.responder.state === 'sent' && alertResult.responder.simulated === true && alertResult.status !== 'cancelled' ? 'text-text' : 'text-danger'}>
                  {alertResult.responder.state === 'sent' && alertResult.responder.simulated === true && alertResult.status !== 'cancelled'
                    ? t('sentSimulation')
                    : t('couldNotSend')}
                </span>
              </li>
            ) : null}
          </ul>

          {(alertResult.status === 'partial' || alertResult.status === 'failed') ? (
            <section className="grid gap-3 rounded-card border border-border bg-surface p-4" aria-labelledby="sms-fallback-heading">
              <h3 id="sms-fallback-heading" className="text-lg font-semibold">{t('smsHeading')}</h3>
              <p>{t('smsInfo')}</p>
              {location ? <p>{t('mapIncluded')}</p> : null}
              {smsFallbackContacts.length > 0 ? (
                <ul className="grid gap-3">
                  {smsFallbackContacts.map((contact) => (
                    <li key={contact.id}>
                      <p className="mb-1">{t('smsContact').replace('{name}', contact.name)}</p>
                      <a
                        href={smsLink(contact.phone, location)}
                        className="inline-flex min-h-control w-full items-center justify-center rounded-control border border-primary bg-primary px-control-x py-control-y font-medium text-primary-contrast focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                      >
                        {t('openMessages')}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{t('noSmsContact')}</p>
              )}
            </section>
          ) : null}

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
          {message ? <p role="alert" className="text-danger">{errorDetail || t(message)}</p> : null}
          <div className="flex flex-wrap gap-3">
            {alertResult.status !== 'cancelled' ? (
              <Button
                className="border-danger bg-background text-danger"
                disabled={cancelling}
                onClick={() => void handleCancelAlert()}
              >
                {cancelling ? t('cancellingAlert') : t('cancelAlert')}
              </Button>
            ) : null}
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
                <a
                  href={smsLink(contact.phone, location)}
                  className="inline-flex min-h-control w-full items-center justify-center rounded-control border border-primary bg-primary px-control-x py-control-y font-medium text-primary-contrast focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  {t('openMessages')}
                </a>
              </li>
            ))}
          </ul>
          {eligibleForSms.length === 0 ? <p>{t('noSmsContact')}</p> : null}
          <Button className="bg-background text-text" onClick={() => { setStage('ready'); setMessage(''); setErrorDetail('') }}>{t('return')}</Button>
        </section>
      ) : null}

      {stage === 'failed' ? (
        <section className="grid gap-4" aria-live="polite">
          <p role="alert" className="text-danger">{errorDetail || t('alertFailure')}</p>
          {eligibleForSms.length > 0 ? (
            <Button className="bg-background text-text" onClick={() => setStage('sms-fallback')}>{t('openSmsFallback')}</Button>
          ) : null}
          <Button onClick={() => setStage('choose')}>{t('retryAlert')}</Button>
          <Button className="bg-background text-text" onClick={() => { setStage('ready'); setMessage(''); setErrorDetail('') }}>{t('return')}</Button>
        </section>
      ) : null}
    </main>
  )
}
