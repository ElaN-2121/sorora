import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { Input } from './Input.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { ApiError } from '../lib/api.js'
import { languages, translate } from '../i18n/index.js'

const PHONE_KEY = 'account'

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
    try {
      const session = mode === 'register'
        ? await signUp({ phone: cleanedPhone, pin, language })
        : await signIn({ phone: cleanedPhone, pin })
      const user = session?.user || null
      setCompletedUser(user)
      const nextRoute = user?.onboarded ? '/app' : '/onboarding'
      try {
        localStorage.setItem(PHONE_KEY, cleanedPhone)
        navigate(nextRoute)
      } catch {
        setMessage(t('storageError'))
      }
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
    setCompletedUser(null)
  }

  const nextRoute = completedUser?.onboarded ? '/app' : '/onboarding'

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-5 bg-background px-4 py-8 text-text">
      <header className="grid gap-2">
        <h1 className="text-2xl font-semibold">{mode === 'register' ? t('title') : t('signInTitle')}</h1>
        <p>{t('privacy')}</p>
      </header>
      <form className="grid gap-4" onSubmit={submit}>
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
              className="min-h-control rounded-control border border-border bg-surface px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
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
        {mode === 'register' && (language === 'om' || language === 'ti') ? <p>{t('languageFallback')}</p> : null}
        {saving && connectionStatus === 'waking' ? (
          <p role="status" aria-live="polite" className="rounded-control border border-border bg-surface p-3 text-sm">
            {translate(language, 'connection.waking')}
          </p>
        ) : null}
        {message ? <p role="alert" className="text-danger">{message}</p> : null}
        {completedUser ? (
          <Button type="button" onClick={() => navigate(nextRoute)}>{t('continue')}</Button>
        ) : (
          <Button type="submit" disabled={saving}>
            {saving
              ? (mode === 'register' ? t('settingUp') : t('signingIn'))
              : (mode === 'register' ? t('create') : t('signInButton'))}
          </Button>
        )}
        <Button type="button" className="bg-background text-text" onClick={switchMode} disabled={saving}>
          {mode === 'register' ? t('signInMode') : t('registerMode')}
        </Button>
        <Button type="button" className="bg-background text-text" onClick={() => navigate('/calc')}>
          {t('back')}
        </Button>
      </form>
    </main>
  )
}
