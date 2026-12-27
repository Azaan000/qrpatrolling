import { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { authApi, User, LoginRequest } from '../api/client'
import { clearPersistedQueryCache } from '../utils/queryPersister'

interface AuthContextType {
  user: User | null
  loading: boolean
  login: (data: LoginRequest) => Promise<void>
  logout: () => Promise<void>
  updateUserState: (updated: User) => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

const CACHED_USER_KEY = 'cached_user'

function getCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(CACHED_USER_KEY)
    return raw ? (JSON.parse(raw) as User) : null
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    const token = localStorage.getItem('access_token')
    return token ? getCachedUser() : null
  })
  const [loading, setLoading] = useState<boolean>(() => {
    const token = localStorage.getItem('access_token')
    return Boolean(token && !getCachedUser())
  })
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  useEffect(() => {
    checkAuth()
  }, [])

  const checkAuth = async () => {
    const token = localStorage.getItem('access_token')
    if (!token) {
      localStorage.removeItem(CACHED_USER_KEY)
      setUser(null)
      setLoading(false)
      return
    }

    try {
      const userData = await authApi.me()
      localStorage.setItem(CACHED_USER_KEY, JSON.stringify(userData))
      setUser(userData)
    } catch (error: any) {
      const status = error?.response?.status
      // Only clear credentials on explicit auth rejection; keep cached session when offline
      if (status === 401 || status === 403) {
        localStorage.removeItem('access_token')
        localStorage.removeItem('refresh_token')
        localStorage.removeItem(CACHED_USER_KEY)
        setUser(null)
      } else {
        console.warn('Background auth check failed (keeping cached session):', error?.message || error)
      }
    } finally {
      setLoading(false)
    }
  }

  const login = async (data: LoginRequest) => {
    try {
      const response = await authApi.login(data)

      localStorage.setItem('access_token', response.access_token)
      if (response.refresh_token) {
        localStorage.setItem('refresh_token', response.refresh_token)
      }
      localStorage.setItem(CACHED_USER_KEY, JSON.stringify(response.user))
      setUser(response.user)

      // Use replace to avoid back button issues and ensure clean navigation
      if (response.user.role === 'admin') {
        navigate('/admin', { replace: true })
      } else if (response.user.role === 'guard') {
        navigate('/guard', { replace: true })
      } else {
        navigate('/', { replace: true })
      }
    } catch (error) {
      console.error('Login failed in useAuth:', error)
      throw error
    }
  }

  const logout = async () => {
    try {
      await authApi.logout()
    } catch (error) {
      console.error('Logout error:', error)
    }
    localStorage.removeItem('access_token')
    localStorage.removeItem('refresh_token')
    localStorage.removeItem(CACHED_USER_KEY)
    queryClient.clear()
    await clearPersistedQueryCache()
    setUser(null)
    navigate('/login', { replace: true })
  }

  const updateUserState = (updated: User) => {
    localStorage.setItem(CACHED_USER_KEY, JSON.stringify(updated))
    setUser(updated)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, updateUserState }}>
      {children}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
