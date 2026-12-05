import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { ApiError, getMe, simSms } from '../lib/api.js'
import { translate } from '../i18n/index.js'

const PHONE_KEY = 'account'
const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#']

function savedPhone() {
  try {
    return typeof localStorage === 'undefined' ? '' : localStorage.getItem(PHONE_KEY) || ''
  } catch {
    return ''
  }
}

export function PhoneSimulator() {
  const navigate = useNavigate()
  const [language, setLanguage] = useState('en')
  const [fromPhone, setFromPhone] = useState(savedPhone)
  const [draft, setDraft] = useState('')
  const [messages, setMessages] = useState([])
  const [menuState, setMenuState] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const t = (key) => translate(language, `phoneSimulator.${key}`)

  useEffect(() => {
    let active = true
    getMe().then((user) => {
      if (active) setLanguage(user.language === 'am' ? 'am' : 'en')
    }).catch(() => {})
    return () => { active = false }
  }, [])

  function addCharacter(character) {
    setDraft((current) => `${current}${character}`.slice(0, 160))
  }

  async function send(event) {
    event.preventDefault()
    const text = draft.trim()
    const cleanedFrom = fromPhone.trim().replace(/[\s\-().]/g, '')
    if (!/^\+?\d{7,15}$/.test(cleanedFrom)) {
      setError(t('fromRequired'))
      return
    }
    if (!text || sending) return
    setSending(true)
    setError('')
    setMessages((current) => [...current, { role: 'you', text }])
    setDraft('')
    try {
      const response = await simSms({ from: cleanedFrom, text })
      setMenuState(response.menuState || '')
      setMessages((current) => [...current, ...(response.replies || []).map((reply) => ({ role: 'service', text: reply }))])
    } catch (err) {
      setError(err instanceof ApiError && err.message ? err.message : t('sendError'))
    } finally {
      setSending(false)
    }
  }

  function startKeyword(keyword) {
    setDraft(keyword)
  }

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-xl content-start gap-4 bg-background px-4 py-6 text-text">
      <Button className="w-fit bg-background text-text" onClick={() => navigate('/app')}>{t('back')}</Button>
      <header className="flex flex-wrap items-center justify-between gap-3 pr-28">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <span className="rounded-control border border-warning px-3 py-2 text-sm font-bold text-warning" role="status">{translate(language, 'simulationLabel')}</span>
      </header>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-2 font-medium" htmlFor="phone-language">{t('language')}
          <select id="phone-language" value={language} onChange={(event) => setLanguage(event.target.value)} className="min-h-control rounded-control border border-border bg-surface px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
            <option value="am">{t('amharic')}</option>
            <option value="en">{t('english')}</option>
          </select>
        </label>
        <label className="grid gap-2 font-medium" htmlFor="phone-from">{t('fromLabel')}
          <input
            id="phone-from"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={fromPhone}
            onChange={(event) => setFromPhone(event.target.value)}
            className="min-h-control rounded-control border border-border bg-surface px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          />
        </label>
      </div>

      <section className="mx-auto grid w-full max-w-sm gap-4 rounded-card border-2 border-border bg-surface p-4 shadow-md" aria-label={t('phoneLabel')}>
        <div className="grid min-h-72 content-start gap-3 rounded-card border border-border bg-background p-3" aria-label={t('messageHistory')} aria-live="polite" aria-relevant="additions">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <span className="font-semibold">{t('inbox')}</span>
            <span className="text-sm text-text-muted">{t('sms')}</span>
          </div>
          {messages.length === 0 ? <p className="text-text-muted">{t('empty')}</p> : null}
          {messages.map((message, index) => (
            <p key={`${index}-${message.role}`} className={`w-fit max-w-[90%] rounded-card border border-border p-3 ${message.role === 'you' ? 'ml-auto bg-surface' : 'bg-background'}`}>
              <span className="mb-1 block text-xs font-semibold">{message.role === 'you' ? t('you') : t('service')}</span>
              {message.text}
            </p>
          ))}
        </div>
        <section className="grid gap-2" aria-live="polite" aria-label={t('nextMenu')}>
          <h2 className="font-semibold">{t('nextMenu')}</h2>
          {menuState ? <p>{menuStateLabel(menuState, t)}</p> : <p>{t('menuHelp')}</p>}
          <div className="grid gap-2">
            {menuItems(menuState, t).map(({ label, value }) => (
              <Button key={value} type="button" className="bg-background text-left text-text" onClick={() => startKeyword(value)}>{label}</Button>
            ))}
          </div>
        </section>
        <form className="grid gap-3" onSubmit={send}>
          <label className="grid gap-2 font-medium" htmlFor="sms-draft">{t('messageLabel')}
            <textarea id="sms-draft" value={draft} maxLength={160} onChange={(event) => setDraft(event.target.value)} className="min-h-20 rounded-control border border-border bg-background p-3 text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" className="bg-background text-text" onClick={() => startKeyword('3')}>{t('stopMenu')}</Button>
            <Button type="button" className="bg-background text-text" onClick={() => startKeyword('4')}>{t('reportMenu')}</Button>
          </div>
          {error ? <p role="alert" className="text-danger">{error}</p> : null}
          <Button type="submit" disabled={!draft.trim() || sending}>{sending ? t('sending') : t('send')}</Button>
        </form>
        <fieldset className="grid grid-cols-3 gap-2" aria-label={t('keypad')}>
          {KEYPAD.map((key) => (
            <Button key={key} type="button" className="bg-background text-xl text-text" aria-label={`${t('press')} ${key}`} onClick={() => addCharacter(key)}>{key}</Button>
          ))}
        </fieldset>
        <div className="grid grid-cols-2 gap-2">
          <Button className="bg-background text-text" onClick={() => setDraft((current) => current.slice(0, -1))}>{t('delete')}</Button>
          <Button className="bg-background text-text" onClick={() => { setMessages([]); setMenuState(''); setDraft('') }}>{t('clear')}</Button>
        </div>
      </section>
    </main>
  )
}

