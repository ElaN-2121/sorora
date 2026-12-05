import { resetInMemoryState } from './api.js'

const APP_SHELL_CACHE_PREFIX = 'shell-precache'
const OFFLINE_LIST_KEY = 'offline-list'

export async function quickExit() {
  resetInMemoryState()

  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(OFFLINE_LIST_KEY)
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

  if (typeof window !== 'undefined') window.location.replace('/calc')
}
