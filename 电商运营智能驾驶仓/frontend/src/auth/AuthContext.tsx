import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AuthUser, RoleCode } from '@/types'
import {
  clearSession,
  fetchMe,
  getStoredToken,
  getStoredUser,
  loginRequest,
  persistSession,
  USE_MOCK,
} from '@/lib/api'

interface AuthContextValue {
  user: AuthUser | null
  token: string | null
  isAuthenticated: boolean
  bootstrapping: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => void
  hasRole: (...roles: RoleCode[]) => boolean
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser())
  const [token, setToken] = useState<string | null>(() => getStoredToken())
  const [bootstrapping, setBootstrapping] = useState(() => Boolean(getStoredToken()) && !USE_MOCK)

  useEffect(() => {
    let cancelled = false
    async function hydrate() {
      const storedToken = getStoredToken()
      if (!storedToken || USE_MOCK) {
        setBootstrapping(false)
        return
      }
      try {
        const me = await fetchMe()
        if (cancelled) return
        persistSession(storedToken, me)
        setToken(storedToken)
        setUser(me)
      } catch {
        if (cancelled) return
        clearSession()
        setToken(null)
        setUser(null)
      } finally {
        if (!cancelled) setBootstrapping(false)
      }
    }
    void hydrate()
    return () => {
      cancelled = true
    }
  }, [])

  const value = useMemo<AuthContextValue>(() => ({
    user,
    token,
    isAuthenticated: Boolean(user && token),
    bootstrapping,
    async login(username, password) {
      const result = await loginRequest(username, password)
      persistSession(result.accessToken, result.user)
      setToken(result.accessToken)
      setUser(result.user)
    },
    logout() {
      clearSession()
      setToken(null)
      setUser(null)
    },
    hasRole(...roles) {
      if (!user) return false
      return roles.some((role) => user.roleCodes.includes(role))
    },
  }), [user, token, bootstrapping])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return context
}
