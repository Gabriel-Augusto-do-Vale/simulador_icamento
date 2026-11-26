import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, refreshSession, setAccessToken, setSessionLostHandler } from './api'
import type { User } from '../types'

interface TokenOut { access_token: string; user: User }
interface AuthCtx {
  user: User | null; loading: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  changePassword: (current: string, next: string) => Promise<void>
}
const Ctx = createContext<AuthCtx>(null!)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setSessionLostHandler(() => { setAccessToken(null); setUser(null) })
    // ao abrir a página, tenta recuperar a sessão pelo cookie httpOnly
    refreshSession()
      .then(async ok => { if (ok) setUser(await api<User>('/api/auth/me')) })
      .catch(() => setUser(null))
      .finally(() => setLoading(false))
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const r = await api<TokenOut>('/api/auth/login', { body: { email, password } })
    setAccessToken(r.access_token); setUser(r.user)
  }, [])
  const logout = useCallback(async () => {
    try { await api('/api/auth/logout', { method: 'POST' }) } finally { setAccessToken(null); setUser(null) }
  }, [])
  const changePassword = useCallback(async (current_password: string, new_password: string) => {
    const r = await api<TokenOut>('/api/auth/change-password', { body: { current_password, new_password } })
    setAccessToken(r.access_token); setUser(r.user)
  }, [])

  return <Ctx.Provider value={{ user, loading, login, logout, changePassword }}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(Ctx)
