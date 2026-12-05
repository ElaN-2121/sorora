/**
 * One function per contract endpoint.
 * VITE_USE_MOCK=true returns fixtures. Otherwise calls VITE_API_URL
 * with the session token as a Bearer credential.
 * The token is kept in memory and sessionStorage only.
 */

const USE_MOCK = import.meta.env?.VITE_USE_MOCK === 'true'
const API_URL = String(import.meta.env?.VITE_API_URL || '').replace(/\/$/, '')
const SESSION_KEY = 'session'
const OFFLINE_MODE_KEY = 'list-mode'
const MOCK_PHONE = '0000000000'
const MOCK_PIN = '0000'
const LANGUAGES = ['am', 'en', 'om', 'ti']
const CHECKIN_RESPONSES = ['ok', 'hard', 'help', 'safe', 'snooze']

let memoryToken = null
let db = blankState()
let offlineSaveEnabled = readOfflineSaveMode()
let forceSendFailure = false

export function setForceSendFailure(enabled) {
  forceSendFailure = enabled === true
}

export function getForceSendFailure() {
  return forceSendFailure
}

export function isMockMode() {
  return USE_MOCK
}

function readOfflineSaveMode() {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(OFFLINE_MODE_KEY) === 'on'
  } catch {
    return false
  }
}

function setOfflineSaveMode(enabled) {
  offlineSaveEnabled = enabled === true
  try {
    if (typeof sessionStorage === 'undefined') return
    if (offlineSaveEnabled) sessionStorage.setItem(OFFLINE_MODE_KEY, 'on')
    else sessionStorage.removeItem(OFFLINE_MODE_KEY)
  } catch {
    // Offline caching stays disabled for this session if its preference cannot be read.
    offlineSaveEnabled = false
  }
}

/** Clear volatile mock data and credentials during a quick exit. */
export function resetInMemoryState() {
  memoryToken = null
  forceSendFailure = false
  setOfflineSaveMode(false)
  db = blankState()
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.clear()
  } catch {
    // Storage can be blocked; the in-memory state has still been cleared.
  }
}

export class ApiError extends Error {
  constructor(status, error = {}) {
    super(error.message || 'The request could not be completed')
    this.name = 'ApiError'
    this.status = status
    this.code = error.code || 'REQUEST_FAILED'
    this.retryAfterSeconds = error.retryAfterSeconds
    this.error = {
      code: this.code,
      message: this.message,
    }
    if (error.retryAfterSeconds != null) {
      this.error.retryAfterSeconds = error.retryAfterSeconds
    }
  }
}

export function getSessionToken() {
  if (memoryToken) return memoryToken
  try {
    if (typeof sessionStorage === 'undefined') return null
    memoryToken = sessionStorage.getItem(SESSION_KEY)
  } catch {
    memoryToken = null
  }
  return memoryToken
}

export function setSessionToken(token) {
  memoryToken = token || null
  try {
    if (typeof sessionStorage === 'undefined') return
    if (memoryToken) sessionStorage.setItem(SESSION_KEY, memoryToken)
    else sessionStorage.removeItem(SESSION_KEY)
  } catch {
    // Storage can be blocked. The in-memory token still works for this page.
  }
}

export function getOfflineSaveEnabled() {
  return offlineSaveEnabled
}

export function clearSession() {
  setSessionToken(null)
}

function copy(value) {
  return structuredClone(value)
}

function nid(prefix) {
  return `${prefix}${Math.random().toString(36).slice(2, 8)}`
}

function caseCode() {
  return `C${Math.floor(100000 + Math.random() * 900000)}`
}

function sampleUser(language = 'en') {
  return {
    id: 'u1',
    language,
    anonymousCode: 'A7K2',
    disguise: { name: 'Home', icon: 'circle' },
    onboarded: false,
    offlineSmsFallback: false,
    offlineSave: false,
    reminderEnabled: false,
    reminderTime: null,
  }
}

