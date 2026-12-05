import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { getMe, getPendingCheckins, respondToCheckin } from '../lib/api.js'
import { translate } from '../i18n/index.js'

export function CheckinScreen({ type }) {
  const navigate = useNavigate()
  const [checkin, setCheckin] = useState(null)
  const [language, setLanguage] = useState('en')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const t = (key) => translate(language, `checkin.${key}`)

  useEffect(() => {
    let active = true
    Promise.all([getPendingCheckins(), getMe()])
      .then(([pending, user]) => {
        if (!active) return
        setCheckin(pending.find((item) => item.type === type) || null)
        setLanguage(user.language || 'en')
      })
      .catch(() => {
        if (active) setMessage('loadError')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [type, navigate])

  async function respond(response) {
    if (!checkin) return
    setSaving(true)
    setMessage('')
    try {
      await respondToCheckin(checkin.id, { response })
      if (response === 'help' || response === 'hard') {
        navigate('/chat', { state: { checkinType: type } })
      } else {
        setCheckin(null)
        setMessage('saved')
      }
    } catch {
      setMessage('saveError')
    } finally {
      setSaving(false)
    }
  }

  const homeSafe = type === 'home-safe'

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-5 bg-background px-4 py-8 text-text">
      <header className="grid gap-2">
        <Button className="w-fit bg-background text-text" onClick={() => navigate('/app')}>{t('back')}</Button>
        <h1 className="text-2xl font-semibold">{homeSafe ? t('homeSafeTitle') : t('dailyTitle')}</h1>
      </header>
      {loading ? <p role="status">{t('loading')}</p> : null}
      {!loading && !checkin && !message ? <p>{t('none')}</p> : null}
      {checkin ? (
        <section className="grid gap-4" aria-label={homeSafe ? t('homeSafeTitle') : t('dailyTitle')}>
          <p>{homeSafe ? t('homeSafePrompt') : t('dailyPrompt')}</p>
          <div className="grid gap-3">
            {homeSafe ? (
              <>
                <Button onClick={() => void respond('safe')} disabled={saving}>{t('yes')}</Button>
                <Button className="bg-background text-text" onClick={() => void respond('snooze')} disabled={saving}>{t('snooze')}</Button>
                <Button className="bg-background text-text" onClick={() => void respond('help')} disabled={saving}>{t('help')}</Button>
              </>
            ) : (
              <>
                <Button onClick={() => void respond('ok')} disabled={saving}>{t('okay')}</Button>
                <Button className="bg-background text-text" onClick={() => void respond('hard')} disabled={saving}>{t('hardDay')}</Button>
                <Button className="bg-background text-text" onClick={() => void respond('help')} disabled={saving}>{t('help')}</Button>
              </>
            )}
          </div>
        </section>
      ) : null}
      {message ? <p role={message === 'saved' ? 'status' : 'alert'} aria-live="polite">{t(message)}</p> : null}
    </main>
  )
}
