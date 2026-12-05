/**
 * One function per contract endpoint.
 * VITE_USE_MOCK=true returns fixtures. Otherwise calls VITE_API_URL
 * with the Bearer token from the in-memory auth context.
 * Authenticated responses are never cached.
 */

import areaInsightSeed from '../config/area_insight_seed.json'

const USE_MOCK = import.meta.env?.VITE_USE_MOCK === 'true'
const RAW_API_URL = String(import.meta.env?.VITE_API_URL || '').replace(/\/+$/, '')
const API_URL = RAW_API_URL
  ? (RAW_API_URL.endsWith('/api') ? RAW_API_URL : `${RAW_API_URL}/api`)
  : ''

const OFFLINE_MODE_KEY = 'list-mode'
const MOCK_PHONE = '0000000000'
const MOCK_PIN = '0000'
const LANGUAGES = ['am', 'en', 'om', 'ti']
const CHECKIN_RESPONSES = ['ok', 'hard', 'help', 'safe', 'snooze']

const DEFAULT_TIMEOUT_MS = 15_000
const RETRY_TIMEOUT_MS = 35_000
const WAKE_RETRY_DELAY_MS = 3_000
const TRANSIENT_STATUSES = new Set([502, 503, 504])

let memoryToken = null
let tokenGetter = null
let sessionObserver = null
let unauthorizedHandler = null
let connectionObserver = null

let db = blankState()
let offlineSaveEnabled = readOfflineSaveMode()
let forceSendFailure = false

/**
 * Connect the in-memory AuthContext to the API client without creating circular imports.
 * Returns an unregister cleanup function.
 */
export function registerAuthBridge({
  getToken,
  onSession,
  onUnauthorized,
  onConnectionStatus,
} = {}) {
  tokenGetter = typeof getToken === 'function' ? getToken : null
  sessionObserver = typeof onSession === 'function' ? onSession : null
  unauthorizedHandler = typeof onUnauthorized === 'function' ? onUnauthorized : null
  connectionObserver = typeof onConnectionStatus === 'function' ? onConnectionStatus : null
  return () => {
    tokenGetter = null
    sessionObserver = null
    unauthorizedHandler = null
    connectionObserver = null
  }
}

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
    offlineSaveEnabled = false
  }
}

/** Clear volatile credentials and state during a quick exit. */
export function resetInMemoryState() {
  memoryToken = null
  forceSendFailure = false
  setOfflineSaveMode(false)
  db = blankState()
  sessionObserver?.(null)
  connectionObserver?.({ status: 'connected', message: '' })
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.clear()
  } catch {
    // Storage can be blocked; the in-memory state has still been cleared.
  }
}

export class ApiError extends Error {
  constructor(status, error = {}, { isConnectionError = false } = {}) {
    super(error.message || 'The request could not be completed')
    this.name = 'ApiError'
    this.status = status
    this.code = error.code || 'REQUEST_FAILED'
    this.retryAfterSeconds = error.retryAfterSeconds
    this.isConnectionError = isConnectionError || this.code === 'NETWORK' || this.code === 'TIMEOUT'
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
  const contextToken = tokenGetter ? tokenGetter() : null
  return contextToken || memoryToken
}

export function setSessionToken(token) {
  memoryToken = token || null
}

export function getOfflineSaveEnabled() {
  return offlineSaveEnabled
}

export function clearSession() {
  memoryToken = null
  sessionObserver?.(null)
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
    disguise: { name: 'Notes', icon: 'notes' },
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
    simSmsMenuState: 'MAIN',
    consents: [],
    areas: areaInsightSeed.zones.map((zone) => {
      const bandToLevel = {
        hidden: 'insufficient',
        few: 'low',
        some: 'medium',
        many: 'high',
      }
      const suppressed = zone.band === 'hidden' || zone.reports < areaInsightSeed.minReportsToShow
      return {
        zoneId: zone.id,
        name: zone.name,
        center: { lat: 0, lng: 0 },
        reportCount: suppressed ? 0 : zone.reports,
        level: suppressed ? 'insufficient' : (bandToLevel[zone.band] || 'insufficient'),
        types: suppressed ? {} : { ...zone.types },
        windowDays: areaInsightSeed.windowDays,
        lastUpdated: new Date().toISOString(),
        sample: true,
      }
    }),
  }
}

