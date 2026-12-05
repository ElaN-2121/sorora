import { useEffect, useState } from 'react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Button } from './components/Button.jsx'
import { Calculator } from './components/Calculator.jsx'
import { Input } from './components/Input.jsx'
import { Onboarding } from './components/Onboarding.jsx'
import { SOSScreen } from './components/SOSScreen.jsx'
import { CheckinScreen } from './components/CheckinScreen.jsx'
import { ChatScreen } from './components/ChatScreen.jsx'
import { TrustedContactsScreen } from './components/DirectoryScreens.jsx'
import { ServicesDirectory } from './components/ServicesDirectory.jsx'
import { ServiceDetail } from './components/ServiceDetail.jsx'
import { ReferralFlow } from './components/ReferralFlow.jsx'
import { MyConsents } from './components/MyConsents.jsx'
import { ReportScreen } from './components/ReportScreen.jsx'
import { PhoneSimulator } from './components/PhoneSimulator.jsx'
import { AreaInsights } from './components/AreaInsights.jsx'
import { ProviderDashboard } from './components/ProviderDashboard.jsx'
import { DemoPanel } from './components/DemoPanel.jsx'
import { SetupPage } from './components/SetupPage.jsx'
import { Toggle } from './components/Toggle.jsx'
import { AuthProvider, useAuth } from './context/AuthContext.jsx'
import { languages, translate } from './i18n/index.js'
import { ApiError, isMockMode } from './lib/api.js'
import { quickExit } from './lib/quickExit.js'

