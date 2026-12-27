import axios from 'axios'

const API_BASE_URL = (import.meta as any).env?.VITE_API_URL || '/api'

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Add token to requests
apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('access_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// Endpoints whose 401 means "bad credentials", not "expired session"
const NO_REFRESH = ['/auth/login', '/auth/register', '/auth/refresh']

// Shared so that simultaneous 401s trigger only one refresh request
let refreshPromise: Promise<string> | null = null

export async function refreshAccessToken(): Promise<string> {
  if (refreshPromise) return refreshPromise
  const run = (async () => {
    const refreshToken = localStorage.getItem('refresh_token')
    if (!refreshToken) throw new Error('No refresh token stored')

    const response = await axios.post(
      `${API_BASE_URL}/auth/refresh`,
      {},
      { timeout: 15000, headers: { Authorization: `Bearer ${refreshToken}` } }
    )
    const { access_token, refresh_token: newRefresh } = response.data
    localStorage.setItem('access_token', access_token)
    if (newRefresh) {
      localStorage.setItem('refresh_token', newRefresh)
    }
    return access_token
  })().finally(() => {
    refreshPromise = null
  })
  refreshPromise = run
  return run
}

// Handle token refresh
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config

    if (
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !NO_REFRESH.includes(originalRequest.url)
    ) {
      originalRequest._retry = true

      try {
        refreshPromise ??= refreshAccessToken().finally(() => {
          refreshPromise = null
        })
        const access_token = await refreshPromise

        originalRequest.headers.Authorization = `Bearer ${access_token}`
        return apiClient(originalRequest)
      } catch (refreshError) {
        localStorage.removeItem('access_token')
        localStorage.removeItem('refresh_token')
        localStorage.removeItem('cached_user')
        window.location.href = '/login'
        return Promise.reject(refreshError)
      }
    }

    return Promise.reject(error)
  }
)

export interface User {
  id: number
  guard_id?: string
  email: string
  name: string
  role: 'guard' | 'admin'
  phone?: string
  status?: string
  created_at?: string | null
  last_seen_at?: string | null
}

export interface LoginRequest {
  email: string
  password: string
  device_id?: string
}

export interface LoginResponse {
  access_token: string
  refresh_token?: string
  user: User
}

export const authApi = {
  login: async (data: LoginRequest): Promise<LoginResponse> => {
    const response = await apiClient.post('/auth/login', data)
    return response.data
  },

  logout: async (): Promise<void> => {
    await apiClient.post('/auth/logout')
    localStorage.removeItem('access_token')
    localStorage.removeItem('refresh_token')
  },

  me: async (): Promise<User> => {
    const response = await apiClient.get('/auth/me')
    return response.data.user
  },

  updateProfile: async (data: { phone: string }): Promise<User> => {
    const response = await apiClient.patch('/auth/me', data)
    return response.data.user
  },
}