function blankState() {
  const dueAt = new Date(Date.now() + 60 * 60 * 1000).toISOString()
  return {
    users: new Map([[MOCK_PHONE, { pin: MOCK_PIN, user: sampleUser() }]]),
    tokens: new Map(),
    failed: new Map(),
    contacts: [
      {
        id: 'c1',
        name: 'Sample',
        phone: '0000000000',
        status: 'invited',
        muted: false,
      },
    ],
    escalation: { configured: false },
    duressCode: null,
    alerts: new Map(),
    checkins: [{ id: 'k1', type: 'daily', dueAt, status: 'pending' }],
    services: [
      {
        id: 's1',
        name: 'Sample service',
        nameAm: 'Sample service',
        type: 'health',
        address: 'Sample',
        hours: 'Sample',
        phone: '',
        lat: 0,
        lng: 0,
        verified: false,
        sample: true,
      },
      {
        id: 's2',
        name: 'Sample office',
        nameAm: 'Sample office',
        type: 'legal',
        address: 'Sample',
        hours: 'Sample',
        phone: '',
        lat: 0,
        lng: 0,
        verified: false,
        sample: true,
      },
    ],
    referrals: [],
    reports: new Map(),
    simSmsMenuState: 'root',
    consents: [],
    areas: [
      {
        zoneId: 'z1',
        name: 'Sample zone',
        center: { lat: 0, lng: 0 },
        reportCount: 0,
        level: 'insufficient',
        lastUpdated: new Date().toISOString(),
        sample: true,
      },
    ],
  }
}

function requireUser() {
  const phone = db.tokens.get(getSessionToken() || '')
  const record = phone ? db.users.get(phone) : null
  if (!record) {
    throw new ApiError(401, { code: 'UNAUTHORIZED', message: 'Sign in to continue' })
  }
  return record.user
}

function notFound() {
  return new ApiError(404, { code: 'NOT_FOUND', message: 'That could not be found' })
}

function issueToken(phone) {
  const token = `session.${nid('t')}`
  db.tokens.set(token, phone)
  setSessionToken(token)
  return token
}

async function request(method, path, body, {
  persistToken = false,
  cache = 'no-store',
  publicRequest = false,
  timeoutMs,
} = {}) {
  if (!API_URL) {
    throw new ApiError(0, { code: 'CONFIG', message: 'API base URL is not set' })
  }
  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (forceSendFailure) headers['x-sim-fail'] = 'true'
  const token = getSessionToken()
  if (token && !publicRequest) headers.Authorization = `Bearer ${token}`
  if (publicRequest && offlineSaveEnabled) headers['X-Offline-Save'] = 'enabled'

  let response
  const controller = timeoutMs && typeof AbortController !== 'undefined' ? new AbortController() : null
  const timeoutId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache,
      ...(controller ? { signal: controller.signal } : {}),
    })
  } catch {
    throw new ApiError(0, { code: 'NETWORK', message: 'The request could not be completed' })
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId)
  }

  const text = await response.text()
  let data = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = null
    }
  }
  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.error || { code: 'REQUEST_FAILED', message: 'The request could not be completed' },
    )
  }
  if (persistToken && data && typeof data.token === 'string') setSessionToken(data.token)
  if (data?.user && typeof data.user.offlineSave === 'boolean') {
    setOfflineSaveMode(data.user.offlineSave)
    await clearSavedServicesIfDisabled()
  }
  return data
}

async function clearSavedServicesIfDisabled() {
  if (offlineSaveEnabled || typeof caches === 'undefined') return
  try {
    await caches.delete('public-list')
  } catch {
    // Preferences still save if the Cache API is unavailable.
  }
}

export async function clearSavedServices() {
  try {
    if (typeof caches === 'undefined') return false
    return await caches.delete('public-list')
  } catch {
    return false
  }
}

function segment(value) {
  return encodeURIComponent(value)
}

export async function register({ phone, pin, language } = {}) {
  if (USE_MOCK) {
    if (!LANGUAGES.includes(language)) {
      throw new ApiError(400, { code: 'INVALID', message: 'That language is not available' })
    }
    const existing = db.users.get(phone)
    const user = existing ? existing.user : sampleUser(language)
    user.language = language
    if (!existing) user.id = nid('u')
    db.users.set(phone, { pin, user })
    db.failed.delete(phone)
    const token = issueToken(phone)
    return { token, user: copy(user) }
  }
  return request('POST', '/auth/register', { phone, pin, language }, { persistToken: true })
}

