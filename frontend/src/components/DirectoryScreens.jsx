import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { Input } from './Input.jsx'
import { Toggle } from './Toggle.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import {
  acceptContact,
  ApiError,
  createContact,
  deleteContact,
  getContacts,
  getEscalation,
  updateContact,
  updateEscalation,
} from '../lib/api.js'
import { translate } from '../i18n/index.js'

function normalizePhoneInput(raw) {
  const cleaned = String(raw || '').trim().replace(/[\s\-().]/g, '')
  return /^\+?\d{7,15}$/.test(cleaned) ? cleaned : ''
}

export function TrustedContactsScreen() {
  const navigate = useNavigate()
  const { language, refreshMe } = useAuth()
  const [contacts, setContacts] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const [inviteName, setInviteName] = useState('')
  const [invitePhone, setInvitePhone] = useState('')
  const [inviting, setInviting] = useState(false)
  const [contactError, setContactError] = useState('')
  const [contactStatus, setContactStatus] = useState('')
  const [busyContactId, setBusyContactId] = useState('')

  // Escalation state starts blank/unselected when not yet configured.
  const [escalationConfigured, setEscalationConfigured] = useState(false)
  const [firstContact, setFirstContact] = useState('')
  const [policeOptIn, setPoliceOptIn] = useState('')
  const [graceMinutes, setGraceMinutes] = useState('')
  const [duressCode, setDuressCode] = useState('')
  const [savingEscalation, setSavingEscalation] = useState(false)
  const [escalationError, setEscalationError] = useState('')
  const [escalationStatus, setEscalationStatus] = useState('')

  const t = (key) => translate(language, `directory.${key}`)

  useEffect(() => {
    let active = true
    Promise.allSettled([getContacts(), getEscalation(), refreshMe()])
      .then(([contactsResult, escalationResult]) => {
        if (!active) return
        if (contactsResult.status === 'fulfilled') {
          setContacts(contactsResult.value)
        } else {
          const err = contactsResult.reason
          setLoadError(err instanceof ApiError && err.message ? err.message : translate('en', 'directory.loadError'))
        }
        if (escalationResult.status === 'fulfilled') {
          const esc = escalationResult.value
          if (esc?.configured === true) {
            setEscalationConfigured(true)
            setFirstContact(esc.firstContact || '')
            setPoliceOptIn(esc.policeOptIn === true ? 'yes' : 'no')
            setGraceMinutes(esc.graceMinutes != null ? String(esc.graceMinutes) : '')
          } else {
            setEscalationConfigured(false)
            setFirstContact('')
            setPoliceOptIn('')
            setGraceMinutes('')
          }
        } else {
          const err = escalationResult.reason
          setEscalationError(err instanceof ApiError && err.message ? err.message : translate('en', 'directory.escalationLoadError'))
        }
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [refreshMe])

  async function handleInvite(event) {
    event.preventDefault()
    setContactError('')
    setContactStatus('')
    const name = inviteName.trim()
    const phone = normalizePhoneInput(invitePhone)
    if (!name || !phone) {
      setContactError(t('invalidContact'))
      return
    }
    setInviting(true)
    try {
      const created = await createContact({ name, phone })
      setContacts((current) => [...current, created])
      setInviteName('')
      setInvitePhone('')
      setContactStatus(t('contactInvited'))
    } catch (err) {
      setContactError(err instanceof ApiError && err.message ? err.message : t('inviteError'))
    } finally {
      setInviting(false)
    }
  }

  async function handleToggleMute(contact) {
    setBusyContactId(contact.id)
    setContactError('')
    setContactStatus('')
    try {
      const updated = await updateContact(contact.id, { muted: !contact.muted })
      setContacts((current) => current.map((item) => (item.id === contact.id ? updated : item)))
      setContactStatus(updated.muted ? t('contactMuted') : t('contactUnmuted'))
    } catch (err) {
      setContactError(err instanceof ApiError && err.message ? err.message : t('muteError'))
    } finally {
      setBusyContactId('')
    }
  }

  async function handleDelete(contact) {
    setBusyContactId(contact.id)
    setContactError('')
    setContactStatus('')
    try {
      await deleteContact(contact.id)
      setContacts((current) => current.filter((item) => item.id !== contact.id))
      setContactStatus(t('contactDeleted'))
    } catch (err) {
      setContactError(err instanceof ApiError && err.message ? err.message : t('deleteError'))
    } finally {
      setBusyContactId('')
    }
  }

  async function handleAcceptDemo(contact) {
    setBusyContactId(contact.id)
    setContactError('')
    setContactStatus('')
    try {
      const updated = await acceptContact(contact.id)
      setContacts((current) => current.map((item) => (item.id === contact.id ? updated : item)))
      setContactStatus(t('contactAcceptedSim'))
    } catch (err) {
      setContactError(err instanceof ApiError && err.message ? err.message : t('acceptError'))
    } finally {
      setBusyContactId('')
    }
  }

  async function handleSaveEscalation(event) {
    event.preventDefault()
    setEscalationError('')
    setEscalationStatus('')

    if (
      (firstContact !== 'contacts' && firstContact !== 'none') ||
      (policeOptIn !== 'yes' && policeOptIn !== 'no')
    ) {
      setEscalationError(t('escalationChooseRequired'))
      return
    }

    const minutes = Number(graceMinutes)
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
      setEscalationError(t('escalationGraceInvalid'))
      return
    }

    const trimmedDuress = duressCode.trim()
    if (trimmedDuress && !/^\d{4,8}$/.test(trimmedDuress)) {
      setEscalationError(t('escalationDuressInvalid'))
      return
    }

    setSavingEscalation(true)
    try {
      const payload = {
        firstContact,
        policeOptIn: policeOptIn === 'yes',
        graceMinutes: minutes,
        ...(trimmedDuress ? { duressCode: trimmedDuress } : {}),
      }
      const saved = await updateEscalation(payload)
      setEscalationConfigured(saved?.configured === true)
      setFirstContact(saved.firstContact || firstContact)
      setPoliceOptIn(saved.policeOptIn === true ? 'yes' : 'no')
      setGraceMinutes(saved.graceMinutes != null ? String(saved.graceMinutes) : String(minutes))
      setDuressCode('')
      setEscalationStatus(t('escalationSaved'))
    } catch (err) {
      setEscalationError(err instanceof ApiError && err.message ? err.message : t('escalationSaveError'))
    } finally {
      setSavingEscalation(false)
    }
  }

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-2xl content-start gap-6 bg-background px-4 py-8 text-text">
      <Button className="w-fit bg-background text-text" onClick={() => navigate('/app')}>{t('back')}</Button>
      <h1 className="pr-28 text-2xl font-semibold">{t('contacts')}</h1>

      {loading ? <p role="status">{t('loading')}</p> : null}
      {loadError ? <p role="alert" className="text-danger">{loadError}</p> : null}

      <section className="grid gap-4 rounded-card border border-border bg-surface p-4" aria-labelledby="invite-contact-heading">
        <h2 id="invite-contact-heading" className="text-xl font-semibold">{t('inviteHeading')}</h2>
        <form className="grid gap-4" onSubmit={(event) => void handleInvite(event)}>
          <Input
            id="contact-invite-name"
            label={translate(language, 'onboarding.contactName')}
            autoComplete="off"
            value={inviteName}
            onChange={(event) => setInviteName(event.target.value)}
            required
          />
          <Input
            id="contact-invite-phone"
            label={translate(language, 'onboarding.contactPhone')}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={invitePhone}
            onChange={(event) => setInvitePhone(event.target.value)}
            required
          />
          <Button type="submit" className="w-fit" disabled={inviting}>
            {inviting ? t('inviting') : translate(language, 'onboarding.addContact')}
          </Button>
        </form>
        {contactError ? <p role="alert" className="text-danger">{contactError}</p> : null}
        {contactStatus ? <p role="status" aria-live="polite">{contactStatus}</p> : null}
      </section>

      <section className="grid gap-3" aria-labelledby="contact-list-heading">
        <h2 id="contact-list-heading" className="text-xl font-semibold">{t('savedContacts')}</h2>
        {!loading && !loadError && contacts.length === 0 ? <p>{t('noContacts')}</p> : null}
        <ul className="grid gap-3">
          {contacts.map((contact) => {
            const busy = busyContactId === contact.id
            return (
              <li key={contact.id} className="grid gap-3 rounded-card border border-border bg-surface p-4">
                <div className="grid gap-1">
                  <span className="font-semibold">{contact.name}</span>
                  {contact.phone ? <span className="text-sm text-text-muted">{contact.phone}</span> : null}
                  <span>
                    {t('inviteStatus')}: {translate(language, `onboarding.addContactStatus.${contact.status}`)}
                    {contact.muted ? ` · ${t('mutedLabel')}` : ''}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Toggle
                    id={`mute-contact-${contact.id}`}
                    label={t('muteContact')}
                    checked={Boolean(contact.muted)}
                    onChange={() => void handleToggleMute(contact)}
                    onText={translate(language, 'on')}
                    offText={translate(language, 'off')}
                  />
                  {contact.status === 'invited' ? (
                    <Button
                      className="bg-background text-text"
                      disabled={busy}
                      onClick={() => void handleAcceptDemo(contact)}
                      aria-label={`${t('simulateAccept')} ${contact.name}`}
                    >
                      {t('simulateAccept')}
                    </Button>
                  ) : null}
                  <Button
                    className="border-danger bg-background text-danger"
                    disabled={busy}
                    onClick={() => void handleDelete(contact)}
                    aria-label={`${t('deleteContact')} ${contact.name}`}
                  >
                    {t('deleteContact')}
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="grid gap-4 rounded-card border border-border bg-surface p-4" aria-labelledby="escalation-heading">
        <header className="grid gap-1">
          <h2 id="escalation-heading" className="text-xl font-semibold">{t('escalationHeading')}</h2>
          <p>{escalationConfigured ? t('escalationConfiguredNote') : t('escalationUnconfiguredNote')}</p>
        </header>
        <form className="grid gap-4" onSubmit={(event) => void handleSaveEscalation(event)}>
          <fieldset className="grid gap-2">
            <legend className="font-semibold">{t('firstContactLegend')}</legend>
            {['contacts', 'none'].map((option) => (
              <label key={option} className="flex min-h-control cursor-pointer items-center gap-3 rounded-control border border-border bg-background p-3">
                <input
                  type="radio"
                  name="first-contact"
                  value={option}
                  checked={firstContact === option}
                  onChange={() => setFirstContact(option)}
                  className="size-5 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                />
                <span>{t(`firstContactOptions.${option}`)}</span>
              </label>
            ))}
          </fieldset>

          <fieldset className="grid gap-2">
            <legend className="font-semibold">{t('policeOptInLegend')}</legend>
            {[
              { value: 'no', label: t('policeOptInNo') },
              { value: 'yes', label: t('policeOptInYes') },
            ].map((option) => (
              <label key={option.value} className="flex min-h-control cursor-pointer items-center gap-3 rounded-control border border-border bg-background p-3">
                <input
                  type="radio"
                  name="police-opt-in"
                  value={option.value}
                  checked={policeOptIn === option.value}
                  onChange={() => setPoliceOptIn(option.value)}
                  className="size-5 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                />
                <span>{option.label}</span>
              </label>
            ))}
          </fieldset>

          <Input
            id="escalation-grace-minutes"
            label={t('graceMinutesLabel')}
            type="number"
            min={1}
            max={1440}
            step={1}
            required
            value={graceMinutes}
            onChange={(event) => setGraceMinutes(event.target.value)}
          />

          <Input
            id="escalation-duress-code"
            label={t('duressCodeLabel')}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            minLength={4}
            maxLength={8}
            value={duressCode}
            onChange={(event) => setDuressCode(event.target.value)}
          />

          {escalationError ? <p role="alert" className="text-danger">{escalationError}</p> : null}
          {escalationStatus ? <p role="status" aria-live="polite">{escalationStatus}</p> : null}

          <Button type="submit" className="w-fit" disabled={savingEscalation}>
            {savingEscalation ? t('savingEscalation') : t('saveEscalation')}
          </Button>
        </form>
      </section>
    </main>
  )
}