function AppHome() {
  const { user, refreshMe, updateProfile } = useAuth()
  const [language, setLanguage] = useState(user?.language || 'en')
  const [reminderEnabled, setReminderEnabled] = useState(user?.reminderEnabled === true)
  const [reminderTime, setReminderTime] = useState(user?.reminderTime || '')
  const [loading, setLoading] = useState(!user)
  const [loadError, setLoadError] = useState('')
  const [languageError, setLanguageError] = useState('')
  const [reminderSaving, setReminderSaving] = useState(false)
  const [reminderStatus, setReminderStatus] = useState('')
  const [reminderError, setReminderError] = useState('')
  const navigate = useNavigate()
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
    <main className="mx-auto min-h-dvh w-full max-w-3xl bg-background px-4 pb-28 pt-6 text-text sm:px-6 sm:py-8">
      {user?.reminderEnabled ? (
        <Button
          className="mb-4 flex w-full flex-col items-start gap-1 rounded-card border-border bg-surface-mint pr-28 text-left text-text"
          onClick={() => navigate('/calc')}
          aria-label="Calculator. Your daily tip is ready. Open calculator."
        >
          <span className="text-sm font-medium text-text-muted">Calculator</span>
          <span>Your daily tip is ready</span>
        </Button>
      ) : null}
      <header className="relative isolate grid min-h-52 gap-4 overflow-hidden rounded-card border border-border bg-surface-lavender p-5 sm:min-h-60 sm:p-7">
        <img
          src="/sora_landing_animation.svg"
          width="390"
          height="844"
          alt=""
          aria-hidden="true"
          className="absolute right-3 top-3 z-0 h-24 w-24 rounded-card object-cover object-[50%_35%] opacity-90 sm:right-6 sm:top-6 sm:h-28 sm:w-28"
        />
        <div className="relative z-10 grid max-w-xl content-center gap-2 pr-24 sm:pr-32">
          <p className="text-sm font-medium text-text-muted">{t('appName')}</p>
          <h1 className="text-2xl font-semibold leading-tight text-text sm:text-3xl">{t('homeTitle')}</h1>
          <p className="max-w-prose text-text-muted">{t('homeIntro')}</p>
        </div>
        {loading ? <p role="status" className="text-sm text-text-muted">{t('directory.loading')}</p> : null}
        {loadError ? <p role="alert" className="text-danger">{loadError}</p> : null}
        {language === 'om' || language === 'ti' ? <p className="text-sm text-text-muted">{translate(language, `languageFallback.${language}`)}</p> : null}
        <label className="grid w-full max-w-sm gap-2 text-sm font-medium text-text" htmlFor="language">
          {t('language')}
          <select
            id="language"
            className="min-h-control w-full rounded-control border border-border bg-surface px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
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
      </header>

      <section className="grid gap-4 py-6" aria-label={t('homeTitle')}>
        <article className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:p-5">
          <div className="grid gap-1">
            <p className="text-sm font-medium text-text-muted">{t('dailyCheckin')}</p>
            <h2 className="text-xl font-semibold text-text">{t('homeTitle')}</h2>
          </div>
          <Button className="w-full justify-start border-border bg-surface-mint text-left text-text" onClick={() => navigate('/checkins/daily')}>{t('dailyCheckin')}</Button>
        </article>

        <article className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:p-5">
          <div className="grid gap-1">
            <h2 className="text-lg font-semibold text-text">{t('homeSafeQuestion')}</h2>
            <p className="text-sm text-text-muted">{t('homeSafe')}</p>
          </div>
          <Button className="w-full border-border bg-background text-text" onClick={() => navigate('/checkins/home-safe')}>{t('homeSafeQuestion')}</Button>
        </article>

        <article className="grid gap-3 rounded-card border border-danger bg-surface p-4 sm:p-5">
          <h2 className="text-xl font-semibold text-text">{t('sos')}</h2>
          <Button className="w-full border-danger bg-danger text-primary-contrast" onClick={() => navigate('/sos')}>{t('sos')}</Button>
        </article>

        <article className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:p-5">
          <h2 className="text-lg font-semibold text-text">{t('homeIntro')}</h2>
          <Button className="w-full" onClick={() => navigate('/services')}>{t('browseServices')}</Button>
          <Button className="w-full border-border bg-background text-text" onClick={() => navigate('/chat')}>{t('talkSora')}</Button>
        </article>

        <details className="rounded-card border border-border bg-surface p-4 sm:p-5">
          <summary className="min-h-control cursor-pointer content-center font-semibold text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
            {t('contactsAndEscalationLink')}
          </summary>
          <div className="mt-3 grid gap-3">
            <Button className="w-full border-border bg-background text-text" onClick={() => navigate('/contacts')}>{t('contactsAndEscalationLink')}</Button>
            <Button className="w-full border-border bg-background text-text" onClick={() => navigate('/consents')}>{t('myConsents')}</Button>
            <Button className="w-full border-border bg-background text-text" onClick={() => navigate('/report')}>{t('optionalReport')}</Button>
            <Button className="w-full border-border bg-background text-text" onClick={() => navigate('/phone')}>{t('phoneSimulatorLink')}</Button>
            <Button className="w-full border-border bg-background text-text" onClick={() => navigate('/areas')}>{t('areaInsightsLink')}</Button>
            <Button className="w-full border-border bg-background text-text" onClick={() => navigate('/dashboard')}>{t('providerDashboardLink')}</Button>
          </div>
        </details>

        <article className="grid gap-2 rounded-card border border-border bg-surface p-4 sm:p-5">
          <h2 className="text-lg font-semibold text-text">{t('helpNumbers')}</h2>
          <p className="text-text-muted">{t('helpNumbers')}</p>
        </article>
        <article className="grid gap-2 rounded-card border border-border bg-surface p-4 sm:p-5">
          <h2 className="text-lg font-semibold text-text">{t('consent')}</h2>
          <p className="text-text-muted">{t('consent')}</p>
        </article>
        <form className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:p-5" onSubmit={(event) => void saveReminders(event)}>
          <h2 className="text-lg font-semibold text-text">{t('appHome.remindersTitle')}</h2>
          <Toggle
            id="home-daily-reminder"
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
            <label className="grid w-full max-w-xs gap-2 font-medium text-text" htmlFor="home-reminder-time">
              {t('onboarding.reminderTime')}
              <input
                id="home-reminder-time"
                type="time"
                value={reminderTime}
                onChange={(event) => setReminderTime(event.target.value)}
                required
                className="min-h-control rounded-control border border-border bg-background px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              />
            </label>
          ) : null}
          {reminderError ? <p role="alert" className="text-danger">{reminderError}</p> : null}
          {reminderStatus ? <p role="status" aria-live="polite">{reminderStatus}</p> : null}
          <Button type="submit" className="w-fit" disabled={reminderSaving}>
            {reminderSaving ? t('appHome.savingReminders') : t('appHome.saveReminders')}
          </Button>
        </form>
        <article className="grid gap-2 rounded-card border border-border bg-surface p-4 sm:p-5">
          <h2 className="text-lg font-semibold text-text">{t('homeSafe')}</h2>
          <Input id="checkin-note" label={t('homeSafe')} />
        </article>
        <Button className="w-full border-border bg-surface text-text" onClick={() => navigate('/calc')}>
          Calculator
        </Button>
        <Button className="sr-only focus:not-sr-only" onClick={() => navigate('/demo')}>{t('openDemo')}</Button>
      </section>

      <nav aria-label={t('appName')} className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface px-2 pb-[env(safe-area-inset-bottom)] shadow-lg">
        <div className="mx-auto grid min-h-16 w-full max-w-3xl grid-cols-4 gap-1">
          <Button aria-current="page" className="grid h-auto min-h-control min-w-0 content-center justify-items-center gap-0 border-0 bg-surface text-xs text-primary shadow-none">
            <span aria-hidden="true" className="text-lg leading-tight">⌂</span>{t('appName')}
          </Button>
          <Button className="grid h-auto min-h-control min-w-0 content-center justify-items-center gap-0 border-0 bg-surface text-xs text-text-muted shadow-none" onClick={() => navigate('/services')}>
            <span aria-hidden="true" className="text-lg leading-tight">◈</span>{t('browseServices')}
          </Button>
          <Button className="grid h-auto min-h-control min-w-0 content-center justify-items-center gap-0 border-0 bg-surface text-xs text-text-muted shadow-none" onClick={() => navigate('/chat')}>
            <span aria-hidden="true" className="text-lg leading-tight">●</span>{t('talkSora')}
          </Button>
          <Button className="grid h-auto min-h-control min-w-0 content-center justify-items-center gap-0 border-0 bg-surface text-xs text-text-muted shadow-none" onClick={() => navigate('/consents')}>
            <span aria-hidden="true" className="text-lg leading-tight">○</span>{t('myConsents')}
          </Button>
        </div>
      </nav>
    </main>
  )
}

