import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import type { AuthUser, RoleCode } from '@/types'
import { clearSession, getStoredToken, getStoredUser, loginRequest, persistSession } from '@/lib/api'

interface AuthContextValue {
  user: AuthUser | null
  token: string | null
  isAuthenticated: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => void
  hasRole: (...roles: RoleCode[]) => boolean
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser())
  const [token, setToken] = useState<string | null>(() => getStoredToken())

  const value = useMemo<AuthContextValue>(() => ({
    user,
    token,
    isAuthenticated: Boolean(user && token),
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
  }), [user, token])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return context
}
