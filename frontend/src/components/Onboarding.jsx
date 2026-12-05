import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { Input } from './Input.jsx'
import { Toggle } from './Toggle.jsx'
import { languages, translate } from '../i18n/index.js'
import {
  ApiError,
  createContact,
  getContacts,
  getEscalation,
  getMe,
  updateEscalation,
  updateMe,
} from '../lib/api.js'

const escalationOptions = [
  {
    value: 'contacts',
    title: 'contactsTitle',
    detail: 'contactsDetail',
  },
  {
    value: 'police',
    title: 'policeTitle',
    detail: 'policeDetail',
  },
  {
    value: 'none',
    title: 'noneTitle',
    detail: 'noneDetail',
  },
]

const initialChoices = {
  offlineSmsFallback: false,
  offlineSave: false,
  reminderEnabled: false,
  reminderTime: '',
}

export function Onboarding() {
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [language, setLanguage] = useState('en')
  const [contacts, setContacts] = useState([])
  const [contactName, setContactName] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [escalationChoice, setEscalationChoice] = useState('')
  const [escalationSkipped, setEscalationSkipped] = useState(false)
  const [choices, setChoices] = useState(initialChoices)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const t = (key) => translate(language, key)

  useEffect(() => {
    let active = true
    Promise.allSettled([getMe(), getContacts(), getEscalation()]).then(([profileResult, contactsResult, escalationResult]) => {
      if (!active) return
      if (profileResult.status === 'fulfilled') {
        setLanguage(profileResult.value.language || 'en')
        if (profileResult.value.onboarded) navigate('/app', { replace: true })
      } else {
        setMessage(translate('en', 'onboarding.loadError'))
      }
      if (contactsResult.status === 'fulfilled') setContacts(contactsResult.value)
      if (escalationResult.status === 'fulfilled' && escalationResult.value?.configured === true) {
        const esc = escalationResult.value
        if (esc.firstContact === 'contacts') setEscalationChoice('contacts')
        else if (esc.policeOptIn === true) setEscalationChoice('police')
        else setEscalationChoice('none')
      }
      setLoading(false)
    })
    return () => { active = false }
  }, [navigate])

  async function addContact(event) {
    event.preventDefault()
    if (!contactName.trim() || !contactPhone.trim()) return
    setMessage('')
    try {
      const savedContact = await createContact({ name: contactName.trim(), phone: contactPhone.trim() })
      setContacts((current) => [...current, savedContact])
      setContactName('')
      setContactPhone('')
    } catch (error) {
      setMessage(error instanceof ApiError && error.message ? error.message : t('onboarding.contactError'))
    }
  }

  async function finish(optionalChoices = choices) {
    setSaving(true)
    setMessage('')
    try {
      if (!escalationSkipped && escalationChoice) {
        const escalation = escalationChoice === 'contacts'
          ? { firstContact: 'contacts', policeOptIn: false }
          : escalationChoice === 'police'
            ? { firstContact: 'none', policeOptIn: true }
            : { firstContact: 'none', policeOptIn: false }

        await updateEscalation({ ...escalation, graceMinutes: 5 })
      }
      await updateMe({
        language,
        onboarded: true,
        offlineSmsFallback: optionalChoices.offlineSmsFallback,
        offlineSave: optionalChoices.offlineSave,
        reminderEnabled: optionalChoices.reminderEnabled,
        reminderTime: optionalChoices.reminderEnabled ? optionalChoices.reminderTime : null,
      })
      navigate('/app', { replace: true })
    } catch (error) {
      setMessage(error instanceof ApiError && error.message ? error.message : t('onboarding.saveError'))
    } finally {
      setSaving(false)
    }
  }

  function skipStep() {
    setMessage('')
    if (step === 2) {
      setEscalationChoice('')
      setEscalationSkipped(true)
    }
    if (step === 3) {
      setChoices(initialChoices)
      void finish(initialChoices)
      return
    }
    setStep((current) => current + 1)
  }

  function continueStep() {
    setMessage('')
    if (step === 0) {
      setStep(1)
    } else if (step === 1) {
      setStep(2)
    } else if (step === 2) {
      if (!escalationChoice) {
        setMessage(t('onboarding.escalationRequired'))
        return
      }
      setEscalationSkipped(false)
      setStep(3)
    } else {
      if (choices.reminderEnabled && !choices.reminderTime) {
        setMessage(t('onboarding.reminderRequired'))
        return
      }
      void finish()
    }
  }

  function setChoice(key, value) {
    setChoices((current) => ({ ...current, [key]: value }))
  }

  const stepKeys = ['language', 'contacts', 'escalation', 'optional']

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-5 bg-background px-4 py-8 text-text">
      <header className="grid gap-2">
        <p className="text-sm font-medium">{t('appName')}</p>
        <h1 className="text-2xl font-semibold">{t('onboarding.title')}</h1>
        <p>{t('onboarding.stepLead').replace('{number}', String(step + 1))}: {t(`onboarding.steps.${stepKeys[step]}`)}</p>
      </header>

      {loading ? <p role="status">{t('onboarding.loading')}</p> : (
        <>
          {step === 0 ? (
            <section className="grid gap-4 rounded-card border border-border bg-surface p-4" aria-labelledby="language-heading">
              <h2 id="language-heading" className="text-xl font-semibold">{t('onboarding.chooseLanguage')}</h2>
              <label className="grid gap-2 font-medium" htmlFor="onboarding-language">{t('language')}</label>
              <select
                id="onboarding-language"
                className="min-h-control rounded-control border border-border bg-background px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                value={language}
                onChange={(event) => setLanguage(event.target.value)}
              >
                {languages.map(({ code, complete }) => (
                  <option key={code} value={code}>
                    {translate(language, `languages.${code}`)}{complete ? '' : ` — ${translate(language, 'comingSoon')}`}
                  </option>
                ))}
              </select>
              {language === 'om' || language === 'ti' ? <p>{translate(language, `languageFallback.${language}`)}</p> : null}
              <h2 className="text-xl font-semibold">{t('onboarding.disguiseTitle')}</h2>
              <p>{t('onboarding.disguiseText')}</p>
            </section>
          ) : null}

          {step === 1 ? (
            <section className="grid gap-4 rounded-card border border-border bg-surface p-4" aria-labelledby="contacts-heading">
              <h2 id="contacts-heading" className="text-xl font-semibold">{t('onboarding.addContactsTitle')}</h2>
              <p>{t('onboarding.addContactsText')}</p>
              <form className="grid gap-4" onSubmit={addContact}>
                <Input id="safe-contact-name" label={t('onboarding.contactName')} autoComplete="off" value={contactName} onChange={(event) => setContactName(event.target.value)} required />
                <Input id="safe-contact-phone" label={t('onboarding.contactPhone')} type="tel" inputMode="tel" autoComplete="off" value={contactPhone} onChange={(event) => setContactPhone(event.target.value)} required />
                <Button type="submit">{t('onboarding.addContact')}</Button>
              </form>
              <ul className="grid gap-2" aria-label={t('onboarding.contactList')}>
                {contacts.map((contact) => (
                  <li key={contact.id} className="rounded-control border border-border bg-background p-3">
                    <span className="font-medium">{contact.name}</span>
                    <span className="block">{t('onboarding.inviteStatus')}: {t(`onboarding.addContactStatus.${contact.status}`)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {step === 2 ? (
            <fieldset className="grid gap-4 rounded-card border border-border bg-surface p-4">
              <legend className="px-2 text-xl font-semibold">{t('onboarding.chooseEscalation')}</legend>
              <p>{t('onboarding.escalationIntro')}</p>
              {escalationOptions.map((option) => (
                <label key={option.value} className="flex min-h-control cursor-pointer items-start gap-3 rounded-control border border-border bg-background p-3">
                  <input
                    type="radio"
                    name="escalation-choice"
                    value={option.value}
                    checked={escalationChoice === option.value}
                    onChange={() => { setEscalationChoice(option.value); setEscalationSkipped(false) }}
                    className="mt-1 size-5 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  />
                  <span className="grid gap-1">
                    <span className="font-medium">{t(`onboarding.escalationOptions.${option.title}`)}</span>
                    <span>{t(`onboarding.escalationOptions.${option.detail}`)}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          ) : null}

          {step === 3 ? (
            <section className="grid gap-4 rounded-card border border-border bg-surface p-4" aria-labelledby="optional-heading">
              <h2 id="optional-heading" className="text-xl font-semibold">{t('onboarding.optionalTitle')}</h2>
              <p>{t('onboarding.optionalIntro')}</p>
              <div className="grid gap-1">
                <Toggle
                  id="offline-sms"
                  label={t('onboarding.offlineSms')}
                  checked={choices.offlineSmsFallback}
                  onChange={(event) => setChoice('offlineSmsFallback', event.target.checked)}
                  onText={t('on')}
                  offText={t('off')}
                />
                <p className="pl-9">{t('onboarding.offlineSmsCost')}</p>
              </div>
              <div className="grid gap-1">
                <Toggle
                  id="offline-save"
                  label={t('onboarding.offlineSave')}
                  checked={choices.offlineSave}
                  onChange={(event) => setChoice('offlineSave', event.target.checked)}
                  onText={t('on')}
                  offText={t('off')}
                />
                <p className="pl-9">{t('onboarding.offlineSaveCost')}</p>
              </div>
              <div className="grid gap-1">
                <Toggle
                  id="daily-reminder"
                  label={t('onboarding.dailyReminders')}
                  checked={choices.reminderEnabled}
                  onChange={(event) => setChoice('reminderEnabled', event.target.checked)}
                  onText={t('on')}
                  offText={t('off')}
                />
                <p className="pl-9">{t('onboarding.reminderCost')}</p>
                {choices.reminderEnabled ? (
                  <label className="grid max-w-xs gap-2 pl-9 font-medium" htmlFor="reminder-time">
                    {t('onboarding.reminderTime')}
                    <input
                      id="reminder-time"
                      type="time"
                      value={choices.reminderTime}
                      onChange={(event) => setChoice('reminderTime', event.target.value)}
                      required
                      className="min-h-control rounded-control border border-border bg-background px-field-x text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    />
                  </label>
                ) : null}
              </div>
            </section>
          ) : null}

          {message ? <p role="alert" className="text-danger">{message}</p> : null}
          <div className="flex flex-wrap gap-3">
            {step > 0 ? <Button className="bg-background text-text" onClick={() => { setMessage(''); setStep((current) => current - 1) }}>{t('onboarding.back')}</Button> : null}
            <Button onClick={continueStep} disabled={loading || saving}>
              {step === 3 ? (saving ? t('onboarding.saving') : t('onboarding.finish')) : t('onboarding.continue')}
            </Button>
            <Button className="bg-background text-text" onClick={skipStep} disabled={loading || saving}>
              {step === 3 ? t('onboarding.skipOptional') : t('onboarding.skipStep')}
            </Button>
          </div>
        </>
      )}
    </main>
  )
}
