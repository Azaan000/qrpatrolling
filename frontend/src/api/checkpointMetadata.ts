import { apiClient } from './client'

export interface CheckpointMetadata {
  id: number
  checkpoint_id: number
  qr_code_condition: 'good' | 'faded' | 'damaged'
  last_maintenance_date?: string
  next_maintenance_date?: string
  maintenance_notes?: string
  total_scans: number
  total_missed: number
  total_incidents: number
  avg_time_seconds?: number
  last_scan_at?: string
  is_required: boolean
  requires_incident_check: boolean
  created_at: string
  updated_at: string
}

export interface CheckpointStatistics {
  checkpoint: any
  statistics: {
    total_scans: number
    total_incidents: number
    open_incidents: number
  }
  recent_scans: any[]
  metadata: CheckpointMetadata | null
}

export interface NotesHistory {
  checkpoint_id: number
  checkpoint_name: string
  notes_history: Array<{
    scan_id: number
    guard_name: string
    timestamp: string
    notes: string
    round_id: number
  }>
  total: number
}

export const checkpointMetadataApi = {
  // Get metadata for a checkpoint
  getMetadata: async (checkpointId: number): Promise<CheckpointMetadata> => {
    const response = await apiClient.get(`/admin/checkpoints/${checkpointId}/metadata`)
    return response.data
  },

  // Update checkpoint metadata
  updateMetadata: async (checkpointId: number, data: Partial<CheckpointMetadata>): Promise<CheckpointMetadata> => {
    const response = await apiClient.put(`/admin/checkpoints/${checkpointId}/metadata`, data)
    return response.data
  },

  // Update checkpoint instructions
  updateInstructions: async (checkpointId: number, instructions: string): Promise<any> => {
    const response = await apiClient.put(`/admin/checkpoints/${checkpointId}/instructions`, { instructions })
    return response.data
  },

  // Get checkpoint statistics
  getStatistics: async (checkpointId: number): Promise<CheckpointStatistics> => {
    const response = await apiClient.get(`/admin/checkpoints/${checkpointId}/statistics`)
    return response.data
  },

  // Get checkpoint notes history
  getNotesHistory: async (checkpointId: number): Promise<NotesHistory> => {
    const response = await apiClient.get(`/admin/checkpoints/${checkpointId}/notes`)
    return response.data
  },

  // Get checkpoints with maintenance due
  getMaintenanceDue: async (): Promise<{ checkpoints: any[]; total: number }> => {
    const response = await apiClient.get('/admin/checkpoints/maintenance-due')
    return response.data
  },

  // Get checkpoints with damaged QR codes
  getDamagedQRCodes: async (): Promise<{ checkpoints: any[]; total: number }> => {
    const response = await apiClient.get('/admin/checkpoints/damaged-qr')
    return response.data
  }
}
