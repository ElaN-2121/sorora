import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { getContacts, getMe } from '../lib/api.js'
import { translate } from '../i18n/index.js'

export function TrustedContactsScreen() {
  const navigate = useNavigate()
  const [contacts, setContacts] = useState([])
  const [language, setLanguage] = useState('en')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const t = (key) => translate(language, `directory.${key}`)

  useEffect(() => {
    let active = true
    Promise.all([getContacts(), getMe()])
      .then(([entries, user]) => {
        if (!active) return
        setContacts(entries)
        setLanguage(user.language || 'en')
      })
      .catch(() => { if (active) setError(true) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-2xl content-start gap-4 bg-background px-4 py-8 text-text">
      <Button className="w-fit bg-background text-text" onClick={() => navigate('/app')}>{t('back')}</Button>
      <h1 className="text-2xl font-semibold">{t('contacts')}</h1>
      {loading ? <p role="status">{t('loading')}</p> : null}
      {error ? <p role="alert" className="text-danger">{t('loadError')}</p> : null}
      {!loading && !error && contacts.length === 0 ? <p>{t('noContacts')}</p> : null}
      <ul className="grid gap-3">
        {contacts.map((contact) => (
          <li key={contact.id} className="grid gap-1 rounded-card border border-border bg-surface p-4">
            <span className="font-semibold">{contact.name}</span>
            <span>{t('inviteStatus')}: {translate(language, `onboarding.addContactStatus.${contact.status}`)}</span>
          </li>
        ))}
      </ul>
    </main>
  )
}
