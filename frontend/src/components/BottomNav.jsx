import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { translate } from '../i18n/index.js'

function TabIcon({ id }) {
  if (id === 'home') {
    return (
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  if (id === 'services') {
    return (
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10z" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="12" cy="11" r="2.2" />
      </svg>
    )
  }
  if (id === 'sora') {
    return (
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H8l-4 3z" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20a8 8 0 0 1 16 0" strokeLinecap="round" />
    </svg>
  )
}

export function BottomNav() {
  const location = useLocation()
  const navigate = useNavigate()
  const { language } = useAuth()
  const path = location.pathname

  const hiddenPrefixes = ['/calc', '/setup', '/onboarding', '/transition', '/sos', '/checkins']
  if (hiddenPrefixes.some((prefix) => path.startsWith(prefix))) {
    return null
  }

  const activeTab = path === '/app'
    ? 'home'
    : (path.startsWith('/services') || path.startsWith('/areas'))
      ? 'services'
      : path.startsWith('/chat')
        ? 'sora'
        : 'me'

  const tabs = [
    { id: 'home', label: translate(language, 'nav.home'), to: '/app' },
    { id: 'services', label: translate(language, 'nav.services'), to: '/services' },
    { id: 'sora', label: translate(language, 'nav.sora'), to: '/chat' },
    { id: 'me', label: translate(language, 'nav.me'), to: '/me' },
  ]

  return (
    <nav
      aria-label={translate(language, 'nav.label')}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 backdrop-blur-sm"
    >
      <div className="mx-auto grid max-w-3xl grid-cols-4 gap-1 px-2 py-1.5">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigate(tab.to)}
              aria-current={isActive ? 'page' : undefined}
              className="flex min-h-control cursor-pointer flex-col items-center justify-center gap-1 rounded-control px-2 py-1 text-xs font-semibold text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <span
                className={`flex size-8 items-center justify-center rounded-control transition-colors ${
                  isActive ? 'bg-primary text-primary-contrast' : 'bg-surface-tint text-primary'
                }`}
              >
                <TabIcon id={tab.id} />
              </span>
              <span className={isActive ? 'text-primary' : 'text-text-muted'}>{tab.label}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