export async function login({ phone, pin } = {}) {
  if (USE_MOCK) {
    const now = Date.now()
    const attempt = db.failed.get(phone) || { count: 0, lockedUntil: 0 }
    if (attempt.lockedUntil > now) {
      throw new ApiError(429, {
        code: 'LOCKED',
        message: 'Try again later',
        retryAfterSeconds: Math.ceil((attempt.lockedUntil - now) / 1000),
      })
    }
    const record = db.users.get(phone)
    if (!record || record.pin !== pin) {
      attempt.count += 1
      if (attempt.count >= 5) {
        attempt.count = 0
        attempt.lockedUntil = now + 60_000
        db.failed.set(phone, attempt)
        throw new ApiError(429, {
          code: 'LOCKED',
          message: 'Try again later',
          retryAfterSeconds: 60,
        })
      }
      db.failed.set(phone, attempt)
      throw new ApiError(401, { code: 'INVALID', message: 'Those details do not match' })
    }
    db.failed.delete(phone)
    const token = issueToken(phone)
    return { token, user: copy(record.user) }
  }
  return request('POST', '/auth/login', { phone, pin }, { persistToken: true })
}

export async function getMe() {
  if (USE_MOCK) {
    const user = copy(requireUser())
    setOfflineSaveMode(user.offlineSave)
    await clearSavedServicesIfDisabled()
    return user
  }
  const user = await request('GET', '/me')
  if (typeof user?.offlineSave === 'boolean') {
    setOfflineSaveMode(user.offlineSave)
    await clearSavedServicesIfDisabled()
  }
  return user
}

export async function updateMe(patch = {}) {
  if (USE_MOCK) {
    const user = requireUser()
    if (patch.language != null) {
      if (!LANGUAGES.includes(patch.language)) {
        throw new ApiError(400, { code: 'INVALID', message: 'That language is not available' })
      }
      user.language = patch.language
    }
    if (patch.disguise && typeof patch.disguise === 'object') {
      user.disguise = {
        name: String(patch.disguise.name ?? user.disguise.name),
        icon: String(patch.disguise.icon ?? user.disguise.icon),
      }
    }
    if (typeof patch.onboarded === 'boolean') user.onboarded = patch.onboarded
    if (typeof patch.offlineSmsFallback === 'boolean') user.offlineSmsFallback = patch.offlineSmsFallback
    if (typeof patch.offlineSave === 'boolean') user.offlineSave = patch.offlineSave
    if (typeof patch.reminderEnabled === 'boolean') user.reminderEnabled = patch.reminderEnabled
    if (patch.reminderTime === null || /^\d{2}:\d{2}$/.test(patch.reminderTime || '')) {
      user.reminderTime = patch.reminderTime
    }
    if (typeof patch.offlineSave === 'boolean') {
      setOfflineSaveMode(patch.offlineSave)
      await clearSavedServicesIfDisabled()
    }
    return copy(user)
  }
  const user = await request('PATCH', '/me', patch)
  if (typeof patch.offlineSave === 'boolean') {
    setOfflineSaveMode(patch.offlineSave)
    await clearSavedServicesIfDisabled()
  }
  return user
}

export async function getContacts() {
  if (USE_MOCK) {
    requireUser()
    return copy(db.contacts)
  }
  return request('GET', '/contacts')
}

export async function createContact({ name, phone } = {}) {
  if (USE_MOCK) {
    requireUser()
    const contact = {
      id: nid('c'),
      name: String(name ?? ''),
      phone: String(phone ?? ''),
      status: 'invited',
      muted: false,
    }
    db.contacts.push(contact)
    return copy(contact)
  }
  return request('POST', '/contacts', { name, phone })
}

export async function updateContact(id, { muted } = {}) {
  if (USE_MOCK) {
    requireUser()
    const contact = db.contacts.find((item) => item.id === id)
    if (!contact) throw notFound()
    if (typeof muted === 'boolean') contact.muted = muted
    return copy(contact)
  }
  return request('PATCH', `/contacts/${segment(id)}`, { muted })
}

