import { useEffect, useRef, useState } from 'react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { BottomNav } from './components/BottomNav.jsx'
import { Button } from './components/Button.jsx'
import { Calculator } from './components/Calculator.jsx'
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
import { MeScreen } from './components/MeScreen.jsx'
import { LandingTransition } from './components/LandingTransition.jsx'
import { AuthProvider, useAuth } from './context/AuthContext.jsx'
import { translate } from './i18n/index.js'
import { ApiError, getPendingCheckins, isMockMode, respondToCheckin } from './lib/api.js'
import { quickExit } from './lib/quickExit.js'

function AppHome() {
  const { user, language, refreshMe } = useAuth()
  const [pendingDaily, setPendingDaily] = useState(null)
  const [checkinStatus, setCheckinStatus] = useState('')
  const [checkinBusy, setCheckinBusy] = useState(false)
  const [loading, setLoading] = useState(!user)
  const [loadError, setLoadError] = useState('')
  const holdTimerRef = useRef(null)
  const navigate = useNavigate()
  const t = (key) => translate(language, key)

  useEffect(() => {
    let active = true
    Promise.allSettled([refreshMe(), getPendingCheckins()])
      .then(([profileResult, pendingResult]) => {
        if (!active) return
        if (profileResult.status === 'fulfilled') {
          setLoadError('')
        } else {
          const err = profileResult.reason
          setLoadError(err instanceof ApiError && err.message ? err.message : translate('en', 'appHome.loadError'))
        }
        if (pendingResult.status === 'fulfilled') {
          const daily = (pendingResult.value || []).find((item) => item.type === 'daily') || null
          setPendingDaily(daily)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [refreshMe])

  useEffect(() => () => {
    if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current)
  }, [])

  async function handleQuickCheckin(response) {
    if (checkinBusy) return
    setCheckinBusy(true)
    setCheckinStatus('')
    try {
      if (pendingDaily?.id) {
        await respondToCheckin(pendingDaily.id, { response })
        setPendingDaily(null)
      }
      if (response === 'hard' || response === 'help') {
        navigate('/chat', { state: { checkinType: 'daily' } })
        return
      }
      setCheckinStatus(t('checkin.saved'))
    } catch {
      navigate('/checkins/daily')
    } finally {
      setCheckinBusy(false)
    }
  }

  function startSosHold() {
    if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current)
    holdTimerRef.current = window.setTimeout(() => {
      navigate('/sos')
    }, 600)
  }

  function clearSosHold() {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
  }

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-dvh w-full max-w-md bg-background px-4 pb-28 pt-5 text-text focus:outline-none">
      {user?.reminderEnabled ? (
        <Button
          className="mb-4 flex w-full flex-col items-start gap-1 rounded-card border-border bg-surface pr-28 text-left text-text"
          onClick={() => navigate('/calc')}
          aria-label={`${t('appHome.disguiseBannerTitle')}. ${t('appHome.disguiseBannerBody')}`}
        >
          <span className="text-sm font-medium text-text-muted">{t('appHome.disguiseBannerTitle')}</span>
          <span>{t('appHome.disguiseBannerBody')}</span>
        </Button>
      ) : null}

      <header className="relative overflow-hidden rounded-card bg-surface-tint p-5 pb-6">
        <div aria-hidden="true" className="pointer-events-none absolute -right-4 top-8 flex gap-2.5 opacity-90">
          <span className="h-20 w-7 rotate-12 rounded-full bg-surface" />
          <span className="mt-2 h-20 w-7 rotate-12 rounded-full bg-teal/55" />
          <span className="h-20 w-7 rotate-12 rounded-full bg-primary" />
        </div>
        <div className="relative z-10 grid max-w-[78%] gap-1 pt-2">
          <p className="text-xs font-medium text-text-muted">{t('appHome.dailyNotesTag')}</p>
          <p className="text-xs text-text-muted">{t('appHome.welcomeBack')}</p>
          <h1 className="text-2xl font-bold leading-snug text-text">
            {t('homeTitle')}
          </h1>
          <p className="text-sm text-text-muted">{t('homeIntro')}</p>
        </div>
        {loading ? <p role="status" className="mt-2 text-sm text-text-muted">{t('directory.loading')}</p> : null}
        {loadError ? <p role="alert" className="mt-2 text-sm text-danger">{loadError}</p> : null}
        {language === 'om' || language === 'ti' ? (
          <p className="mt-2 text-sm text-text-muted">{translate(language, `languageFallback.${language}`)}</p>
        ) : null}
      </header>

      <div className="grid gap-4 py-4">
        <section className="grid gap-2.5 rounded-card border border-border bg-surface p-4" aria-labelledby="home-daily-checkin-heading">
          <p className="text-xs font-medium text-text-muted">{t('dailyCheckin')}</p>
          <h2 id="home-daily-checkin-heading" className="text-lg font-bold text-text">{t('appHome.howToday')}</h2>
          <div className="grid gap-2">
            <Button
              disabled={checkinBusy}
              className="flex w-full items-center justify-start gap-3 border-0 bg-surface-warm text-left text-text"
              onClick={() => void handleQuickCheckin('ok')}
            >
              <span aria-hidden="true" className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-success-soft text-xs font-bold text-success">✓</span>
              <span>{t('checkin.okay')}</span>
            </Button>
            <Button
              disabled={checkinBusy}
              className="flex w-full items-center justify-start gap-3 border-0 bg-surface-warm text-left text-text"
              onClick={() => void handleQuickCheckin('hard')}
            >
              <span aria-hidden="true" className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-warning-soft text-xs font-bold text-warning">~</span>
              <span>{t('checkin.hardDay')}</span>
            </Button>
            <Button
              disabled={checkinBusy}
              className="flex w-full items-center justify-start gap-3 border-0 bg-surface-warm text-left text-text"
              onClick={() => void handleQuickCheckin('help')}
            >
              <span aria-hidden="true" className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-success-soft text-xs font-bold text-success">!</span>
              <span>{t('appHome.needSupport')}</span>
            </Button>
          </div>
          {checkinStatus ? <p role="status" aria-live="polite" className="text-sm font-medium text-success">{checkinStatus}</p> : null}
        </section>

        <section className="flex items-center justify-between gap-3 rounded-card border border-border bg-surface p-4" aria-labelledby="home-going-somewhere-heading">
          <div className="grid gap-0.5">
            <h2 id="home-going-somewhere-heading" className="text-base font-bold text-text">{t('appHome.goingSomewhere')}</h2>
            <p className="text-xs text-text-muted">{t('appHome.goingSomewhereHelp')}</p>
          </div>
          <Button
            className="shrink-0 rounded-full border-border bg-success-soft px-4 text-sm font-semibold text-success"
            onClick={() => navigate('/checkins/home-safe')}
          >
            {t('appHome.setUp')}
          </Button>
        </section>

        <Button
          className="min-h-14 w-full rounded-card border-danger bg-danger text-base font-bold text-primary-contrast shadow-sm"
          onPointerDown={startSosHold}
          onPointerUp={clearSosHold}
          onPointerCancel={clearSosHold}
          onPointerLeave={clearSosHold}
          onClick={() => navigate('/sos')}
          aria-label={t('appHome.sosHoldLabel')}
        >
          {t('appHome.sosHoldLabel')}
        </Button>

        <div className="grid grid-cols-2 gap-3">
          <Button
            className="flex flex-col items-start justify-center gap-0.5 rounded-card border-border bg-surface p-3.5 text-left text-text"
            onClick={() => navigate('/areas')}
          >
            <span className="text-sm font-bold">{t('areaInsightsLink')}</span>
            <span className="text-xs font-normal text-text-muted">{t('appHome.areaHint')}</span>
          </Button>
          <Button
            className="flex flex-col items-start justify-center gap-0.5 rounded-card border-border bg-surface p-3.5 text-left text-text"
            onClick={() => navigate('/services')}
          >
            <span className="text-sm font-bold">{t('browseServices')}</span>
            <span className="text-xs font-normal text-text-muted">{t('appHome.servicesHint')}</span>
          </Button>
        </div>
      </div>
    </main>
  )
}

function SkipToContentLink() {
  const { language } = useAuth()
  return (
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:inline-flex focus:min-h-control focus:items-center focus:rounded-full focus:border focus:border-primary focus:bg-surface focus:px-control-x focus:font-medium focus:text-text focus:shadow-md"
    >
      {translate(language, 'skipToContent')}
    </a>
  )
}

function RouteFocusManager() {
  const location = useLocation()
  const isFirstRender = useRef(true)

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false
      return
    }
    const main = document.getElementById('main-content')
    if (main && typeof main.focus === 'function') {
      main.focus({ preventScroll: false })
    }
  }, [location.pathname])

  return null
}

