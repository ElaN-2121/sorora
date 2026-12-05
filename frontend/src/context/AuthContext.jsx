import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  clearSession as clearApiSession,
  getHealth,
  getMe,
  login as apiLogin,
  register as apiRegister,
  registerAuthBridge,
  updateMe as apiUpdateMe,
} from '../lib/api.js'

const AuthContext = createContext(null)
const TEXT_PREF_KEY = 'disp-text'
const CONTRAST_PREF_KEY = 'disp-contrast'

function readSessionPref(key) {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function writeSessionPref(key, enabled) {
  try {
    if (typeof sessionStorage === 'undefined') return
    if (enabled) sessionStorage.setItem(key, '1')
    else sessionStorage.removeItem(key)
  } catch {
    // Preference remains active in memory if sessionStorage is unavailable.
  }
}

/**
 * In-memory authentication, connection, and zero-trace display preference provider.
 */
export function AuthProvider({ children }) {
  const navigate = useNavigate()
  const [token, setToken] = useState(null)
  const [user, setUser] = useState(null)
  const [connectionState, setConnectionState] = useState({ status: 'connected', message: '' })
  const [largeText, setLargeTextState] = useState(() => readSessionPref(TEXT_PREF_KEY))
  const [highContrast, setHighContrastState] = useState(() => readSessionPref(CONTRAST_PREF_KEY))
  const tokenRef = useRef(null)

  const setLargeText = useCallback((enabled) => {
    const next = Boolean(enabled)
    setLargeTextState(next)
    writeSessionPref(TEXT_PREF_KEY, next)
  }, [])

  const setHighContrast = useCallback((enabled) => {
    const next = Boolean(enabled)
    setHighContrastState(next)
    writeSessionPref(CONTRAST_PREF_KEY, next)
  }, [])

  useEffect(() => {
    if (typeof document === 'undefined') return
    document.documentElement.lang = user?.language || 'en'
  }, [user?.language])

  useEffect(() => {
    if (typeof document === 'undefined') return
    if (largeText) document.documentElement.dataset.text = 'large'
    else delete document.documentElement.dataset.text
  }, [largeText])

  useEffect(() => {
    if (typeof document === 'undefined') return
    if (highContrast) document.documentElement.dataset.contrast = 'high'
    else delete document.documentElement.dataset.contrast
  }, [highContrast])

  const syncToken = useCallback((nextToken) => {
    tokenRef.current = nextToken || null
    setToken(nextToken || null)
  }, [])

  const clearAuth = useCallback(() => {
    tokenRef.current = null
    setToken(null)
    setUser(null)
    clearApiSession()
  }, [])

  useEffect(() => {
    return registerAuthBridge({
      getToken: () => tokenRef.current,
      onSession: (session) => {
        if (!session) {
          tokenRef.current = null
          setToken(null)
          setUser(null)
          return
        }
        if (session.token !== undefined) {
          tokenRef.current = session.token || null
          setToken(session.token || null)
        }
        if (session.user !== undefined) {
          setUser(session.user)
        }
      },
      onUnauthorized: () => {
        tokenRef.current = null
        setToken(null)
        setUser(null)
        navigate('/calc', { replace: true })
      },
      onConnectionStatus: (next) => {
        setConnectionState(next || { status: 'connected', message: '' })
      },
    })
  }, [navigate])

  const signIn = useCallback(async ({ phone, pin }) => {
    const result = await apiLogin({ phone, pin })
    syncToken(result?.token)
    setUser(result?.user || null)
    return result
  }, [syncToken])

  const signUp = useCallback(async ({ phone, pin, language }) => {
    const result = await apiRegister({ phone, pin, language })
    syncToken(result?.token)
    setUser(result?.user || null)
    return result
  }, [syncToken])

  const refreshMe = useCallback(async () => {
    const profile = await getMe()
    setUser(profile)
    return profile
  }, [])

  const updateProfile = useCallback(async (patch) => {
    const updated = await apiUpdateMe(patch)
    setUser(updated)
    return updated
  }, [])

  const clearConnectionError = useCallback(() => {
    setConnectionState({ status: 'connected', message: '' })
  }, [])

  const retryConnection = useCallback(async () => {
    try {
      await getHealth()
      setConnectionState({ status: 'connected', message: '' })
      return true
    } catch {
      return false
    }
  }, [])

  const value = useMemo(() => ({
    token,
    user,
    language: user?.language || 'en',
    isAuthenticated: Boolean(token),
    connectionStatus: connectionState.status,
    connectionMessage: connectionState.message,
    largeText,
    highContrast,
    setLargeText,
    setHighContrast,
    signIn,
    signUp,
    refreshMe,
    updateProfile,
    clearAuth,
    clearConnectionError,
    retryConnection,
  }), [
    clearAuth,
    clearConnectionError,
    connectionState.message,
    connectionState.status,
    highContrast,
    largeText,
    refreshMe,
    retryConnection,
    setHighContrast,
    setLargeText,
    signIn,
    signUp,
    token,
    updateProfile,
    user,
  ])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider')
  }
  return ctx
}
