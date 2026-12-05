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
import { languages, translate } from './i18n/index.js'
import { getMe, isMockMode, updateMe } from './lib/api.js'
import { quickExit } from './lib/quickExit.js'

function AppHome() {
  const [language, setLanguage] = useState('en')
  const [reminderEnabled, setReminderEnabled] = useState(false)
  const navigate = useNavigate()
  const t = (key) => translate(language, key)

  useEffect(() => {
    let active = true
    getMe().then((user) => {
      if (active && user.language) setLanguage(user.language)
      if (active) setReminderEnabled(user.reminderEnabled === true)
    }).catch(() => {})
    return () => { active = false }
  }, [])

  return (
    <main className="mx-auto min-h-dvh w-full max-w-3xl bg-background px-4 py-8 text-text">
      {reminderEnabled ? (
        <Button
          className="mb-4 flex w-full flex-col items-start gap-1 bg-surface text-text"
          onClick={() => navigate('/calc')}
          aria-label="Calculator. Your daily tip is ready. Open calculator."
        >
          <span className="text-sm font-medium">Calculator</span>
          <span>Your daily tip is ready</span>
        </Button>
      ) : null}
      <header className="grid gap-4 border-b border-border pb-6 pr-32">
        <p className="text-sm font-medium">{t('appName')}</p>
        <h1 className="text-3xl font-semibold">{t('homeTitle')}</h1>
        <p>{t('homeIntro')}</p>
        {language === 'om' || language === 'ti' ? <p>{translate(language, `languageFallback.${language}`)}</p> : null}
        <label className="grid max-w-sm gap-2 font-medium" htmlFor="language">
          {t('language')}
          <select
            id="language"
            className="min-h-control rounded-control border border-border bg-surface px-field-x focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            value={language}
            onChange={(event) => {
              const nextLanguage = event.target.value
              setLanguage(nextLanguage)
              void updateMe({ language: nextLanguage }).catch(() => {})
            }}
          >
            {languages.map(({ code, complete }) => (
              <option key={code} value={code}>
                {translate(language, `languages.${code}`)}
                {complete ? '' : ` — ${t('comingSoon')}`}
              </option>
            ))}
          </select>
        </label>
      </header>

      <section className="grid gap-4 py-6" aria-label={t('homeTitle')}>
        <Button className="w-full bg-background text-text" onClick={() => navigate('/checkins/daily')}>{t('dailyCheckin')}</Button>
        <Button className="w-full bg-background text-text" onClick={() => navigate('/checkins/home-safe')}>{t('homeSafeQuestion')}</Button>
        <Button className="w-full bg-background text-text" onClick={() => navigate('/chat')}>{t('talkSora')}</Button>
        <Button className="w-full bg-background text-text" onClick={() => navigate('/services')}>{t('browseServices')}</Button>
        <Button className="w-full bg-background text-text" onClick={() => navigate('/consents')}>{t('myConsents')}</Button>
        <Button className="w-full bg-background text-text" onClick={() => navigate('/report')}>{t('optionalReport')}</Button>
        <Button className="w-full bg-background text-text" onClick={() => navigate('/phone')}>{t('phoneSimulatorLink')}</Button>
        <Button className="w-full bg-background text-text" onClick={() => navigate('/areas')}>{t('areaInsightsLink')}</Button>
        <Button className="w-full bg-background text-text" onClick={() => navigate('/dashboard')}>{t('providerDashboardLink')}</Button>
        <h2 className="text-xl font-semibold">{t('sos')}</h2>
        <Button className="w-full bg-danger text-primary-contrast" onClick={() => navigate('/sos')}>{t('sos')}</Button>
        <article className="rounded-card border border-border bg-surface p-4">
          <h2 className="text-lg font-semibold">{t('helpNumbers')}</h2>
          <p>{t('helpNumbers')}</p>
        </article>
        <article className="rounded-card border border-border bg-surface p-4">
          <h2 className="text-lg font-semibold">{t('consent')}</h2>
          <p>{t('consent')}</p>
        </article>
        <article className="rounded-card border border-border bg-surface p-4">
          <h2 className="text-lg font-semibold">{t('homeSafe')}</h2>
          <Input id="checkin-note" label={t('homeSafe')} />
        </article>
        <Button className="w-full bg-background text-text" onClick={() => navigate('/calc')}>
          Calculator
        </Button>
        <Button className="sr-only focus:not-sr-only" onClick={() => navigate('/demo')}>{t('openDemo')}</Button>
      </section>
    </main>
  )
}

export default function App() {
  return (
    <MemoryRouter initialEntries={['/calc']}>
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
    </MemoryRouter>
  )
}

function AppNotice() {
  const location = useLocation()
  const [language, setLanguage] = useState('en')
  const hidden = ['/calc', '/setup'].includes(location.pathname)

  useEffect(() => {
    if (hidden) return undefined
    let active = true
    getMe().then((user) => {
      if (active && user.language) setLanguage(user.language)
    }).catch(() => {})
    return () => { active = false }
  }, [hidden, location.pathname])

  if (hidden) return null
  const isComingSoon = language === 'om' || language === 'ti'
  const showGlobalFallback = isComingSoon && !['/onboarding', '/app'].includes(location.pathname)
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
  const [language, setLanguage] = useState('en')
  const t = (key) => translate(language, key)
  const hidden = ['/calc', '/setup', '/onboarding'].includes(location.pathname)

  useEffect(() => {
    if (hidden) return undefined
    let active = true
    getMe().then((user) => {
      if (active && user.language) setLanguage(user.language)
    }).catch(() => {})
    return () => { active = false }
  }, [hidden, location.pathname])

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