export async function deleteContact(id) {
  if (USE_MOCK) {
    requireUser()
    const index = db.contacts.findIndex((item) => item.id === id)
    if (index === -1) throw notFound()
    db.contacts.splice(index, 1)
    return { id }
  }
  return request('DELETE', `/contacts/${segment(id)}`)
}

export async function acceptContact(id) {
  if (USE_MOCK) {
    requireUser()
    const contact = db.contacts.find((item) => item.id === id)
    if (!contact) throw notFound()
    contact.status = 'accepted'
    return copy(contact)
  }
  return request('POST', `/contacts/${segment(id)}/accept`)
}

export async function getEscalation() {
  if (USE_MOCK) {
    requireUser()
    return copy(db.escalation)
  }
  return request('GET', '/escalation')
}

export async function updateEscalation(body = {}) {
  if (USE_MOCK) {
    requireUser()
    const firstContact = body.firstContact
    if (
      (firstContact !== 'contacts' && firstContact !== 'none') ||
      typeof body.policeOptIn !== 'boolean' ||
      typeof body.graceMinutes !== 'number'
    ) {
      throw new ApiError(400, { code: 'INVALID', message: 'Choose each option before saving' })
    }
    db.escalation = {
      configured: true,
      firstContact,
      policeOptIn: body.policeOptIn,
      graceMinutes: body.graceMinutes,
    }
    if (typeof body.duressCode === 'string') db.duressCode = body.duressCode
    return copy(db.escalation)
  }
  return request('PUT', '/escalation', body)
}

export async function createAlert({ location, recipientIds = [], includeResponder } = {}) {
  if (USE_MOCK) {
    requireUser()
    const recipients = recipientIds.map((contactId) => ({
      contactId,
      state: !forceSendFailure && db.contacts.some((contact) => contact.id === contactId) ? 'sent' : 'failed',
      simulated: true,
    }))
    const responder = includeResponder ? { state: forceSendFailure ? 'failed' : 'sent', simulated: true } : undefined
    const states = recipients.map((item) => item.state)
    if (responder) states.push(responder.state)
    let status = 'failed'
    if (states.length > 0 && states.every((state) => state === 'sent')) status = 'sent'
    else if (states.some((state) => state === 'sent')) status = 'partial'
    const alert = { id: nid('a'), status, recipients }
    if (responder) alert.responder = responder
    db.alerts.set(alert.id, alert)
    return copy(alert)
  }
  return request('POST', '/alerts', { location, recipientIds, includeResponder }, { timeoutMs: 15_000 })
}

export async function cancelAlert(id) {
  if (USE_MOCK) {
    requireUser()
    const alert = db.alerts.get(id)
    if (!alert) throw notFound()
    alert.cancelled = true
    return copy(alert)
  }
  return request('POST', `/alerts/${segment(id)}/cancel`)
}

export async function getAlert(id) {
  if (USE_MOCK) {
    requireUser()
    const alert = db.alerts.get(id)
    if (!alert) throw notFound()
    return copy(alert)
  }
  return request('GET', `/alerts/${segment(id)}`)
}

export async function getPendingCheckins() {
  if (USE_MOCK) {
    requireUser()
    return copy(db.checkins.filter((item) => item.status === 'pending' || item.status === 'snooze'))
  }
  return request('GET', '/checkins/pending')
}

export async function createHomeSafeCheckin({ dueInMinutes } = {}) {
  if (USE_MOCK) {
    requireUser()
    const minutes = Number(dueInMinutes)
    if (!Number.isFinite(minutes) || minutes < 0) {
      throw new ApiError(400, { code: 'INVALID', message: 'Choose how many minutes' })
    }
    const checkin = {
      id: nid('k'),
      type: 'home-safe',
      dueAt: new Date(Date.now() + minutes * 60 * 1000).toISOString(),
      status: 'pending',
    }
    db.checkins.push(checkin)
    return copy(checkin)
  }
  return request('POST', '/checkins/home-safe', { dueInMinutes })
}