export default function App() {
  return (
    <MemoryRouter initialEntries={['/calc']}>
      <AuthProvider>
        <ConnectionBanner />
        <AppNotice />
        <Routes>
          <Route path="/calc" element={<CalculatorPage />} />
          <Route path="/setup" element={<SetupPage />} />
          <Route path="/onboarding" element={<Onboarding />} />
          <Route path="/sos" element={<SOSScreen />} />
          <Route path="/checkins/daily" element={<CheckinScreen type="daily" />} />
          <Route path="/checkins/home-safe" element={<CheckinScreen type="home-safe" />} />
          <Route path="/chat" element={<ChatScreen />} />
          <Route path="/services" element={<ServicesDirectory />} />
          <Route path="/services/:serviceId" element={<ServiceDetail />} />
          <Route path="/services/:serviceId/referral" element={<ReferralFlow />} />
          <Route path="/consents" element={<MyConsents />} />
          <Route path="/report" element={<ReportScreen />} />
          <Route path="/phone" element={<PhoneSimulator />} />
          <Route path="/areas" element={<AreaInsights />} />
          <Route path="/dashboard" element={<ProviderDashboard />} />
          <Route path="/demo" element={<DemoPanel />} />
          <Route path="/contacts" element={<TrustedContactsScreen />} />
          <Route path="/app" element={<AppHome />} />
          <Route path="*" element={<CalculatorPage />} />
        </Routes>
        <QuickExitControl />
      </AuthProvider>
    </MemoryRouter>
  )
}

function ConnectionBanner() {
  const location = useLocation()
  const { connectionStatus, language, clearConnectionError, retryConnection } = useAuth()
  const [retrying, setRetrying] = useState(false)

  // Calculator has its own neutral inline banner to avoid cluttering the disguise layout.
  if (location.pathname === '/calc' || connectionStatus === 'connected') return null

  const isWaking = connectionStatus === 'waking'
  return (
    <aside
      role={isWaking ? 'status' : 'alert'}
      aria-live="polite"
      className={`flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 text-sm ${
        isWaking ? 'border-border bg-surface text-text' : 'border-danger bg-surface text-danger'
      }`}
    >
      <span>
        {isWaking
          ? translate(language, 'connection.waking')
          : translate(language, 'connection.failed')}
      </span>
      {!isWaking ? (
        <div className="flex flex-wrap gap-2">
          <Button
            className="bg-background text-text"
            disabled={retrying}
            onClick={() => {
              setRetrying(true)
              void retryConnection().finally(() => setRetrying(false))
            }}
          >
            {retrying ? translate(language, 'connection.waking') : translate(language, 'connection.retry')}
          </Button>
          <Button className="bg-background text-text" onClick={clearConnectionError}>
            {translate(language, 'connection.dismiss')}
          </Button>
        </div>
      ) : null}
    </aside>
  )
}

function AppNotice() {
  const location = useLocation()
  const { language } = useAuth()
  const hidden = ['/calc', '/setup'].includes(location.pathname)

  if (hidden) return null
  const isComingSoon = language === 'om' || language === 'ti'
  const showGlobalFallback = isComingSoon && !['/onboarding', '/app'].includes(location.pathname)
  if (!isMockMode() && !showGlobalFallback) return null
  return (
    <aside className="grid gap-1 border-b border-border bg-surface px-4 py-2 text-sm text-text">
      {isMockMode() ? <p className="font-semibold">{translate(language, 'simulationLabel')}</p> : null}
      {showGlobalFallback ? <p>{translate(language, `languageFallback.${language}`)}</p> : null}
    </aside>
  )
}

function CalculatorPage() {
  const navigate = useNavigate()
  return <Calculator onSetup={() => navigate('/setup')} />
}

function QuickExitControl() {
  const location = useLocation()
  const { language } = useAuth()
  const t = (key) => translate(language, key)
  const hidden = ['/calc', '/setup', '/onboarding'].includes(location.pathname)

  if (hidden) return null
  return (
    <Button
      className="fixed right-3 top-3 z-50 w-24 whitespace-normal text-center text-sm bg-primary text-primary-contrast shadow-md"
      onClick={() => void quickExit()}
      aria-label={t('quickExit')}
    >
      {t('quickExit')}
    </Button>
  )
}
