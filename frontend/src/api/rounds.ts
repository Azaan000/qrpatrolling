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
}

export interface Round {
  id: number
  guard_id: number
  guard_name: string
  start_time: string
  end_time?: string
  status: 'active' | 'completed' | 'missed' | 'overdue'
  total_checkpoints: number
  scanned_checkpoints: number
  expected_checkpoints: number[]
  scanned_checkpoint_ids: number[]
}

export interface Scan {
  id: number
  checkpoint_id: number
  checkpoint_name: string
  round_id: number
  timestamp: string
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
  getCurrentRound: async (): Promise<RoundStatus> => {
    const response = await apiClient.get('/rounds/current')
    return response.data
  },

  startRound: async (): Promise<Round> => {
    const response = await apiClient.post('/rounds/start')
    return response.data
  },

  scanCheckpoint: async (roundId: number, data: {
    qr_code: string
    latitude?: number
    longitude?: number
    notes?: string
  }): Promise<Scan> => {
    const response = await apiClient.post(`/rounds/${roundId}/scan`, data)
    return response.data
  },

  endRound: async (roundId: number): Promise<Round> => {
    const response = await apiClient.post(`/rounds/${roundId}/end`)
    return response.data
  },

  getRoundHistory: async (limit = 10): Promise<Round[]> => {
    const response = await apiClient.get('/rounds', { params: { limit } })
    return response.data.rounds || []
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
