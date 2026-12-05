import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { Toggle } from './Toggle.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { languages, translate } from '../i18n/index.js'
import { ApiError } from '../lib/api.js'
import { quickExit } from '../lib/quickExit.js'

export function MeScreen() {
  const navigate = useNavigate()
  const {
    user,
    refreshMe,
    updateProfile,
    largeText,
    highContrast,
    setLargeText,
    setHighContrast,
  } = useAuth()
  const [language, setLanguage] = useState(user?.language || 'en')
  const [reminderEnabled, setReminderEnabled] = useState(user?.reminderEnabled === true)
  const [reminderTime, setReminderTime] = useState(user?.reminderTime || '')
  const [loading, setLoading] = useState(!user)
  const [loadError, setLoadError] = useState('')
  const [languageError, setLanguageError] = useState('')
  const [reminderSaving, setReminderSaving] = useState(false)
  const [reminderStatus, setReminderStatus] = useState('')
  const [reminderError, setReminderError] = useState('')
  const t = (key) => translate(language, key)

  useEffect(() => {
    let active = true
    refreshMe()
      .then((profile) => {
        if (!active) return
        setLoadError('')
        if (profile.language) setLanguage(profile.language)
        setReminderEnabled(profile.reminderEnabled === true)
        setReminderTime(profile.reminderTime || '')
      })
      .catch((error) => {
        if (!active) return
        setLoadError(error instanceof ApiError && error.message ? error.message : translate('en', 'appHome.loadError'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [refreshMe])

  async function handleLanguageChange(event) {
    const previousLanguage = language
    const nextLanguage = event.target.value
    setLanguage(nextLanguage)
    setLanguageError('')
    try {
      const updated = await updateProfile({ language: nextLanguage })
      if (updated?.language) setLanguage(updated.language)
    } catch (error) {
      setLanguage(previousLanguage)
      setLanguageError(
        error instanceof ApiError && error.message ? error.message : translate(previousLanguage, 'appHome.languageSaveError'),
      )
    }
  }

  async function saveReminders(event) {
    event.preventDefault()
    setReminderStatus('')
    setReminderError('')
    if (reminderEnabled && !/^([01]\d|2[0-3]):[0-5]\d$/.test(reminderTime)) {
      setReminderError(t('onboarding.reminderRequired'))
      return
    }
    setReminderSaving(true)
    try {
      const updated = await updateProfile({
        reminderEnabled,
        reminderTime: reminderEnabled ? reminderTime : null,
      })
      setReminderEnabled(updated.reminderEnabled === true)
      setReminderTime(updated.reminderTime || '')
      setReminderStatus(t('appHome.reminderSaved'))
    } catch (error) {
      setReminderError(error instanceof ApiError && error.message ? error.message : t('appHome.reminderSaveError'))
    } finally {
      setReminderSaving(false)
    }
  }

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto grid min-h-dvh w-full max-w-md content-start gap-5 bg-background px-4 pb-28 pt-6 text-text focus:outline-none">
      <header className="grid gap-1 pr-28">
        <p className="text-sm font-medium text-text-muted">{t('nav.me')}</p>
        <h1 className="text-2xl font-semibold">{t('meScreen.title')}</h1>
        <p className="text-sm text-text-muted">{t('meScreen.subtitle')}</p>
      </header>

      {loading ? <p role="status" className="text-sm text-text-muted">{t('directory.loading')}</p> : null}
      {loadError ? <p role="alert" className="text-danger">{loadError}</p> : null}

      <section className="grid gap-3 rounded-card border border-border bg-surface p-4" aria-labelledby="me-safety-heading">
        <h2 id="me-safety-heading" className="text-lg font-semibold">{t('appHome.sections.safety')}</h2>
        <Button className="w-full justify-start border-border bg-surface-warm text-left text-text" onClick={() => navigate('/sos')}>
          {t('meScreen.sosStatusLink')}
        </Button>
        <Button className="w-full justify-start border-border bg-surface-warm text-left text-text" onClick={() => navigate('/contacts')}>
          {t('contactsAndEscalationLink')}
        </Button>
        <Button className="w-full justify-start border-border bg-surface-warm text-left text-text" onClick={() => navigate('/consents')}>
          {t('myConsents')}
        </Button>
        <Button className="w-full justify-start border-border bg-surface-warm text-left text-text" onClick={() => navigate('/report')}>
          {t('optionalReport')}
        </Button>
      </section>

      <section className="grid gap-3 rounded-card border border-border bg-surface p-4" aria-labelledby="me-tools-heading">
        <h2 id="me-tools-heading" className="text-lg font-semibold">{t('appHome.sections.services')}</h2>
        <Button className="w-full justify-start border-border bg-surface-warm text-left text-text" onClick={() => navigate('/areas')}>
          {t('areaInsightsLink')}
        </Button>
        <Button className="w-full justify-start border-border bg-surface-warm text-left text-text" onClick={() => navigate('/phone')}>
          {t('phoneSimulatorLink')}
        </Button>
        <Button className="w-full justify-start border-border bg-surface-warm text-left text-text" onClick={() => navigate('/dashboard')}>
          {t('providerDashboardLink')}
        </Button>
      </section>

      <form className="grid gap-3 rounded-card border border-border bg-surface p-4" onSubmit={(event) => void saveReminders(event)}>
        <h2 className="text-lg font-semibold">{t('appHome.remindersTitle')}</h2>
        <Toggle
          id="me-daily-reminder"
          label={t('onboarding.dailyReminders')}
          checked={reminderEnabled}
          onChange={(event) => {
            setReminderEnabled(event.target.checked)
            setReminderStatus('')
            setReminderError('')
          }}
          onText={t('on')}
          offText={t('off')}
        />
        <p className="text-sm text-text-muted">{t('onboarding.reminderCost')}</p>
        {reminderEnabled ? (
          <label className="grid w-full max-w-xs gap-2 font-medium" htmlFor="me-reminder-time">
            {t('onboarding.reminderTime')}
            <input
              id="me-reminder-time"
              type="time"
              value={reminderTime}
              onChange={(event) => setReminderTime(event.target.value)}
              required
              className="min-h-control rounded-control border border-border bg-background px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            />
          </label>
        ) : null}
        {reminderError ? <p role="alert" className="text-danger">{reminderError}</p> : null}
        {reminderStatus ? <p role="status" aria-live="polite" className="text-success">{reminderStatus}</p> : null}
        <Button type="submit" className="w-fit rounded-full" disabled={reminderSaving}>
          {reminderSaving ? t('appHome.savingReminders') : t('appHome.saveReminders')}
        </Button>
      </form>

      <section className="grid gap-3 rounded-card border border-border bg-surface p-4" aria-labelledby="me-a11y-heading">
        <h2 id="me-a11y-heading" className="text-lg font-semibold">{t('appHome.sections.accessibility')}</h2>
        <div className="grid gap-1">
          <Toggle
            id="pref-large-text"
            label={t('appHome.largeText')}
            checked={largeText}
            onChange={(event) => setLargeText(event.target.checked)}
            onText={t('on')}
            offText={t('off')}
          />
          <p className="pl-10 text-sm text-text-muted">{t('appHome.largeTextHelp')}</p>
        </div>
        <div className="grid gap-1">
          <Toggle
            id="pref-high-contrast"
            label={t('appHome.highContrast')}
            checked={highContrast}
            onChange={(event) => setHighContrast(event.target.checked)}
            onText={t('on')}
            offText={t('off')}
          />
          <p className="pl-10 text-sm text-text-muted">{t('appHome.highContrastHelp')}</p>
        </div>
      </section>

      <section className="grid gap-4 rounded-card border border-border bg-surface p-4" aria-labelledby="me-privacy-heading">
        <h2 id="me-privacy-heading" className="text-lg font-semibold">{t('appHome.sections.devicePrivacy')}</h2>
        <label className="grid gap-2 font-medium" htmlFor="me-language">
          {t('language')}
          <select
            id="me-language"
            className="min-h-control rounded-control border border-border bg-background px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            value={language}
            onChange={(event) => void handleLanguageChange(event)}
          >
            {languages.map(({ code, complete }) => (
              <option key={code} value={code}>
                {translate(language, `languages.${code}`)}
                {complete ? '' : ` — ${t('comingSoon')}`}
              </option>
            ))}
          </select>
        </label>
        {languageError ? <p role="alert" className="text-danger">{languageError}</p> : null}

        <div className="grid gap-2 rounded-control border border-border bg-surface-warm p-3">
          <h3 className="font-semibold">{t('quickExit')}</h3>
          <p className="text-sm text-text-muted">{t('meScreen.quickExitIntro')}</p>
          <ul className="grid gap-1.5 text-sm">
            {['clearMemory', 'returnCalc', 'noBack', 'noHistory'].map((itemKey) => (
              <li key={itemKey} className="flex items-start gap-2">
                <span aria-hidden="true" className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-success-soft text-xs font-bold text-success">✓</span>
                <span>{t(`meScreen.quickExitPoints.${itemKey}`)}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-text-muted">{t('meScreen.quickExitNote')}</p>
        </div>

        <div className="grid gap-2 border-t border-border pt-3">
          <Button
            className="w-full rounded-full border-danger bg-surface text-danger"
            onClick={() => void quickExit({ clearAccount: true })}
          >
            {t('appHome.forgetDevice')}
          </Button>
          <p className="text-sm text-text-muted">{t('appHome.forgetDeviceHelp')}</p>
        </div>
      </section>

      <Button className="sr-only focus:not-sr-only" onClick={() => navigate('/demo')}>{t('openDemo')}</Button>
    </main>
  )
}
