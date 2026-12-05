import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { ApiError, chat } from '../lib/api.js'
import { emergencyContacts } from '../config/emergencyContacts.js'
import { translate } from '../i18n/index.js'

const NOTICE_KEY = 'hint'
const verifiedEmergencyContacts = emergencyContacts.filter((entry) => entry.verified === true)
const actionOrder = ['talk', 'find_services', 'contact_trusted', 'end_chat']

function hasSeenNotice() {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(NOTICE_KEY) === 'seen'
  } catch {
    return false
  }
}

export function ChatScreen() {
  const navigate = useNavigate()
  const route = useLocation()
  const { language, refreshMe, user } = useAuth()
  const checkinType = route.state?.checkinType
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [quickReplies, setQuickReplies] = useState([])
  const [suggestedActions, setSuggestedActions] = useState([])
  const [handoff, setHandoff] = useState(false)
  const [noticeOpen, setNoticeOpen] = useState(() => !hasSeenNotice())
  const [typing, setTyping] = useState(false)
  const [error, setError] = useState('')
  const startedRef = useRef(false)
  const t = (key) => translate(language, `chat.${key}`)

  useEffect(() => {
    if (startedRef.current) return undefined
    startedRef.current = true
    let active = true

    async function initChat() {
      let effectiveLanguage = user?.language || language
      if (!user) {
        try {
          const profile = await refreshMe()
          if (profile?.language) effectiveLanguage = profile.language
        } catch {
          // Continue with current language if /me fails transiently; 401 redirects to /calc.
        }
      }
      if (!active) return
      setTyping(true)
      try {
        const response = await chat({
          message: 'Start chat',
          history: [],
          language: effectiveLanguage,
          checkinType,
        })
        if (!active) return
        setMessages([{ role: 'assistant', text: response.reply, source: response.source }])
        setQuickReplies(Array.isArray(response.quickReplies) ? response.quickReplies : [])
        setSuggestedActions(Array.isArray(response.suggestedActions) ? response.suggestedActions : [])
        setHandoff(response.handoff === true)
      } catch (err) {
        if (!active) return
        setError(err instanceof ApiError && err.message ? err.message : translate(effectiveLanguage, 'chat.loadError'))
      } finally {
        if (active) setTyping(false)
      }
    }

    void initChat()
    return () => { active = false }
  }, [checkinType, language, refreshMe, user])

  function dismissNotice() {
    setNoticeOpen(false)
    try {
      if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(NOTICE_KEY, 'seen')
    } catch {
      // The notice remains dismissible for this screen when storage is unavailable.
    }
  }

  async function sendTurn(rawText) {
    const text = String(rawText || '').trim().slice(0, 2000)
    if (typing || !text) return
    setError('')
    setTyping(true)
    setSuggestedActions([])
    const history = messages.map(({ role, text: content }) => ({ role, text: content }))
    try {
      const response = await chat({ message: text, history, language, checkinType })
      setMessages((current) => [
        ...current,
        { role: 'user', text },
        { role: 'assistant', text: response.reply, source: response.source },
      ])
      setQuickReplies(Array.isArray(response.quickReplies) ? response.quickReplies : [])
      setSuggestedActions(Array.isArray(response.suggestedActions) ? response.suggestedActions : [])
      if (response.handoff === true) setHandoff(true)
      setDraft('')
    } catch (err) {
      setError(err instanceof ApiError && err.message ? err.message : t('sendError'))
    } finally {
      setTyping(false)
    }
  }

  function handleSubmit(event) {
    event.preventDefault()
    void sendTurn(draft)
  }

  function takeAction(action) {
    if (!suggestedActions.includes(action)) return
    if (action === 'find_services') navigate('/services')
    else if (action === 'contact_trusted') navigate('/contacts')
    else if (action === 'end_chat') navigate('/app')
    else if (action === 'talk') void sendTurn(t('continueTalking'))
  }

  const actionLabels = {
    talk: t('talk'),
    find_services: t('findServices'),
    contact_trusted: t('contactTrusted'),
    end_chat: t('endChat'),
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-4 bg-background px-4 py-6 text-text">
      <header className="flex items-center gap-3 border-b border-border pb-3 pr-36">
        <img
          src="/avatars/sora.png"
          alt=""
          className="size-14 rounded-card border border-border object-cover"
        />
        <div className="grid gap-1">
          <h1 className="text-xl font-semibold">Sora · AI companion</h1>
          <Button className="min-h-control w-fit bg-background text-text" onClick={() => navigate('/app')}>{t('back')}</Button>
        </div>
      </header>

      {noticeOpen ? (
        <aside className="flex items-center justify-between gap-3 rounded-card border border-border bg-surface p-3" role="note">
          <p>{t('notice')}</p>
          <Button className="bg-background text-text" onClick={dismissNotice}>{t('gotIt')}</Button>
        </aside>
      ) : null}

      <section className="grid flex-1 content-start gap-3" aria-label={t('conversation')} aria-live="polite">
        {messages.map((message, index) => (
          <p
            key={`${message.role}-${index}`}
            className={`max-w-[90%] rounded-card border border-border p-3 ${message.role === 'user' ? 'ml-auto bg-primary text-primary-contrast' : 'mr-auto bg-surface text-text'}`}
          >
            {message.text}
            {message.role === 'assistant' && message.source === 'scripted' ? (
              <span className="mt-1 block text-sm text-text-muted">{t('scriptedFallback')}</span>
            ) : null}
          </p>
        ))}
        {typing ? <p role="status" className="mr-auto rounded-card border border-border bg-surface p-3">{t('typing')}</p> : null}
        {error ? <p role="alert" className="text-danger">{error}</p> : null}
      </section>

      {quickReplies.length > 0 ? (
        <section className="grid gap-2" aria-label={t('quickReplies')}>
          <h2 className="font-medium">{t('quickReplies')}</h2>
          <div className="flex flex-wrap gap-2">
            {quickReplies.map((reply, index) => (
              <Button key={`${reply}-${index}`} className="bg-background text-text" onClick={() => void sendTurn(reply)} disabled={typing}>
                {reply}
              </Button>
            ))}
          </div>
        </section>
      ) : null}

      {suggestedActions.length > 0 ? (
        <section className="grid gap-2" aria-label={t('suggestedActions')}>
          <h2 className="font-medium">{t('suggestedActions')}</h2>
          <div className="flex flex-wrap gap-2">
            {actionOrder.filter((action) => suggestedActions.includes(action)).map((action) => (
              <Button key={action} className="bg-background text-text" onClick={() => takeAction(action)}>
                {actionLabels[action]}
              </Button>
            ))}
          </div>
        </section>
      ) : null}

      {handoff ? (
        <section className="grid gap-3 rounded-card border-2 border-danger bg-surface p-4" aria-labelledby="help-card-heading">
          <h2 id="help-card-heading" className="text-lg font-semibold text-danger">{t('handoffHeading')}</h2>
          <p>{t('handoffIntro')}</p>
          <div className="flex flex-wrap gap-2">
            <Button className="bg-danger text-primary-contrast" onClick={() => navigate('/sos')}>{translate(language, 'sos')}</Button>
            <Button className="bg-background text-text" onClick={() => navigate('/contacts')}>{t('contactTrusted')}</Button>
            <Button className="bg-background text-text" onClick={() => navigate('/services')}>{t('findServices')}</Button>
          </div>
          <h3 className="font-semibold">{t('helpCard')}</h3>
          {verifiedEmergencyContacts.length > 0 ? (
            <ul className="grid gap-2">
              {verifiedEmergencyContacts.map((entry) => (
                <li key={entry.id} className="flex min-h-control items-center justify-between gap-3">
                  <span>{entry.label}</span>
                  <a className="min-h-control content-center font-semibold underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus" href={`tel:${entry.number}`}>
                    {entry.number}
                  </a>
                </li>
              ))}
            </ul>
          ) : <p>{t('noVerifiedNumbers')}</p>}
        </section>
      ) : null}

      <form className="grid gap-2 border-t border-border pt-3" onSubmit={handleSubmit}>
        <label className="font-medium" htmlFor="chat-message">{t('messageLabel')}</label>
        <div className="flex flex-wrap gap-2">
          <input
            id="chat-message"
            type="text"
            maxLength={2000}
            autoComplete="off"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={t('messagePlaceholder')}
            className="min-h-control flex-1 rounded-control border border-border bg-surface px-field-x py-field-y text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          />
          <Button type="submit" disabled={typing || !draft.trim()}>
            {t('send')}
          </Button>
        </div>
        <p className="text-sm text-text-muted">{t('privacyNote')}</p>
      </form>
    </main>
  )
}
