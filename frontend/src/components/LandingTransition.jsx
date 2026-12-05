import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { translate } from '../i18n/index.js'

const TRANSITION_DURATION_MS = 2000

export function LandingTransition() {
  const navigate = useNavigate()
  const location = useLocation()
  const { language, user } = useAuth()
  const nextRoute = location.state?.nextRoute || (user?.onboarded ? '/app' : '/onboarding')

  useEffect(() => {
    const timer = window.setTimeout(() => {
      navigate(nextRoute, { replace: true })
    }, TRANSITION_DURATION_MS)
    return () => window.clearTimeout(timer)
  }, [navigate, nextRoute])

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="relative flex min-h-dvh w-full flex-col items-center justify-center overflow-hidden bg-teal px-4 py-6 text-primary-contrast focus:outline-none"
      aria-label={translate(language, 'transition.label')}
    >
      <img
        src="/sora_landing_animation.svg"
        alt={translate(language, 'transition.label')}
        className="max-h-[88dvh] w-auto max-w-full select-none object-contain"
      />
      <Button
        onClick={() => navigate(nextRoute, { replace: true })}
        className="sr-only focus:not-sr-only focus:fixed focus:bottom-6 focus:z-50 rounded-full border-surface bg-surface px-6 text-teal shadow-md"
      >
        {translate(language, 'transition.continue')}
      </Button>
    </main>
  )
}