function menuStateLabel(state, t) {
  const known = ['MAIN', 'HELP_OPTIONS', 'FIND_CENTER', 'WITHDRAW_CONFIRM', 'REPORT_CATEGORY', 'ALERT_REPLY', 'root', 'checkin', 'home', 'stopped', 'stop-confirm', 'report-category', 'report-submitted']
  return known.includes(state) ? t(`menus.${state}`) : t('menus.unknown')
}

function menuItems(state, t) {
  if (state === 'ALERT_REPLY') return []
  if (state === 'WITHDRAW_CONFIRM') {
    return [{ label: t('yes'), value: '1' }, { label: t('mainMenu'), value: '0' }]
  }
  if (state === 'REPORT_CATEGORY') {
    return [
      ...['physical', 'sexual', 'emotional', 'economic', 'online', 'other'].map((category, index) => ({ label: `${index + 1}. ${t(`categories.${category}`)}`, value: String(index + 1) })),
      { label: t('mainMenu'), value: '0' },
    ]
  }
  if (state === 'HELP_OPTIONS') {
    return [{ label: t('findCenterFromHelp'), value: '1' }, { label: t('mainMenu'), value: '0' }]
  }
  if (state === 'FIND_CENTER') {
    return [
      { label: '1', value: '1' },
      { label: '2', value: '2' },
      { label: '3', value: '3' },
      { label: t('mainMenu'), value: '0' },
    ]
  }
  return [
    { label: t('helpMenu'), value: '1' },
    { label: t('findCenterMenu'), value: '2' },
    { label: t('stopMenu'), value: '3' },
    { label: t('reportMenu'), value: '4' },
    { label: languageToggleLabel(t), value: languageToggleValue(t) },
  ]
}

function languageToggleLabel(t) {
  return t('language') === 'ቋንቋ' ? t('englishCode') : t('amharicCode')
}

function languageToggleValue(t) {
  return t('language') === 'ቋንቋ' ? 'EN' : 'AM'
}