export async function respondToCheckin(id, { response } = {}) {
  if (USE_MOCK) {
    requireUser()
    if (!CHECKIN_RESPONSES.includes(response)) {
      throw new ApiError(400, { code: 'INVALID', message: 'Choose a response' })
    }
    const checkin = db.checkins.find((item) => item.id === id)
    if (!checkin) throw notFound()
    checkin.status = response
    return copy(checkin)
  }
  return request('POST', `/checkins/${segment(id)}/respond`, { response })
}

export async function chat({ message, history, language, checkinType } = {}) {
  if (USE_MOCK) {
    requireUser()
    const home = checkinType === 'home-safe'
    return {
      reply: home
        ? 'Whenever you are ready, you can say you are home.'
        : 'I am here with you. You can share as much or as little as you want.',
      quickReplies: home ? ['I am home', 'Not yet', 'Snooze'] : ['Talk', 'Find services', 'End'],
      suggestedActions: home ? ['talk', 'end_chat'] : ['talk', 'find_services', 'end_chat'],
      handoff: false,
      source: 'scripted',
    }
  }
  const body = { message, history, language }
  if (checkinType) body.checkinType = checkinType
  return request('POST', '/chat', body)
}

export async function getServices({ type, q } = {}) {
  if (USE_MOCK) {
    const query = String(q || '').trim().toLowerCase()
    return copy(
      db.services.filter((service) => {
        const typeMatches = !type || service.type === type
        const text = `${service.name} ${service.nameAm}`.toLowerCase()
        return typeMatches && (!query || text.includes(query))
      }),
    )
  }
  const params = new URLSearchParams()
  if (type) params.set('type', type)
  if (q) params.set('q', q)
  const qs = params.toString()
  return request('GET', `/services${qs ? `?${qs}` : ''}`, undefined, {
    cache: 'default',
    publicRequest: true,
  })
}

export async function getService(id) {
  if (USE_MOCK) {
    const service = db.services.find((item) => item.id === id)
    if (!service) throw notFound()
    return copy(service)
  }
  return request('GET', `/services/${segment(id)}`)
}

export async function createReferral({ serviceId, consent, contactChannel } = {}) {
  if (USE_MOCK) {
    requireUser()
    const service = db.services.find((item) => item.id === serviceId)
    if (!service) throw notFound()
    const referral = {
      id: nid('r'),
      serviceId,
      status: 'requested',
      caseCode: caseCode(),
    }
    db.referrals.push(referral)
    db.consents.push({
      id: nid('g'),
      purpose: 'referral',
      recipient: service.name,
      grantedAt: new Date().toISOString(),
      revokedAt: null,
    })
    return { id: referral.id, status: referral.status, caseCode: referral.caseCode }
  }
  return request('POST', '/referrals', { serviceId, consent, contactChannel })
}

export async function getReferrals() {
  if (USE_MOCK) {
    requireUser()
    return copy(
      db.referrals.map(({ id, status, caseCode, serviceId }) => ({
        id,
        status,
        caseCode,
        serviceId,
      })),
    )
  }
  return request('GET', '/referrals')
}

export async function withdrawReferral(id) {
  if (USE_MOCK) {
    requireUser()
    const referral = db.referrals.find((item) => item.id === id)
    if (!referral) throw notFound()
    referral.status = 'withdrawn'
    const service = db.services.find((item) => item.id === referral.serviceId)
    const now = new Date().toISOString()
    for (const consent of db.consents) {
      if (service && consent.recipient === service.name && consent.revokedAt == null) {
        consent.revokedAt = now
      }
    }
    return { status: 'withdrawn' }
  }
  return request('POST', `/referrals/${segment(id)}/withdraw`)
}

export async function updateReferralStatus(id, { status } = {}) {
  if (USE_MOCK) {
    requireUser()
    const referral = db.referrals.find((item) => item.id === id)
    if (!referral) throw notFound()
    referral.status = status
    return { id: referral.id, status: referral.status, caseCode: referral.caseCode }
  }
  return request('PATCH', `/referrals/${segment(id)}/status`, { status })
}