export default function App() {
  return (
    <MemoryRouter initialEntries={['/calc']}>
      <AuthProvider>
        <SkipToContentLink />
        <QuickExitControl />
        <RouteFocusManager />
        <ConnectionBanner />
        <AppNotice />
        <Routes>
          <Route path="/calc" element={<CalculatorPage />} />
          <Route path="/setup" element={<SetupPage />} />
          <Route path="/transition" element={<LandingTransition />} />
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
          <Route path="/me" element={<MeScreen />} />
          <Route path="/app" element={<AppHome />} />
          <Route path="*" element={<CalculatorPage />} />
        </Routes>
        <BottomNav />
      </AuthProvider>
    </MemoryRouter>
  )
}

function ConnectionBanner() {
  const location = useLocation()
  const { connectionStatus, language, clearConnectionError, retryConnection } = useAuth()
  const [retrying, setRetrying] = useState(false)

  if (['/calc', '/transition'].includes(location.pathname) || connectionStatus === 'connected') return null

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
            className="border-border bg-background text-text"
            disabled={retrying}
            onClick={() => {
              setRetrying(true)
              void retryConnection().finally(() => setRetrying(false))
            }}
          >
            {retrying ? translate(language, 'connection.waking') : translate(language, 'connection.retry')}
          </Button>
          <Button className="border-border bg-background text-text" onClick={clearConnectionError}>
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
  const hidden = ['/calc', '/setup', '/transition'].includes(location.pathname)

  if (hidden) return null
  const isComingSoon = language === 'om' || language === 'ti'
  const showGlobalFallback = isComingSoon && !['/onboarding', '/app', '/me'].includes(location.pathname)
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
      className="fixed right-3 top-3 z-50 rounded-full border-exit bg-exit px-4 text-sm font-bold text-exit-text shadow-sm"
      onClick={() => void quickExit()}
      aria-label={t('quickExit')}
    >
      {t('quickExit')}
    </Button>
  )
}
