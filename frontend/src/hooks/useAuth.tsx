import { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { authApi, User, LoginRequest } from '../api/client'

interface AuthContextType {
  user: User | null
  loading: boolean
  login: (data: LoginRequest) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const navigate = useNavigate()

  useEffect(() => {
    checkAuth()
  }, [])

  const checkAuth = async () => {
    const token = localStorage.getItem('access_token')
    if (!token) {
      setLoading(false)
      return
    }

    try {
      const userData = await authApi.me()
      setUser(userData)
    } catch (error) {
      console.error('Auth check failed:', error)
      localStorage.removeItem('access_token')
      setUser(null)
    } finally {
      setLoading(false)
    }
  }

  const login = async (data: LoginRequest) => {
    try {
      console.log('Login API call starting...')
      const response = await authApi.login(data)
      console.log('Login response received:', { role: response.user.role, status: response.user.status })

      localStorage.setItem('access_token', response.access_token)
      setUser(response.user)

      console.log('User state updated, navigating based on role:', response.user.role)

      // Use replace to avoid back button issues and ensure clean navigation
      if (response.user.role === 'admin') {
        console.log('Navigating to /admin')
        navigate('/admin', { replace: true })
      } else if (response.user.role === 'guard') {
        console.log('Navigating to /guard')
        navigate('/guard', { replace: true })
      } else {
        console.log('Unknown role, navigating to /')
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
    setUser(null)
    navigate('/login', { replace: true })
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
