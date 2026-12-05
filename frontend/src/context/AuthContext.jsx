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

/**
 * In-memory authentication and connection state provider.
 * Holds the Bearer token strictly in memory (never localStorage),
 * synchronizes /me updates, and redirects to /calc on 401.
 */
export function AuthProvider({ children }) {
  const navigate = useNavigate()
  const [token, setToken] = useState(null)
  const [user, setUser] = useState(null)
  const [connectionState, setConnectionState] = useState({ status: 'connected', message: '' })
  const tokenRef = useRef(null)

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
    refreshMe,
    retryConnection,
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