function requireUser() {
  const phone = db.tokens.get(getSessionToken() || '')
  const record = phone ? db.users.get(phone) : null
  if (!record) {
    clearSession()
    unauthorizedHandler?.()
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

function formatRetryWait(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return ''
  if (seconds < 60) return `${seconds} seconds`
  const minutes = Math.ceil(seconds / 60)
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
}

function parseApiError(status, data, headers) {
  const rawError = data && typeof data === 'object' && data.error && typeof data.error === 'object'
    ? data.error
    : null
  const code = rawError?.code || (status === 401 ? 'UNAUTHORIZED' : 'REQUEST_FAILED')
  let retryAfterSeconds = rawError?.retryAfterSeconds
  if (retryAfterSeconds == null && headers?.get) {
    const retryHeader = Number(headers.get('Retry-After'))
    if (Number.isFinite(retryHeader) && retryHeader > 0) retryAfterSeconds = retryHeader
  }

  let message = typeof rawError?.message === 'string' && rawError.message.trim()
    ? rawError.message.trim()
    : (typeof data?.message === 'string' && data.message.trim() ? data.message.trim() : '')

  if (code === 'LOCKED' && retryAfterSeconds) {
    const waitText = formatRetryWait(retryAfterSeconds)
    if (waitText) {
      message = message ? `${message} (${waitText})` : `Too many failed attempts. Try again in ${waitText}.`
    }
  }

  if (!message) {
    if (status === 401) message = 'Session ended. Sign in to continue.'
    else if (status === 403) message = 'That action is not allowed.'
    else if (status === 404) message = 'That could not be found.'
    else if (status === 429) message = 'Too many attempts. Please wait and try again.'
    else if (status >= 500) message = 'The server could not complete this request. Please try again.'
    else message = 'The request could not be completed.'
  }

  return {
    code,
    message,
    ...(retryAfterSeconds != null ? { retryAfterSeconds } : {}),
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function performFetch(url, fetchOptions, timeoutMs) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timeoutId = controller && timeoutMs > 0
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null

  try {
    const response = await fetch(url, {
      ...fetchOptions,
      ...(controller ? { signal: controller.signal } : {}),
    })
    return { response, timedOut: false, networkError: false }
  } catch (error) {
    return {
      response: null,
      timedOut: error?.name === 'AbortError',
      networkError: true,
    }
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId)
  }
}

async function request(method, path, body, {
  persistToken = false,
  cache = 'no-store',
  publicRequest = false,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  retryOnColdStart = true,
  isAuthAttempt = false,
} = {}) {
  if (!API_URL) {
    throw new ApiError(0, { code: 'CONFIG', message: 'API base URL is not set' }, { isConnectionError: true })
  }

  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (forceSendFailure) headers['x-sim-fail'] = 'true'

  const token = getSessionToken()
  const sendingAuth = Boolean(token && !publicRequest)
  if (sendingAuth) headers.Authorization = `Bearer ${token}`
  if (publicRequest && offlineSaveEnabled) headers['X-Offline-Save'] = 'enabled'

  // Never cache authenticated responses.
  const requestCache = sendingAuth || !publicRequest ? 'no-store' : cache

  const fetchOptions = {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: requestCache,
  }
  const url = `${API_URL}${path}`

  let attempt = await performFetch(url, fetchOptions, timeoutMs)
  const isTransient = (result) => (
    result.networkError ||
    result.timedOut ||
    (result.response && TRANSIENT_STATUSES.has(result.response.status))
  )

  if (isTransient(attempt) && retryOnColdStart) {
    connectionObserver?.({
      status: 'waking',
      message: 'Connecting to the server… If it was asleep, this may take a few seconds.',
    })
    await delay(WAKE_RETRY_DELAY_MS)
    attempt = await performFetch(url, fetchOptions, Math.max(timeoutMs, RETRY_TIMEOUT_MS))
  }

  if (isTransient(attempt)) {
    const code = attempt.timedOut ? 'TIMEOUT' : 'NETWORK'
    const message = 'Could not connect to the server. Please check your connection and try again.'
    connectionObserver?.({ status: 'unreachable', message })
    throw new ApiError(attempt.response?.status || 0, { code, message }, { isConnectionError: true })
  }

  const { response } = attempt
  connectionObserver?.({ status: 'connected', message: '' })

  const text = await response.text()
  let data = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = null
    }
  }

  if (response.status === 401) {
    const parsed = parseApiError(401, data, response.headers)
    if (!isAuthAttempt) {
      clearSession()
      unauthorizedHandler?.()
    }
    throw new ApiError(401, parsed)
  }

  if (!response.ok) {
    throw new ApiError(response.status, parseApiError(response.status, data, response.headers))
  }

  if (persistToken && data && typeof data.token === 'string') {
    setSessionToken(data.token)
    sessionObserver?.({ token: data.token, user: data.user || null })
  } else if (path === '/me' && (method === 'GET' || method === 'PATCH') && data) {
    sessionObserver?.({ token: getSessionToken(), user: data })
  }

  const profile = data?.user || (path === '/me' ? data : null)
  if (profile && typeof profile.offlineSave === 'boolean') {
    setOfflineSaveMode(profile.offlineSave)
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

export async function getHealth() {
  if (USE_MOCK) return { ok: true, timestamp: new Date().toISOString() }
  return request('GET', '/health', undefined, { publicRequest: true, timeoutMs: 10_000 })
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
    const result = { token, user: copy(user) }
    sessionObserver?.({ token: result.token, user: result.user })
    return result
  }
  return request('POST', '/auth/register', { phone, pin, language }, {
    persistToken: true,
    isAuthAttempt: true,
  })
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
      throw new ApiError(401, { code: 'INVALID_CREDENTIALS', message: 'Invalid phone or PIN' })
    }
    db.failed.delete(phone)
    const token = issueToken(phone)
    const result = { token, user: copy(record.user) }
    sessionObserver?.({ token: result.token, user: result.user })
    return result
  }
  return request('POST', '/auth/login', { phone, pin }, {
    persistToken: true,
    isAuthAttempt: true,
  })
}

