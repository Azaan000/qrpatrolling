import { apiClient } from './client'

export interface Checkpoint {
  id: number
  name: string
  qr_code: string
  location?: string
  floor?: string
  instructions?: string
  site_id: number
  active: boolean
  sequence: number
  x?: number
  y?: number
  min_walk_seconds?: number
}

export interface Round {
  id: number
  scheduled_for: string | null
  window_opens: string | null
  must_start_by: string | null
  due_by: string | null
  status: 'scheduled' | 'open' | 'in_progress' | 'complete' | 'incomplete' | 'missed'
  started_at: string | null
  closed_at: string | null
  assigned_guard: {
    id: number
    guard_id?: string
    name: string
    email?: string
    phone?: string
    role: string
    status: string
  } | null
  actual_guard: {
    id: number
    guard_id?: string
    name: string
    email?: string
    phone?: string
    role: string
    status: string
  } | null
  is_demo: boolean
}

export interface Scan {
  id: number
  checkpoint_id: number
  checkpoint_name: string
  round_id: number
  timestamp: string
  server_time?: string
  client_time?: string
  valid?: boolean
  latitude?: number
  longitude?: number
  photo_path?: string
  notes?: string
}

export interface RoundStatus {
  round: Round
  next_checkpoint?: Checkpoint
  missed_checkpoints: Checkpoint[]
  remaining_checkpoints: Checkpoint[]
  scans: Scan[]
}

export const roundsApi = {
  getCurrentRound: async (): Promise<RoundStatus | null> => {
    try {
      const response = await apiClient.get('/rounds/current')
      return response.data
    } catch (error: any) {
      if (error?.response?.status === 404) {
        return null
      }
      throw error
    }
  },

  startRound: async (): Promise<Round> => {
    const response = await apiClient.post('/rounds/start')
    return response.data
  },

  scanCheckpoint: async (_roundId: number, data: {
    qr_code: string
    latitude?: number
    longitude?: number
    notes?: string
    idempotency_key?: string
    client_time?: string
  }): Promise<Scan> => {
    let token = ''
    let nonce = ''
    let checkpointId: string | number = ''

    const raw = data.qr_code.trim()
    try {
      const parsed = raw.startsWith('{') ? JSON.parse(raw) : null
      if (parsed) {
        token = parsed.token || parsed.t || ''
        nonce = parsed.nonce || parsed.n || ''
        checkpointId = parsed.checkpoint_id || parsed.cp || ''
      } else {
        const url = new URL(raw, window.location.origin)
        token = url.searchParams.get('t') || url.searchParams.get('token') || ''
        nonce = url.searchParams.get('n') || url.searchParams.get('nonce') || ''
        checkpointId = url.searchParams.get('cp') || url.searchParams.get('checkpoint_id') || ''
      }
    } catch {
      // Fallback: leave empty so server returns a clear 400 error
    }

    const idempotencyKey = data.idempotency_key || `${Date.now()}_${Math.random().toString(36).slice(2, 11)}`
    const response = await apiClient.post('/rounds/scan', {
      token,
      nonce,
      checkpoint_id: checkpointId,
      idempotency_key: idempotencyKey,
      client_time: data.client_time || new Date().toISOString(),
      latitude: data.latitude,
      longitude: data.longitude,
      notes: data.notes,
    })
    return response.data.scan || response.data
  },

  endRound: async (roundId: number): Promise<Round> => {
    const response = await apiClient.post(`/rounds/${roundId}/end`)
    return response.data
  },

  simulateScan: async (roundId: number): Promise<any> => {
    const response = await apiClient.post('/demo/simulate-scan', { round_id: roundId })
    return response.data
  },

  getRoundHistory: async (limit = 10): Promise<Round[]> => {
    const response = await apiClient.get('/rounds', { params: { limit, history: 1 } })
    return response.data.rounds || []
  },

  getRoundById: async (id: number): Promise<any> => {
    const response = await apiClient.get(`/rounds/${id}`)
    return response.data
  },
}

export const checkpointsApi = {
  getAll: async (siteId?: number): Promise<Checkpoint[]> => {
    const response = await apiClient.get('/checkpoints', {
      params: siteId ? { site_id: siteId } : undefined,
    })
    return response.data.checkpoints || response.data || []
  },

  getById: async (id: number): Promise<Checkpoint> => {
    const response = await apiClient.get(`/checkpoints/${id}`)
    return response.data
  },

  create: async (data: Partial<Checkpoint>): Promise<Checkpoint> => {
    const response = await apiClient.post('/checkpoints', data)
    return response.data
  },

  update: async (id: number, data: Partial<Checkpoint>): Promise<Checkpoint> => {
    const response = await apiClient.put(`/checkpoints/${id}`, data)
    return response.data
  },

  delete: async (id: number): Promise<void> => {
    await apiClient.delete(`/checkpoints/${id}`)
  },
}
