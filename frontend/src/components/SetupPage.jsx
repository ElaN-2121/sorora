import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { Input } from './Input.jsx'
import { register } from '../lib/api.js'
import { translate } from '../i18n/index.js'

const PHONE_KEY = 'account'
const languageOptions = [
  ['am', 'Amharic'],
  ['om', 'Afaan Oromoo'],
  ['ti', 'Tigrinya'],
  ['en', 'English'],
]

export function SetupPage() {
  const navigate = useNavigate()
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [language, setLanguage] = useState('en')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [registered, setRegistered] = useState(false)
  const t = (key) => translate(language, `setup.${key}`)

  async function submit(event) {
    event.preventDefault()
    if (!phone.trim() || !/^\d{4,6}$/.test(pin)) {
      setMessage(t('invalid'))
      return
    }
    setSaving(true)
    setMessage('')
    try {
      await register({ phone: phone.trim(), pin, language })
      setRegistered(true)
      try {
        localStorage.setItem(PHONE_KEY, phone.trim())
        navigate('/onboarding')
      } catch {
        setMessage(t('storageError'))
      }
    } catch {
      setMessage(t('submitError'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-5 bg-background px-4 py-8 text-text">
      <header className="grid gap-2">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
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
          label={t('pin')}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          pattern="[0-9]{4,6}"
          minLength={4}
          maxLength={6}
          required
          value={pin}
          onChange={(event) => setPin(event.target.value)}
        />
        <label className="grid gap-2 font-medium" htmlFor="setup-language">
          {t('language')}
          <select
            id="setup-language"
            className="min-h-control rounded-control border border-border bg-surface px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
          >
            {languageOptions.map(([code, label]) => <option key={code} value={code}>{label}{code === 'om' || code === 'ti' ? ' — Coming soon' : ''}</option>)}
          </select>
        </label>
        {language === 'om' || language === 'ti' ? <p>{t('languageFallback')}</p> : null}
        {message ? <p role="alert" className="text-danger">{message}</p> : null}
        {registered ? (
          <Button type="button" onClick={() => navigate('/onboarding')}>{t('continue')}</Button>
        ) : (
          <Button type="submit" disabled={saving}>{saving ? t('settingUp') : t('create')}</Button>
        )}
        <Button type="button" className="bg-background text-text" onClick={() => navigate('/calc')}>
          {t('back')}
        </Button>
      </form>
    </main>
  )
}