export async function getMe() {
  if (USE_MOCK) {
    const user = copy(requireUser())
    setOfflineSaveMode(user.offlineSave)
    await clearSavedServicesIfDisabled()
    sessionObserver?.({ token: getSessionToken(), user })
    return user
  }
  return request('GET', '/me')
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
    if (patch.reminderTime === null || /^([01]\d|2[0-3]):[0-5]\d$/.test(patch.reminderTime || '')) {
      user.reminderTime = patch.reminderTime
    }
    if (typeof patch.offlineSave === 'boolean') {
      setOfflineSaveMode(patch.offlineSave)
      await clearSavedServicesIfDisabled()
    }
    const updated = copy(user)
    sessionObserver?.({ token: getSessionToken(), user: updated })
    return updated
  }
  return request('PATCH', '/me', patch)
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
    return { deleted: true, id }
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
      typeof body.graceMinutes !== 'number' ||
      !Number.isInteger(body.graceMinutes) ||
      body.graceMinutes < 1 ||
      body.graceMinutes > 1440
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
      replyState: 'unanswered',
      repliedAt: null,
      replySimulated: true,
      simulated: true,
    }))
    const responder = includeResponder ? { state: forceSendFailure ? 'failed' : 'sent', simulated: true } : undefined
    const states = recipients.map((item) => item.state)
    if (responder) states.push(responder.state)
    let status = 'failed'
    if (states.length > 0 && states.every((state) => state === 'sent')) status = 'sent'
    else if (states.some((state) => state === 'sent')) status = 'partial'
    const alert = { id: nid('a'), status, recipients, createdAt: new Date().toISOString() }
    if (responder) alert.responder = responder
    db.alerts.set(alert.id, alert)
    return copy(alert)
  }
  return request('POST', '/alerts', { location, recipientIds, includeResponder }, { timeoutMs: 12_000 })
}