export async function createReport({
  category,
  description,
  zoneId,
  shareWithServiceId,
  contactChannel,
} = {}) {
  if (USE_MOCK) {
    const allowed = ['physical', 'sexual', 'emotional', 'economic', 'online', 'other']
    if (!allowed.includes(category)) {
      throw new ApiError(400, { code: 'INVALID', message: 'Choose a category' })
    }
    const report = { caseCode: caseCode(), status: 'received' }
    db.reports.set(report.caseCode, report)
    return copy(report)
  }
  const body = { category, contactChannel }
  if (description != null) body.description = description
  if (zoneId != null) body.zoneId = zoneId
  if (shareWithServiceId != null) body.shareWithServiceId = shareWithServiceId
  return request('POST', '/reports', body)
}

export async function getReport(caseCodeValue) {
  if (USE_MOCK) {
    const report = db.reports.get(caseCodeValue)
    if (!report) throw notFound()
    const view = { status: report.status }
    if (report.forwardedTo) view.forwardedTo = report.forwardedTo
    return copy(view)
  }
  return request('GET', `/reports/${segment(caseCodeValue)}`)
}

export async function forwardReport(caseCodeValue, { serviceId } = {}) {
  if (USE_MOCK) {
    const report = db.reports.get(caseCodeValue)
    if (!report) throw notFound()
    const service = db.services.find((item) => item.id === serviceId)
    report.status = 'forwarded'
    report.forwardedTo = { name: service?.name || 'Sample service', simulated: true }
    return { status: report.status, forwardedTo: copy(report.forwardedTo) }
  }
  return request('POST', `/reports/${segment(caseCodeValue)}/forward`, { serviceId })
}

export async function getConsents() {
  if (USE_MOCK) {
    requireUser()
    return copy(db.consents)
  }
  return request('GET', '/consents')
}

export async function simSms({ from, text } = {}) {
  if (USE_MOCK) {
    const value = String(text || '').trim().toUpperCase()
    const isAm = db.users.get(String(from || ''))?.user.language === 'am'
    const reply = (english, amharic) => isAm ? amharic : english
    const state = db.simSmsMenuState || 'root'

    if (state === 'stop-confirm') {
      if (['YES', 'Y', '1'].includes(value)) {
        const revokedAt = new Date().toISOString()
        db.consents = db.consents.map((consent) => consent.revokedAt ? consent : { ...consent, revokedAt })
        db.simSmsMenuState = 'stopped'
        return { replies: [reply('Sharing consent withdrawn.', 'የማጋራት ፈቃድ ተነስቷል።')], menuState: db.simSmsMenuState }
      }
      if (['NO', 'N', '2'].includes(value)) {
        db.simSmsMenuState = 'root'
        return { replies: [reply('Sharing continues. No change was made.', 'ማጋራት ይቀጥላል። ምንም ለውጥ አልተደረገም።')], menuState: db.simSmsMenuState }
      }
      return { replies: [reply('Reply YES to withdraw sharing consent or NO to keep it.', 'የማጋራት ፈቃድ ለማንሳት አዎ ወይም ለማስቀጠል አይደለም ብለው ይመልሱ።')], menuState: state }
    }

    if (state === 'report-category') {
      const categoryOptions = ['physical', 'sexual', 'emotional', 'economic', 'online', 'other']
      const selected = categoryOptions[Number(value) - 1]
      if (selected) {
        const code = caseCode()
        db.reports.set(code, { caseCode: code, status: 'received', category: selected, anonymous: true })
        db.simSmsMenuState = 'report-submitted'
        return { replies: [reply(`Anonymous report noted. Your case code is ${code}.`, `ማንነት የማይጠቅስ ሪፖርት ተቀብሏል። የጉዳይ ኮድዎ ${code} ነው።`)], menuState: db.simSmsMenuState }
      }
      return { replies: [reply('Reply with a number from 1 to 6 for a category.', 'ምድብ ለመምረጥ ከ1 እስከ 6 ቁጥር ይመልሱ።')], menuState: state }
    }

    if (['STOP', 'STOP SHARING', 'WITHDRAW'].includes(value)) {
      db.simSmsMenuState = 'stop-confirm'
      return { replies: [reply('Stop sharing? Reply YES to withdraw sharing consent or NO to keep it.', 'ማጋራትን ያቁሙ? የማጋራት ፈቃድ ለማንሳት አዎ፣ ለማስቀጠል አይደለም ብለው ይመልሱ።')], menuState: db.simSmsMenuState }
    }
    if (['ANONYMOUS REPORT', 'REPORT ANONYMOUS', 'ANONYMOUS'].includes(value)) {
      db.simSmsMenuState = 'report-category'
      return { replies: [reply('Choose a category: 1 physical, 2 sexual, 3 emotional, 4 economic, 5 online, 6 other.', 'ምድብ ይምረጡ፦ 1 አካላዊ፣ 2 ወሲባዊ፣ 3 ስሜታዊ፣ 4 ኢኮኖሚያዊ፣ 5 በመስመር ላይ፣ 6 ሌላ።')], menuState: db.simSmsMenuState }
    }

    if (value === '1') return { replies: [reply('Noted.', 'ተመዝግቧል።')], menuState: 'checkin' }
    if (value === '2') return { replies: [reply('Noted.', 'ተመዝግቧል።')], menuState: 'home' }
    if (value === '3') {
      db.simSmsMenuState = 'stop-confirm'
      return { replies: [reply('Stop sharing? Reply YES to withdraw sharing consent or NO to keep it.', 'ማጋራትን ያቁሙ? የማጋራት ፈቃድ ለማንሳት አዎ፣ ለማስቀጠል አይደለም ብለው ይመልሱ።')], menuState: db.simSmsMenuState }
    }
    return {
      replies: [reply('1 Check-in, 2 Home-safe, 3 Stop sharing, ANONYMOUS REPORT to start a report.', '1 ማረጋገጫ፣ 2 ደህና መድረስ፣ 3 ማጋራትን ማቆም፣ ሪፖርት ለመጀመር ANONYMOUS REPORT ይላኩ።')],
      menuState: 'root',
    }
  }
  return request('POST', '/sim-sms', { from, text })
}

