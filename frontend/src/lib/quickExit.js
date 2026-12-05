import { resetInMemoryState } from './api.js'

const APP_SHELL_CACHE_PREFIX = 'shell-precache'
const OFFLINE_LIST_KEY = 'offline-list'
const ACCOUNT_KEY = 'account'

export function hasSavedPhone() {
  try {
    return typeof localStorage !== 'undefined' && Boolean(localStorage.getItem(ACCOUNT_KEY))
  } catch {
    return false
  }
}

export function savePhoneForPinLogin(phone) {
  try {
    if (typeof localStorage === 'undefined') return false
    localStorage.setItem(ACCOUNT_KEY, phone)
    return true
  } catch {
    return false
  }
}

export function clearSavedPhone() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(ACCOUNT_KEY)
    return true
  } catch {
    return false
  }
}

export async function quickExit({ clearAccount = false } = {}) {
  resetInMemoryState()

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(OFFLINE_LIST_KEY)
      if (clearAccount) localStorage.removeItem(ACCOUNT_KEY)
    }
  } catch {
    // Continue the exit even if storage is unavailable.
  }

  try {
    if (typeof caches !== 'undefined') {
      const names = await caches.keys()
      await Promise.all(
        names
          .filter((name) => !name.startsWith(APP_SHELL_CACHE_PREFIX))
          .map((name) => caches.delete(name)),
      )
    }
  } catch {
    // Continue the exit if the Cache API is unavailable.
  }

  try {
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState(null, '', '/calc')
    }
  } catch {
    // Ignore history replacement failures.
  }

  if (typeof window !== 'undefined') window.location.replace('/calc')
}
