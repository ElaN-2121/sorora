import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { Input } from './Input.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { ApiError } from '../lib/api.js'
import { languages, translate } from '../i18n/index.js'
import { clearSavedPhone, hasSavedPhone, savePhoneForPinLogin } from '../lib/quickExit.js'

function normalizePhoneInput(raw) {
  const cleaned = String(raw || '').trim().replace(/[\s\-().]/g, '')
  return /^\+?\d{7,15}$/.test(cleaned) ? cleaned : ''
}

export function SetupPage() {
  const navigate = useNavigate()
  const { signUp, signIn, connectionStatus } = useAuth()
  const [mode, setMode] = useState('register')
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [language, setLanguage] = useState('en')
  const [rememberPhone, setRememberPhone] = useState(false)
  const [savedExists, setSavedExists] = useState(hasSavedPhone)
  const [statusNotice, setStatusNotice] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [completedUser, setCompletedUser] = useState(null)
  const t = (key) => translate(language, `setup.${key}`)

  async function submit(event) {
    event.preventDefault()
    const cleanedPhone = normalizePhoneInput(phone)
    if (!cleanedPhone || !/^\d{4,8}$/.test(pin)) {
      setMessage(t('invalid'))
      return
    }
    setSaving(true)
    setMessage('')
    setStatusNotice('')
    try {
      const session = mode === 'register'
        ? await signUp({ phone: cleanedPhone, pin, language })
        : await signIn({ phone: cleanedPhone, pin })
      const user = session?.user || null
      setCompletedUser(user)
      const nextRoute = user?.onboarded ? '/app' : '/onboarding'
      if (rememberPhone) {
        const saved = savePhoneForPinLogin(cleanedPhone)
        setSavedExists(saved)
        if (!saved) {
          setMessage(t('storageError'))
          return
        }
      } else {
        clearSavedPhone()
        setSavedExists(false)
      }
      navigate('/transition', { replace: true, state: { nextRoute } })
    } catch (error) {
      if (error instanceof ApiError && error.isConnectionError) {
        setMessage(t('connectError'))
      } else if (error instanceof ApiError && error.message) {
        setMessage(error.message)
      } else {
        setMessage(t('submitError'))
      }
    } finally {
      setSaving(false)
    }
  }

  function switchMode() {
    setMode((current) => (current === 'register' ? 'login' : 'register'))
    setMessage('')
    setStatusNotice('')
    setCompletedUser(null)
  }

  function forgetSaved() {
    clearSavedPhone()
    setSavedExists(false)
    setRememberPhone(false)
    setStatusNotice(t('savedPhoneCleared'))
  }

  const nextRoute = completedUser?.onboarded ? '/app' : '/onboarding'

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-5 bg-background px-4 py-8 text-text focus:outline-none">
      <header className="grid gap-2">
        <h1 className="text-2xl font-semibold">{mode === 'register' ? t('title') : t('signInTitle')}</h1>
        <p className="text-text-muted">{t('privacy')}</p>
      </header>
      <form className="grid gap-4 rounded-card border border-border bg-surface p-5" onSubmit={submit}>
        <Input
          id="setup-phone"
          label={t('phone')}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
        />
        <Input
          id="setup-pin"
          label={mode === 'register' ? t('pin') : t('existingPin')}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          pattern="[0-9]{4,8}"
          minLength={4}
          maxLength={8}
          required
          value={pin}
          onChange={(event) => setPin(event.target.value)}
        />
        {mode === 'register' ? (
          <label className="grid gap-2 font-medium" htmlFor="setup-language">
            {t('language')}
            <select
              id="setup-language"
              className="min-h-control rounded-control border border-border bg-background px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
            >
              {languages.map(({ code, complete }) => (
                <option key={code} value={code}>
                  {translate(language, `languages.${code}`)}
                  {complete ? '' : ` — ${translate(language, 'comingSoon')}`}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {mode === 'register' && (language === 'om' || language === 'ti') ? <p className="text-sm text-text-muted">{t('languageFallback')}</p> : null}
        <label className="flex min-h-control cursor-pointer items-start gap-3 rounded-control border border-border bg-surface-warm p-3">
          <input
            type="checkbox"
            checked={rememberPhone}
            onChange={(event) => {
              setRememberPhone(event.target.checked)
              setStatusNotice('')
            }}
            className="mt-1 size-6 shrink-0 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          />
          <span className="text-sm">{t('rememberPhone')}</span>
        </label>
        {savedExists ? (
          <Button type="button" className="bg-surface text-text border-border" onClick={forgetSaved}>
            {t('forgetSavedPhone')}
          </Button>
        ) : null}
        {statusNotice ? <p role="status" aria-live="polite" className="text-sm text-success">{statusNotice}</p> : null}
        {saving && connectionStatus === 'waking' ? (
          <p role="status" aria-live="polite" className="rounded-control border border-border bg-surface-tint p-3 text-sm">
            {translate(language, 'connection.waking')}
          </p>
        ) : null}
        {message ? <p role="alert" className="text-danger">{message}</p> : null}
        {completedUser ? (
          <Button type="button" className="rounded-full" onClick={() => navigate('/transition', { replace: true, state: { nextRoute } })}>{t('continue')}</Button>
        ) : (
          <Button type="submit" className="rounded-full" disabled={saving}>
            {saving
              ? (mode === 'register' ? t('settingUp') : t('signingIn'))
              : (mode === 'register' ? t('create') : t('signInButton'))}
          </Button>
        )}
        <Button type="button" className="border-border bg-surface text-text" onClick={switchMode} disabled={saving}>
          {mode === 'register' ? t('signInMode') : t('registerMode')}
        </Button>
        <Button type="button" className="border-border bg-surface text-text" onClick={() => navigate('/calc')}>
          {t('back')}
        </Button>
      </form>
    </main>
  )
}