export async function getAreas() {
  if (USE_MOCK) return copy(db.areas)
  return request('GET', '/areas')
}

export async function getReferralAnalytics() {
  if (USE_MOCK) {
    const byService = db.services.map((service) => {
      const related = db.referrals.filter((item) => item.serviceId === service.id)
      return {
        serviceId: service.id,
        name: service.name,
        requested: related.length,
        completed: related.filter((item) => item.status === 'completed').length,
      }
    })
    const requested = byService.reduce((sum, item) => sum + item.requested, 0)
    const completed = byService.reduce((sum, item) => sum + item.completed, 0)
    const deliveries = [...db.alerts.values()].flatMap((alert) => alert.recipients)
    const sent = deliveries.filter((item) => item.state === 'sent').length
    return {
      byService,
      completionRate: requested === 0 ? 0 : completed / requested,
      alertDeliveryRate: deliveries.length === 0 ? 0 : sent / deliveries.length,
      sample: true,
      suppressed: false,
    }
  }
  return request('GET', '/analytics/referrals')
}

export async function devFastForward({ minutes } = {}) {
  if (USE_MOCK) {
    const amount = Number(minutes)
    if (!Number.isFinite(amount)) {
      throw new ApiError(400, { code: 'INVALID', message: 'Choose how many minutes' })
    }
    const delta = amount * 60 * 1000
    for (const checkin of db.checkins) {
      checkin.dueAt = new Date(new Date(checkin.dueAt).getTime() - delta).toISOString()
    }
    return { minutes: amount }
  }
  return request('POST', '/dev/fast-forward', { minutes })
}

export async function devSeed() {
  if (USE_MOCK) {
    const token = getSessionToken()
    const phone = token ? db.tokens.get(token) : null
    const record = phone ? db.users.get(phone) : null
    db = blankState()
    if (phone && record) {
      db.users.set(phone, record)
      db.tokens.set(token, phone)
    }
    return { ok: true }
  }
  return request('POST', '/dev/seed')
}