export async function cancelAlert(id) {
  if (USE_MOCK) {
    requireUser()
    const alert = db.alerts.get(id)
    if (!alert) throw notFound()
    alert.status = 'cancelled'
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

export async function getAlerts() {
  if (USE_MOCK) {
    requireUser()
    return copy(
      [...db.alerts.values()].sort(
        (left, right) => new Date(right.createdAt || 0) - new Date(left.createdAt || 0),
      ),
    )
  }
  return request('GET', '/alerts')
}

export async function getPendingCheckins() {
  if (USE_MOCK) {
    requireUser()
    return copy(db.checkins.filter((item) => item.status === 'pending' || item.status === 'snoozed'))
  }
  return request('GET', '/checkins/pending')
}

export async function createHomeSafeCheckin({ dueInMinutes } = {}) {
  if (USE_MOCK) {
    requireUser()
    const minutes = Number(dueInMinutes)
    if (!Number.isFinite(minutes) || minutes <= 0) {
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
    checkin.status = response === 'snooze' ? 'snoozed' : 'responded'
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
  // Only opt-in offline service catalog requests skip Authorization so authenticated responses are never cached.
  const usePublicCache = offlineSaveEnabled && !qs
  return request('GET', `/services${qs ? `?${qs}` : ''}`, undefined, {
    cache: usePublicCache ? 'default' : 'no-store',
    publicRequest: usePublicCache,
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
      status: 'pending',
      caseCode: caseCode(),
    }
    db.referrals.push(referral)
    db.consents.push({
      id: nid('g'),
      purpose: 'referral_share',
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
    const report = { caseCode: caseCode(), status: 'submitted' }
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
    const normalizedFrom = String(from || '').trim().replace(/[\s\-().]/g, '')
    const value = String(text || '').trim().toUpperCase()
    const isAm = db.users.get(String(from || ''))?.user.language === 'am'
    const reply = (english, amharic) => isAm ? amharic : english
    const state = db.simSmsMenuState || 'MAIN'

    const contact = db.contacts.find(
      (item) =>
        item.status === 'accepted' &&
        item.phone.trim().replace(/[\s\-().]/g, '') === normalizedFrom,
    )
    if (contact) {
      const latestReplyable = [...db.alerts.values()]
        .sort((left, right) => new Date(right.createdAt || 0) - new Date(left.createdAt || 0))
        .find((alert) =>
          alert.recipients.some(
            (recipient) =>
              recipient.contactId === contact.id &&
              recipient.state === 'sent' &&
              recipient.replyState !== 'answered',
          ),
        )
      const recipient = latestReplyable?.recipients.find(
        (item) => item.contactId === contact.id && item.state === 'sent' && item.replyState !== 'answered',
      )
      if (recipient) {
        recipient.replyState = 'answered'
        recipient.repliedAt = new Date().toISOString()
        recipient.replySimulated = true
        return {
          replies: [reply('Your reply was recorded (simulation).', 'ምላሽዎ ተመዝግቧል (የሙከራ)።')],
          menuState: 'ALERT_REPLY',
        }
      }
    }

    if (state === 'WITHDRAW_CONFIRM') {
      if (['YES', 'Y', '1', 'አዎ'].includes(value)) {
        const revokedAt = new Date().toISOString()
        db.consents = db.consents.map((consent) => consent.revokedAt ? consent : { ...consent, revokedAt })
        db.simSmsMenuState = 'MAIN'
        return { replies: [reply('Sharing stopped and consent revoked.', 'ማጋራት ቆሟል እና ፈቃድ ተሰርዟል።')], menuState: 'MAIN' }
      }
      db.simSmsMenuState = 'MAIN'
      return { replies: [reply('1. Get help\n2. Find a center\n3. Stop sharing / withdraw consent\n4. Make an anonymous report', '1. እርዳታ ለማግኘት\n2. ማዕከል ለመፈለግ\n3. ማጋራትን ለማቆም / ፈቃድ ለመሰረዝ\n4. ስም-አልባ ሪፖርት ለማድረግ')], menuState: 'MAIN' }
    }

    if (state === 'REPORT_CATEGORY') {
      const categoryOptions = ['physical', 'sexual', 'emotional', 'economic', 'online', 'other']
      const selected = categoryOptions[Number(value) - 1]
      if (selected) {
        const code = caseCode()
        db.reports.set(code, { caseCode: code, status: 'submitted', category: selected, anonymous: true })
        db.simSmsMenuState = 'MAIN'
        return { replies: [reply(`Anonymous report saved. Your case code is ${code}.`, `ስም-አልባ ሪፖርት ተመዝግቧል። የጉዳይ ኮድ: ${code}።`)], menuState: 'MAIN' }
      }
      return { replies: [reply('Reply with a number from 1 to 6 for a category.', 'ምድብ ለመምረጥ ከ1 እስከ 6 ቁጥር ይመልሱ።')], menuState: state }
    }

    if (value === '1') {
      db.simSmsMenuState = 'HELP_OPTIONS'
      return { replies: [reply('Support is available at your pace. Reply 1 to browse centers, or 0 for the main menu.', 'በሚመችሽ ፍጥነት ድጋፍ ማግኘት ትችያለሽ። ማዕከላትን ለማየት 1 ይላኩ ወይም ወደ ዋናው ዝርዝር 0 ይላኩ።')], menuState: 'HELP_OPTIONS' }
    }
    if (value === '2') {
      db.simSmsMenuState = 'FIND_CENTER'
      return { replies: [reply('Reply with a center number, or 0 for menu:\n1. Sample service (sample)', 'የማዕከሉን ቁጥር ይላኩ ወይም 0 ይላኩ:\n1. Sample service (sample)')], menuState: 'FIND_CENTER' }
    }
    if (value === '3') {
      db.simSmsMenuState = 'WITHDRAW_CONFIRM'
      return { replies: [reply('Reply 1 to stop sharing and revoke consent, or 0 to cancel.', 'ማጋራትን ለማቆም እና ፈቃድ ለመሰረዝ 1 ይላኩ ወይም ለመሰረዝ 0 ይላኩ።')], menuState: 'WITHDRAW_CONFIRM' }
    }
    if (value === '4') {
      db.simSmsMenuState = 'REPORT_CATEGORY'
      return { replies: [reply('Choose a report category (anonymous):\n1. Physical\n2. Sexual\n3. Emotional\n4. Economic\n5. Online\n6. Other\n0. Back', 'የሪፖርት አይነት ይምረጡ (ስም-አልባ):\n1. አካላዊ\n2. ወሲባዊ\n3. ስሜታዊ\n4. ኢኮኖሚያዊ\n5. የመስመር ላይ\n6. ሌላ\n0. ተመለስ')], menuState: 'REPORT_CATEGORY' }
    }
    db.simSmsMenuState = 'MAIN'
    return {
      replies: [reply('Reply with a number:\n1. Get help\n2. Find a center\n3. Stop sharing / withdraw consent\n4. Make an anonymous report', 'በቁጥር ይመልሱ:\n1. እርዳታ ለማግኘት\n2. ማዕከል ለመፈለግ\n3. ማጋራትን ለማቆም / ፈቃድ ለመሰረዝ\n4. ስም-አልባ ሪፖርት ለማድረግ')],
      menuState: 'MAIN',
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
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new ApiError(400, { code: 'INVALID', message: 'Choose how many minutes' })
    }
    const delta = amount * 60 * 1000
    for (const checkin of db.checkins) {
      checkin.dueAt = new Date(new Date(checkin.dueAt).getTime() - delta).toISOString()
    }
    return { ok: true, minutes: amount, shiftedCount: db.checkins.length }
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
